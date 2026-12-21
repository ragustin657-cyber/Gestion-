import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ClsService } from 'nestjs-cls';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { ConfigCorreo } from '@prisma/client';
import { cifrar, descifrar } from '../arca/cifrado';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { DatosConfigCorreo } from './dto';
import { ASUNTO_COMPROBANTE, ASUNTO_POR_DEFECTO, ASUNTO_RECIBO, CUERPO_COMPROBANTE, CUERPO_POR_DEFECTO, CUERPO_RECIBO, htmlConPixel } from './plantilla';
import { esErrorDeConexion, SIN_CONEXION, TransporteCorreo, validarServidorPublico } from './transporte';

/** Caída del servidor de correo: en el envío masivo corta el resto (fallarían todos igual). */
export class ErrorConexionCorreo extends BadRequestException {
  constructor() { super(SIN_CONEXION); }
}

/** Qué se mandó y de dónde sale (E117). */
export interface RegistroCorreo { tipo: 'PRUEBA' | 'RESUMEN_CUENTA' | 'COMPROBANTE' | 'RECIBO' | 'INFORME'; origenTipo?: string; origenId?: string }
const PLANTILLAS = { asuntoComprobante: ASUNTO_COMPROBANTE, cuerpoComprobante: CUERPO_COMPROBANTE, asuntoRecibo: ASUNTO_RECIBO, cuerpoRecibo: CUERPO_RECIBO };
/** Plantillas de comprobantes y recibos de una configuración (las de fábrica si no se cargaron). */
export const plantillas = (c: Partial<Record<keyof typeof PLANTILLAS, string | null>>) =>
  Object.fromEntries(Object.entries(PLANTILLAS).map(([k, v]) => [k, c[k as keyof typeof PLANTILLAS] || v])) as Record<keyof typeof PLANTILLAS, string>;

const SIN_CLAVE_MAESTRA = 'El servidor no tiene configurada la clave de cifrado (ARCA_CLAVE_MAESTRA): no se puede guardar la clave del correo';

/** Correo saliente de la empresa (spec E28 §3): la clave se guarda cifrada y nunca se devuelve. */
/** Revisión E117: la espera total de un envío masivo en un pedido no pasa de 2 minutos (evita cortes y reintentos duplicados). */
export const ESPERA_MAXIMA_SEG = 120;
export function controlarPausa(pausaSeg: number, cantidad: number) {
  if (pausaSeg > 0 && pausaSeg * (cantidad - 1) > ESPERA_MAXIMA_SEG)
    throw new BadRequestException(`Con una pausa de ${pausaSeg} segundos se envían hasta ${Math.floor(ESPERA_MAXIMA_SEG / pausaSeg) + 1} por vez`);
}

@Injectable()
export class ConfigCorreoService {
  private readonly log = new Logger(ConfigCorreoService.name);
  constructor(private readonly tenant: TenantPrisma, private readonly transporte: TransporteCorreo, private readonly auditoria: AuditoriaService, private readonly cls: ClsService) {}

  async ver() {
    const c = await this.tenant.db.configCorreo.findFirst();
    if (!c) return { servidor: null, puerto: 587, seguro: false, usuario: null, remitenteNombre: null, remitenteEmail: null, asunto: ASUNTO_POR_DEFECTO, cuerpo: CUERPO_POR_DEFECTO, ...plantillas({}), confirmacionLectura: false, pausaMasivoSeg: 0, claveCargada: false };
    const { claveCifrada, id: _i, empresaId: _e, ...resto } = c;
    return { ...resto, ...plantillas(resto), claveCargada: !!claveCifrada };
  }

  async guardar(d: DatosConfigCorreo) {
    // No se deja apuntar a la red interna del servidor (spec E28, revisión)
    await validarServidorPublico(d.servidor);
    const actual = await this.tenant.db.configCorreo.findFirst();
    let claveCifrada = actual?.claveCifrada;
    if (d.clave) {
      try {
        claveCifrada = cifrar(d.clave);
      } catch {
        throw new BadRequestException(SIN_CLAVE_MAESTRA);
      }
    }
    if (!claveCifrada) throw new BadRequestException('Indique la clave del correo');
    const { clave: _c, ...resto } = d;
    // E120: la plantilla de fábrica (o vacía) se guarda como null, así sigue a la de fábrica si cambia
    const datos = { ...resto };
    for (const k of Object.keys(PLANTILLAS) as (keyof typeof PLANTILLAS)[])
      // E124: los saltos CRLF (pegados desde Windows) se comparan como LF
      if (datos[k] !== undefined && (!datos[k] || datos[k]!.replace(/\r\n/g, '\n') === PLANTILLAS[k])) datos[k] = null;
    await this.tenant.transaccion(async (tx) => {
      // Upsert por empresa (dos guardados simultáneos no chocan); se audita sin la clave
      const c = await tx.configCorreo.upsert({
        where: { empresaId: this.tenant.empresaId },
        update: { ...datos, claveCifrada },
        create: { ...datos, claveCifrada, empresaId: this.tenant.empresaId },
      });
      await this.auditoria.registrar(tx, { entidad: 'ConfigCorreo', entidadId: c.id, accion: actual ? 'MODIFICAR' : 'CREAR', datos: { ...datos, claveCambiada: !!d.clave } });
    });
    return this.ver();
  }

