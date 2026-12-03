import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { ErrorFormato } from '../../impuestos/formato/escritor';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AlcanceSucursalService } from '../../tesoreria/sucursales/alcance.service';
import { armarArchivo, DATOS_EJEMPLO, FormatoPago } from './formato-pago';

type Fila = { tipo: FormatoPago['tipo']; separador: string | null; extension: string; cabecera: unknown; detalle: unknown; pie: unknown };
const aFormato = (f: Fila): FormatoPago => ({
  tipo: f.tipo, separador: f.separador, extension: f.extension as FormatoPago['extension'],
  cabecera: f.cabecera as FormatoPago['cabecera'], detalle: f.detalle as FormatoPago['detalle'], pie: f.pie as FormatoPago['pie'],
});

/** Formatos del archivo de pagos por cuenta bancaria propia (E65). */
@Injectable()
export class FormatosPagoService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly alcance: AlcanceSucursalService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar() {
    if (this.alcance.sucursalUsuario()) return [];
    const formatos = await this.tenant.db.formatoPagoBanco.findMany();
    const cuentas = await this.tenant.db.cuentaBancaria.findMany({ where: { id: { in: formatos.map((f) => f.cuentaBancariaId) } }, include: { banco: true } });
    return formatos.map((f) => {
      const c = cuentas.find((x) => x.id === f.cuentaBancariaId)!;
      return { cuentaBancariaId: f.cuentaBancariaId, cuenta: `${c.banco.nombre} - ${c.numero} (${c.monedaCodigo})`, formato: aFormato(f) };
    });
  }

  async obtener(tx: TxEmpresa, cuentaBancariaId: string): Promise<FormatoPago | null> {
    const f = await tx.formatoPagoBanco.findUnique({ where: { cuentaBancariaId } });
    return f ? aFormato(f) : null;
  }

  guardar(cuentaBancariaId: string, d: FormatoPago) {
    return this.tenant.transaccion(async (tx) => {
      const c = this.alcance.sucursalUsuario() ? null : await tx.cuentaBancaria.findUnique({ where: { id: cuentaBancariaId } });
      if (!c) throw new NotFoundException('Cuenta bancaria no encontrada');
      const datos = {
        tipo: d.tipo, separador: d.tipo === 'SEPARADO' ? d.separador : null, extension: d.extension,
        cabecera: d.cabecera as unknown as Prisma.InputJsonValue, detalle: d.detalle as unknown as Prisma.InputJsonValue, pie: d.pie as unknown as Prisma.InputJsonValue,
      };
      const f = await tx.formatoPagoBanco.upsert({ where: { cuentaBancariaId }, create: { ...datos, cuentaBancariaId, empresaId: this.tenant.empresaId }, update: datos });
      await this.auditoria.registrar(tx, { entidad: 'FormatoPagoBanco', entidadId: f.id, accion: 'MODIFICAR', datos: { cuentaBancariaId, tipo: d.tipo } });
      return aFormato(f);
    });
  }

  vistaPrevia(d: FormatoPago) {
    try {
      const { contenido, advertencias } = armarArchivo(d, DATOS_EJEMPLO);
      return { texto: contenido.toString('latin1'), advertencias };
    } catch (e) {
      if (e instanceof ErrorFormato) throw new BadRequestException(e.message);
      throw e;
    }
  }
}
