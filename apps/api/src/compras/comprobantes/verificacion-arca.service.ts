import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ComprobanteCompra, VerificacionArca } from '@prisma/client';
import { ConfigArcaService } from '../../arca/config-arca.service';
import { soloDigitos } from '../../arca/cliente-constatacion';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { codigoCompra } from '../../impuestos/codigos';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';

const TIPOS = new Set(['FACTURA', 'NOTA_DEBITO', 'NOTA_CREDITO']);

/** Factura, nota de débito o de crédito con letra: los comprobantes que tienen un código de autorización consultable. */
export const correspondeVerificar = (c: Pick<ComprobanteCompra, 'tipo' | 'letra'>) => TIPOS.has(c.tipo) && ['A', 'B', 'C', 'M'].includes(c.letra);

/**
 * E69: constatación del comprobante de compra contra ARCA (WSCDC). Nunca corre dentro de la transacción del alta y nunca falla:
 * lo que no se pudo consultar queda *Sin verificar* con el motivo.
 */
@Injectable()
export class VerificacionArcaService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly arca: ConfigArcaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Comprobante confirmado que corresponde verificar; 400 si no (anulado, ticket, despacho). */
  async verificable(id: string) {
    const c = await this.tenant.db.comprobanteCompra.findUnique({ where: { id }, include: { tercero: { select: { cuit: true } } } });
    if (!c) throw new NotFoundException('Comprobante inexistente');
    if (c.estado !== 'CONFIRMADO') throw new BadRequestException('El comprobante está anulado');
    if (!correspondeVerificar(c)) throw new BadRequestException('Este comprobante no tiene código de autorización para verificar en ARCA');
    return c;
  }

  async verificar(id: string): Promise<void> {
    const c = await this.verificable(id);
    const { estado, detalle } = await this.consultar(c);
    await this.tenant.transaccion(async (tx) => {
      // Solo si el comprobante sigue siendo el consultado: una corrección del código o el paso a FCE mientras ARCA respondía gana
      const { count } = await tx.comprobanteCompra.updateMany({
        where: { id, estado: 'CONFIRMADO', codigoAutorizacion: c.codigoAutorizacion, modoAutorizacion: c.modoAutorizacion, fce: c.fce },
        data: { verificacionArca: estado, verificacionDetalle: detalle, verificadoEn: new Date() },
      });
      if (count) await this.auditoria.registrar(tx, { entidad: 'ComprobanteCompra', entidadId: id, accion: 'VERIFICAR_ARCA', datos: { estado, detalle } });
    });
  }

  /** Verifica después de guardar; si algo inesperado falla, el comprobante queda *Sin verificar* y el alta sigue en pie. */
  async verificarAlGuardar(id: string): Promise<void> {
    try {
      await this.verificar(id);
    } catch (e) {
      // Si tampoco se puede anotar, el comprobante queda como estaba: el alta ya está confirmada
      await this.tenant.db.comprobanteCompra.update({
        where: { id }, data: { verificacionArca: 'SIN_VERIFICAR', verificacionDetalle: `No se pudo verificar: ${(e as Error).message}`, verificadoEn: new Date() },
      }).catch(() => undefined);
    }
  }

  private async consultar(c: ComprobanteCompra & { tercero: { cuit: string | null } }): Promise<{ estado: VerificacionArca; detalle: string | null }> {
    if (!c.codigoAutorizacion) return { estado: 'SIN_VERIFICAR', detalle: 'Falta el código de autorización' };
    try {
      const cliente = await this.arca.clienteConstatacion();
      const empresa = await this.prisma.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
      const r = await cliente.constatar({
        modo: c.modoAutorizacion ?? 'CAE', cuitEmisor: soloDigitos(c.tercero.cuit ?? ''), ptoVta: c.puntoVenta, cbteTipo: codigoCompra(c.tipo, c.letra, c.fce),
        numero: c.numero, fecha: c.fechaEmision.toISOString().slice(0, 10).replace(/-/g, ''), impTotal: c.total.toFixed(2), codigo: c.codigoAutorizacion,
        docTipoReceptor: 80, docNroReceptor: soloDigitos(empresa.cuit),
      });
      const texto = r.mensajes.join(' · ') || null;
      if (r.resultado === 'A') return { estado: 'VERIFICADO', detalle: texto };
      if (r.resultado === 'R' || r.resultado === 'O') return { estado: 'OBSERVADO', detalle: texto };
      // El simulado ya trae su propio texto; un error de pedido o de acceso es que ARCA no dio respuesta sobre el comprobante
      return { estado: 'SIN_VERIFICAR', detalle: texto?.startsWith('Ambiente simulado') ? texto : `ARCA no respondió: ${texto ?? 'sin resultado'}` };
    } catch (e) {
      const m = (e as Error).message;
      return { estado: 'SIN_VERIFICAR', detalle: e instanceof BadRequestException ? m : `ARCA no respondió: ${m}` };
    }
  }
}
