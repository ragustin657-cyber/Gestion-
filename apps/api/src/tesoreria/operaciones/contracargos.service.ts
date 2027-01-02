import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AsientosService } from '../../contabilidad/asientos/asientos.service';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AlcanceSucursalService } from '../sucursales/alcance.service';
import { registrarMovimiento } from './tesoreria-comun';

export const ORIGEN_CONTRACARGO = 'CONTRACARGO_TARJETA';
export const ORIGEN_CONTRACARGO_CLIENTE = 'CONTRACARGO_TARJETA_CLIENTE';
const D = Prisma.Decimal;

/** Planes de cuotas guardados en la tarjeta (E115). */
export const planesDe = (j: Prisma.JsonValue): { cuotas: number; tasa: number }[] => (Array.isArray(j) ? (j as { cuotas: number; tasa: number }[]) : []);

/** Costo financiero esperado de unos cupones según los planes de cuotas de su tarjeta (E115): importe × tasa del plan de sus cuotas. */
export async function costoFinancieroEsperado(tx: TxEmpresa, cupones: { tarjetaId: string; cuotas: number; importe: Prisma.Decimal }[]) {
  const tarjetas = new Map((await tx.tarjeta.findMany({ where: { id: { in: [...new Set(cupones.map((c) => c.tarjetaId))] } } })).map((t) => [t.id, t]));
  return costoFinancieroDe(tarjetas, cupones);
}

/** E174: el cálculo con las tarjetas ya leídas (la importación lee la tarjeta una vez, no una por grupo). */
export function costoFinancieroDe(tarjetas: Map<string, { planesCuotas: Prisma.JsonValue; alicuotaIvaCostoFinanciero: Prisma.Decimal }>, cupones: { tarjetaId: string; cuotas: number; importe: Prisma.Decimal }[]) {
  let costo = new D(0);
  let iva = new D(0);
  for (const c of cupones) {
    const t = tarjetas.get(c.tarjetaId);
    const plan = t && c.cuotas > 1 ? planesDe(t.planesCuotas).find((p) => p.cuotas === c.cuotas) : undefined;
    if (!t || !plan) continue;
    const x = c.importe.times(plan.tasa).div(100);
    costo = costo.plus(x);
    iva = iva.plus(x.times(t.alicuotaIvaCostoFinanciero).div(100));
  }
  return { costo: costo.toDecimalPlaces(2, D.ROUND_HALF_UP), iva: iva.toDecimalPlaces(2, D.ROUND_HALF_UP) };
}

/** Contracargos de cupones de tarjeta (spec E115): el cliente vuelve a deber el cupón. */
@Injectable()
export class ContracargosService {
  constructor(private readonly tenant: TenantPrisma, private readonly cuentas: ConfigComprasService, private readonly asientos: AsientosService,
    private readonly alcance: AlcanceSucursalService, private readonly cls: ClsService) {}

  registrar(cuponId: string, d: { fecha: string; motivo: string }) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      await tx.$queryRawUnsafe(`SELECT id FROM "CuponTarjeta" WHERE id = $1::uuid AND "empresaId" = $2::uuid FOR UPDATE`, cuponId, empresaId);
      const c = await tx.cuponTarjeta.findUnique({ where: { id: cuponId } });
      const sucursal = this.alcance.sucursalUsuario();
      if (!c || (sucursal && c.sucursalId !== sucursal)) throw new NotFoundException('Cupón inexistente');
      if (c.estado !== 'PENDIENTE' && c.estado !== 'LIQUIDADO') throw new BadRequestException('El cupón no admite contracargo');
      const ingreso = await tx.ingresoValores.findUniqueOrThrow({ where: { id: c.ingresoId } });
      if (!ingreso.terceroId) throw new BadRequestException('El cupón no es de un cliente: registre el ajuste a mano');
      const tarjeta = await tx.tarjeta.findUniqueOrThrow({ where: { id: c.tarjetaId } });
      const liq = c.estado === 'LIQUIDADO' && c.liquidacionId ? await tx.liquidacionTarjeta.findUniqueOrThrow({ where: { id: c.liquidacionId } }) : null;
      const fecha = new Date(`${d.fecha}T00:00:00Z`);
      if (fecha < c.fecha || (liq && fecha < liq.fecha)) throw new BadRequestException('La fecha del contracargo no puede ser anterior al cupón ni a su liquidación');
      const nombre = `Contracargo ${tarjeta.nombre} cupón ${c.numero ?? c.id.slice(0, 8)}`;
      const deudores = await this.cuentas.cuenta(tx, 'DEUDORES_POR_VENTAS');
      let haber = c.cuentaContableId;
      let cuentaBancariaId: string | null = null;
      if (liq) {
        // Liquidado: la procesadora lo debita de la cuenta donde lo acreditó
        const cb = await tx.cuentaBancaria.findUniqueOrThrow({ where: { id: liq.cuentaBancariaId } });
        cuentaBancariaId = cb.id;
        haber = cb.cuentaContableId;
      }
      const cc = await tx.contracargoTarjeta.create({
        data: { empresaId, cuponId: c.id, fecha, motivo: d.motivo, importe: c.importe, cuentaBancariaId, creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId },
      });
      if (cuentaBancariaId)
        await registrarMovimiento(tx, empresaId, { fecha, tipo: 'EGRESO', cuentaBancariaId, monedaCodigo: 'ARS', importe: c.importe, origenTipo: ORIGEN_CONTRACARGO, origenId: cc.id });
      const a = await this.asientos.generar(tx, {
        fecha, descripcion: `${nombre} - ${d.motivo}`, origenTipo: ORIGEN_CONTRACARGO, origenId: cc.id,
        renglones: [{ cuentaContableId: deudores, debe: c.importe.toFixed(2) }, { cuentaContableId: haber, haber: c.importe.toFixed(2) }],
      });
      await tx.movimientoCuentaCorriente.create({
        data: {
          empresaId, terceroId: ingreso.terceroId, origenTipo: ORIGEN_CONTRACARGO_CLIENTE, origenId: c.id, fecha, fechaVencimiento: fecha, monedaCodigo: 'ARS',
          importe: c.importe, importePesos: c.importe, saldo: c.importe, saldoPesos: c.importe,
        },
      });
      await tx.cuponTarjeta.update({ where: { id: c.id }, data: { estado: 'CONTRACARGO' } });
      return tx.contracargoTarjeta.update({ where: { id: cc.id }, data: { asientoId: a.id } });
    });
  }

  /** Propuesta de costo financiero de una liquidación según los planes de cuotas (E115). */
  async propuesta(cuponIds: string[]) {
    const ids = [...new Set(cuponIds)];
    const sucursal = this.alcance.sucursalUsuario();
    const cupones = ids.length ? await this.tenant.db.cuponTarjeta.findMany({ where: { id: { in: ids }, ...(sucursal ? { sucursalId: sucursal } : {}) } }) : [];
    // Un usuario de sucursal no ve costos de cupones de otra
    if (cupones.length !== ids.length) throw new NotFoundException('Cupón inexistente');
    const { costo, iva } = await costoFinancieroEsperado(this.tenant.db, cupones);
    return { costoFinanciero: costo.toFixed(2), ivaCostoFinanciero: iva.toFixed(2) };
  }
}