  /** Configuración con la clave descifrada, para enviar; sin configuración, 400. */
  async requerida(tx: TxEmpresa = this.tenant.db): Promise<ConfigCorreo & { clave: string }> {
    const c = await tx.configCorreo.findFirst();
    if (!c) throw new BadRequestException('Configure el correo de la empresa');
    try {
      return { ...c, clave: descifrar(c.claveCifrada) };
    } catch {
      throw new BadRequestException('No se pudo leer la clave del correo: vuelva a cargarla');
    }
  }

  /** Remitente como nombre y dirección separados (nodemailer arma el encabezado y escapa el nombre). */
  remitente(c: { remitenteNombre: string; remitenteEmail: string }) {
    return { nombre: c.remitenteNombre, email: c.remitenteEmail };
  }

  /** Envía con la configuración de la empresa; un error del servidor de correo se devuelve como 400 con su mensaje. */
  async enviar(c: ConfigCorreo & { clave: string }, mail: { para: string; asunto: string; texto: string; adjuntos?: { nombre: string; contenido: Buffer }[] }, registro?: RegistroCorreo) {
    // E117: acuse de lectura por encabezado y, con una URL pública, píxel que marca la lectura
    // E120: no en las pruebas ni en los informes internos
    const token = registro && c.confirmacionLectura && !['PRUEBA', 'INFORME'].includes(registro.tipo) ? randomBytes(32).toString('hex') : null;
    const url = process.env.URL_PUBLICA?.replace(/\/+$/, '');
    const extra = token ? { encabezados: { 'Disposition-Notification-To': c.remitenteEmail }, ...(url ? { html: htmlConPixel(mail.texto, `${url}/api/correo/leido/${token}.gif`) } : {}) } : {};
    try {
      await this.transporte.enviar({ servidor: c.servidor, puerto: c.puerto, seguro: c.seguro, usuario: c.usuario, clave: c.clave }, { de: this.remitente(c), adjuntos: [], ...mail, ...extra });
    } catch (e) {
      const error = e instanceof BadRequestException ? e
        // Los errores de red no muestran su detalle (no exponer la red interna); las respuestas SMTP sí (p. ej. 535, 550)
        : esErrorDeConexion(e) ? new ErrorConexionCorreo()
          : new BadRequestException(`No se pudo enviar el mail: ${e instanceof Error ? e.message : String(e)}`);
      if (registro) await this.registrar(registro, mail, { estado: 'ERROR', error: error.message });
      throw error;
    }
    if (registro) await this.registrar(registro, mail, { estado: 'ENVIADO', token });
  }

  /** El registro no debe frenar el envío: si falla, se informa en el log (el mail ya salió o ya falló). */
  private async registrar(r: RegistroCorreo, mail: { para: string; asunto: string }, d: { estado: string; error?: string; token?: string | null }) {
    try {
      await this.tenant.db.correoEnviado.create({
        data: {
          empresaId: this.tenant.empresaId, tipo: r.tipo, destinatario: mail.para.slice(0, 500), asunto: mail.asunto.slice(0, 300), origenTipo: r.origenTipo ?? null, origenId: r.origenId ?? null,
          estado: d.estado, error: d.error?.slice(0, 500) ?? null, token: d.token ?? null, usuarioId: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO)?.usuarioId ?? null,
        },
      });
    } catch (e) {
      this.log.error(`No se pudo registrar el mail a ${mail.para}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Mails enviados, del más nuevo al más viejo (E117). */
  async enviados(f: { tipo?: string; desde?: string; hasta?: string; pagina: number }) {
    // E120: sin configurar el correo (solo venta.ver) no se ven pruebas ni informes, ni el detalle del error SMTP
    const ctx = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
    const admin = !!ctx?.superadmin || !!ctx?.permisos.includes('correo.configurar');
    const ocultos = ['PRUEBA', 'INFORME'];
    if (!admin && f.tipo && ocultos.includes(f.tipo)) return { items: [], total: 0 };
    const where = {
      ...(f.tipo ? { tipo: f.tipo } : admin ? {} : { tipo: { notIn: ocultos } }),
      ...(f.desde || f.hasta ? { enviadoEn: { ...(f.desde ? { gte: new Date(`${f.desde}T03:00:00Z`) } : {}), ...(f.hasta ? { lt: new Date(new Date(`${f.hasta}T03:00:00Z`).getTime() + 86400000) } : {}) } } : {}),
    };
    const [items, total] = await Promise.all([
      this.tenant.db.correoEnviado.findMany({ where, orderBy: { enviadoEn: 'desc' }, skip: (f.pagina - 1) * 50, take: 50 }),
      this.tenant.db.correoEnviado.count({ where }),
    ]);
    return { items: items.map(({ token: _t, empresaId: _e, ...m }) => (admin || !m.error ? m : { ...m, error: 'No se pudo enviar el mail' })), total };
  }

  async prueba(destinatario: string) {
    const c = await this.requerida();
    await this.enviar(c, { para: destinatario, asunto: 'Prueba de correo', texto: 'Este es un mail de prueba de la configuración de correo.' }, { tipo: 'PRUEBA' });
    return { ok: true };
  }
}
