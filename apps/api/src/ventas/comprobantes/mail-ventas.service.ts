import { simboloMoneda } from '@gestion/shared';
import { BadRequestException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigCorreo } from '@prisma/client';
import { ConfigCorreoService, controlarPausa, ErrorConexionCorreo, plantillas } from '../../correo/config-correo.service';
import { reemplazar } from '../../correo/plantilla';
import { SIN_CONEXION } from '../../correo/transporte';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { importeAR } from '../pdf/pdf-venta';
import { RecibosService } from '../recibos/recibos.service';
import { ComprobantesVentaService, numeroVenta } from './comprobantes.service';

const MAX_MASIVO = 50;
const NOMBRE = { FACTURA: 'Factura', NOTA_DEBITO: 'Nota de débito', NOTA_CREDITO: 'Nota de crédito' } as const;
const fAR = (d: Date | null) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('/') : '');
const dinero = (moneda: string, importe: { toString(): string }) => `${simboloMoneda(moneda)} ${importeAR(importe.toString())}`;
export interface TextoMail { destinatario?: string | null; asunto?: string | null; cuerpo?: string | null }
type Config = ConfigCorreo & { clave: string };

/** Facturas, notas y recibos por mail con su PDF (spec E117 §2). */
@Injectable()
export class MailVentasService {
  private readonly log = new Logger(MailVentasService.name);
  constructor(private readonly tenant: TenantPrisma, private readonly correo: ConfigCorreoService, private readonly comprobantes: ComprobantesVentaService, private readonly recibos: RecibosService) {}

  private empresa() {
    return this.tenant.db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
  }

  private async enviarComprobante(cfg: Config, id: string, d: TextoMail, empresa: string) {
    const c = await this.comprobantes.obtener(id);
    const para = d.destinatario?.trim() || c.tercero.email?.trim();
    if (!para) throw new BadRequestException('El cliente no tiene email');
    // Sin CAE el PDF no existe: el servicio devuelve 'El comprobante no tiene CAE'
    const { nombre, contenido } = await this.comprobantes.pdf(id);
    const p = plantillas(cfg);
    const v = {
      cliente: c.tercero.razonSocial, comprobante: `${NOMBRE[c.tipo]} ${c.letra} ${numeroVenta(c.puntoVenta, c.numero ?? 0)}`,
      total: dinero(c.monedaCodigo, c.total), vencimiento: fAR(c.fechaVencimiento), empresa,
    };
    await this.correo.enviar(cfg, { para, asunto: reemplazar(d.asunto || p.asuntoComprobante, v), texto: reemplazar(d.cuerpo || p.cuerpoComprobante, v), adjuntos: [{ nombre, contenido }] },
      { tipo: 'COMPROBANTE', origenTipo: 'VENTA', origenId: id });
    return { destinatario: para, cliente: c.tercero.razonSocial, comprobante: v.comprobante };
  }

  async comprobante(id: string, d: TextoMail) {
    const cfg = await this.correo.requerida();
    const r = await this.enviarComprobante(cfg, id, d, (await this.empresa()).razonSocial);
    return { destinatario: r.destinatario };
  }

  /** Varios comprobantes con la plantilla: los que no se pueden mandar se omiten con el motivo; una caída del servidor corta el resto. */
  async masivo(idsPedidos: string[]) {
    const ids = [...new Set(idsPedidos)];
    if (ids.length > MAX_MASIVO) throw new BadRequestException(`Se envían hasta ${MAX_MASIVO} comprobantes por vez`);
    const cfg = await this.correo.requerida();
    controlarPausa(cfg.pausaMasivoSeg, ids.length);
    const empresa = (await this.empresa()).razonSocial;
    const enviados: { id: string; comprobante: string; destinatario: string }[] = [];
    const omitidos: { id: string; motivo: string }[] = [];
    let sinConexion = false;
    let primero = true;
    for (const id of ids) {
      if (sinConexion) { omitidos.push({ id, motivo: SIN_CONEXION }); continue; }
      try {
        if (!primero && cfg.pausaMasivoSeg > 0) await new Promise((ok) => setTimeout(ok, cfg.pausaMasivoSeg * 1000));
        primero = false;
        const r = await this.enviarComprobante(cfg, id, {}, empresa);
        enviados.push({ id, comprobante: r.comprobante, destinatario: r.destinatario });
      } catch (e) {
        if (e instanceof ErrorConexionCorreo) sinConexion = true;
        const motivo = e instanceof NotFoundException ? 'Comprobante inexistente' : e instanceof HttpException ? e.message : 'Error interno al preparar el mail';
        if (!(e instanceof HttpException)) this.log.error(`Mail masivo, comprobante ${id}: ${e instanceof Error ? e.message : String(e)}`);
        omitidos.push({ id, motivo });
      }
    }
    return { enviados, omitidos };
  }

  async recibo(id: string, d: TextoMail) {
    const cfg = await this.correo.requerida();
    const r = await this.recibos.obtener(id);
    const para = d.destinatario?.trim() || r.tercero.email?.trim();
    if (!para) throw new BadRequestException('El cliente no tiene email');
    const { nombre, contenido } = await this.recibos.pdf(id);
    const p = plantillas(cfg);
    const v = { cliente: r.tercero.razonSocial, recibo: `Recibo ${numeroVenta(r.puntoVenta, r.numero)}`, total: dinero('ARS', r.total), empresa: (await this.empresa()).razonSocial };
    await this.correo.enviar(cfg, { para, asunto: reemplazar(d.asunto || p.asuntoRecibo, v), texto: reemplazar(d.cuerpo || p.cuerpoRecibo, v), adjuntos: [{ nombre, contenido }] },
      { tipo: 'RECIBO', origenTipo: 'RECIBO', origenId: id });
    return { destinatario: para };
  }
}
