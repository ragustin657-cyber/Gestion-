import { BadRequestException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { esPermiso, hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { EnvioProgramado } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { z } from 'zod';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { ConfigCorreoService } from '../../correo/config-correo.service';
import { SIN_CONEXION } from '../../correo/transporte';
import { AgendaCobranzasService } from '../../ventas/cobranzas/agenda.service';
import { MailCobranzasService } from '../../ventas/cobranzas/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { ExportarInformesService, InformeExportable } from '../exportar-informes.service';
import { periodoDe, PeriodoEnvio, primerEnvio, proximoEnvio } from './calendario';

const INFORMES = ['VENTAS', 'MARGENES', 'ANTIGUEDAD_CLIENTES', 'ANTIGUEDAD_PROVEEDORES', 'ROTACION', 'RESUMENES_CUENTA'] as const;
export const esquemaEnvio = z.object({
  nombre: z.string().trim().min(1, 'Indique un nombre').max(80),
  informe: z.enum(INFORMES),
  agrupar: z.enum(['cliente', 'articulo', 'mes']).nullish(),
  moneda: z.enum(['ARS', 'HOY', 'USD']).default('ARS'),
  periodo: z.enum(['MES_ANTERIOR', 'MES_ACTUAL', 'ULTIMOS_7', 'ULTIMOS_30']),
  formato: z.enum(['xlsx', 'pdf']).default('xlsx'),
  frecuencia: z.enum(['DIARIA', 'SEMANAL', 'MENSUAL']),
  dia: z.number().int().nullish(),
  destinatarios: z.array(z.string().trim().email('Email inválido')).min(1, 'Indique entre 1 y 10 destinatarios').max(10, 'Indique entre 1 y 10 destinatarios'),
  activo: z.boolean().default(true),
}).superRefine((d, ctx) => {
  if (d.frecuencia === 'SEMANAL' && !(d.dia && d.dia >= 1 && d.dia <= 7)) ctx.addIssue({ code: 'custom', path: ['dia'], message: 'Indique el día de la semana (1 a 7)' });
  if (d.frecuencia === 'MENSUAL' && !(d.dia && d.dia >= 1 && d.dia <= 28)) ctx.addIssue({ code: 'custom', path: ['dia'], message: 'Indique el día del mes (1 a 28)' });
  if (d.moneda === 'HOY' && !['VENTAS', 'MARGENES'].includes(d.informe)) ctx.addIssue({ code: 'custom', path: ['moneda'], message: 'La moneda de hoy solo aplica a ventas y márgenes' });
  if (d.agrupar === 'mes' && d.informe !== 'VENTAS') ctx.addIssue({ code: 'custom', path: ['agrupar'], message: 'Agrupar por mes solo aplica a ventas' });
});
export type DatosEnvio = z.infer<typeof esquemaEnvio>;

export const SIN_PERMISO_CREADOR = 'El usuario que programó el envío ya no puede ver informes';
export const SIN_PERMISO_COBRANZAS = 'El usuario que programó el envío ya no puede gestionar cobranzas';
const PROGRAMAR_RESUMENES = 'Programar resúmenes de cuenta requiere el permiso de gestionar cobranzas';
const LOTE = 50;
const fecha = (s: string) => new Date(`${s}T00:00:00Z`);
const fAR = (s: string) => s.split('-').reverse().join('/');
const MINUTOS = 5;

/** Envíos programados de informes por mail (spec E80). */
@Injectable()
export class EnviosProgramadosService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(EnviosProgramadosService.name);
  private timer?: NodeJS.Timeout;
  /** Revisión E117: envíos de resúmenes corriendo en segundo plano (uno por envío a la vez). */
  private readonly enCurso = new Map<string, Promise<unknown>>();
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly exportar: ExportarInformesService,
    private readonly correo: ConfigCorreoService,
    private readonly auditoria: AuditoriaService,
    private readonly agenda: AgendaCobranzasService,
    private readonly mailCobranzas: MailCobranzasService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.ENVIOS_PROGRAMADOS === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.procesarPendientes().catch((e) => this.log.error(e instanceof Error ? e.message : String(e))), MINUTOS * 60000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  listar() {
    return this.tenant.db.envioProgramado.findMany({ orderBy: { nombre: 'asc' } });
  }

  private async envio(id: string) {
    const e = await this.tenant.db.envioProgramado.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Envío programado inexistente');
    return e;
  }

  private datos(d: DatosEnvio) {
    // E117: los resúmenes de cuenta salen con los permisos de cobranzas de quien los programa
    if (d.informe === 'RESUMENES_CUENTA') {
      const ctx = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
      if (!ctx.superadmin && !ctx.permisos.includes('cobranzas.gestionar')) throw new ForbiddenException(PROGRAMAR_RESUMENES);
    }
    const agrupa = d.informe === 'VENTAS' || d.informe === 'MARGENES';
    return { ...d, agrupar: agrupa ? (d.agrupar ?? null) : null, dia: d.frecuencia === 'DIARIA' ? null : d.dia! };
  }

  async crear(d: DatosEnvio) {
    const hoy = hoyEn(ZONA_ARGENTINA);
    const datos = this.datos(d);
    return this.tenant.transaccion(async (tx) => {
      const usuarioId = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
      const e = await tx.envioProgramado.create({ data: { empresaId: this.tenant.empresaId, ...datos, proximoEnvio: fecha(primerEnvio(hoy, d.frecuencia, datos.dia)), creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { entidad: 'EnvioProgramado', entidadId: e.id, accion: 'CREAR', datos });
      return e;
    });
  }

  async modificar(id: string, d: DatosEnvio) {
    const actual = await this.envio(id);
    const datos = this.datos(d);
    // Si cambió el calendario o se reactiva, el próximo envío se recalcula desde hoy (no sale con una fecha vieja)
    const cambio = actual.frecuencia !== d.frecuencia || actual.dia !== datos.dia || (!actual.activo && d.activo);
    return this.tenant.transaccion(async (tx) => {
      // Quien modifica pasa a ser el responsable: el envío se arma con sus permisos
      const creadoPor = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
      const e = await tx.envioProgramado.update({ where: { id }, data: { ...datos, creadoPor, ...(cambio ? { proximoEnvio: fecha(primerEnvio(hoyEn(ZONA_ARGENTINA), d.frecuencia, datos.dia)) } : {}) } });
      await this.auditoria.registrar(tx, { entidad: 'EnvioProgramado', entidadId: id, accion: 'MODIFICAR', datos });
      return e;
    });
  }

  async eliminar(id: string) {
    await this.envio(id);
    await this.tenant.transaccion(async (tx) => {
      await tx.envioProgramado.delete({ where: { id } });
      await this.auditoria.registrar(tx, { entidad: 'EnvioProgramado', entidadId: id, accion: 'ELIMINAR' });
    });
    return { ok: true };
  }

  /** "Enviar ahora": no cambia el próximo envío; un error se guarda y se devuelve como 400. */
  async enviarAhora(id: string) {
    const e = await this.envio(id);
    if (this.enCurso.has(id)) throw new BadRequestException('El envío ya está en curso');
    // Los resúmenes pueden ser cientos de mails con pausa: salen en segundo plano y el resultado queda en el envío
    if (e.informe === 'RESUMENES_CUENTA') {
      const corrida: Promise<unknown> = this.ejecutar(e, hoyEn(ZONA_ARGENTINA)).catch(() => undefined).finally(() => {
        if (this.enCurso.get(id) === corrida) this.enCurso.delete(id);
      });
      this.enCurso.set(id, corrida);
      return { enviado: false, enCurso: true };
    }
    const error = await this.ejecutar(e, hoyEn(ZONA_ARGENTINA));
    if (error) throw new BadRequestException(error);
    return { enviado: true };
  }

  /** Manda los envíos activos vencidos de todas las empresas; cada uno se toma antes para no mandarlo dos veces. */
  async procesarPendientes(hoy = hoyEn(ZONA_ARGENTINA)) {
    const pendientes = await this.prisma.envioProgramado.findMany({ where: { activo: true, proximoEnvio: { lte: fecha(hoy) } }, orderBy: { proximoEnvio: 'asc' } });
    let enviados = 0;
    for (const e of pendientes) {
      // Una fila dañada no frena a las demás
      try {
        if (this.enCurso.has(e.id)) continue;
        // E151: se reserva antes de tomarlo (sin await en el medio): «enviar ahora» no lo manda otra vez mientras sale
        let liberar!: () => void;
        const reserva = new Promise<void>((ok) => (liberar = ok));
        this.enCurso.set(e.id, reserva);
        try {
          const siguiente = proximoEnvio(hoy, e.frecuencia, e.dia);
          const tomado = await this.prisma.envioProgramado.updateMany({ where: { id: e.id, activo: true, proximoEnvio: e.proximoEnvio }, data: { proximoEnvio: fecha(siguiente) } });
          if (tomado.count !== 1) continue;
          if (!(await this.ejecutar(e, hoy))) enviados++;
        } finally {
          if (this.enCurso.get(e.id) === reserva) this.enCurso.delete(e.id);
          liberar();
        }
      } catch (x) {
        this.log.error(`Envío ${e.id}: ${x instanceof Error ? x.message : String(x)}`);
      }
    }
    return { enviados };
  }

  /** Espera a que termine un envío en segundo plano (pruebas y cierre ordenado). */
  async esperar(id: string) {
    await this.enCurso.get(id);
  }

  /** Contexto con los permisos actuales de quien creó el envío; null si ya no puede ver informes. */
  private async contextoCreador(e: EnvioProgramado): Promise<ContextoRequest | null> {
    const u = await this.prisma.usuario.findUnique({ where: { id: e.creadoPor } });
    if (!u || !u.activo) return null;
    const acceso = await this.prisma.usuarioEmpresa.findUnique({ where: { usuarioId_empresaId: { usuarioId: u.id, empresaId: e.empresaId } }, include: { rol: true, empresa: true } });
    if (!acceso || !acceso.activo || !acceso.empresa.activa) return null;
    const permisos = acceso.rol.permisos.filter(esPermiso);
    if (!u.superadmin && !permisos.includes('informes.ver')) return null;
    if (e.informe === 'RESUMENES_CUENTA' && !u.superadmin && !permisos.includes('cobranzas.gestionar')) throw new BadRequestException(SIN_PERMISO_COBRANZAS);
    return { usuarioId: u.id, empresaId: e.empresaId, permisos, superadmin: u.superadmin, sucursalId: acceso.sucursalId };
  }

  private consulta(e: EnvioProgramado, p: { desde: string; hasta: string }): { informe: InformeExportable; q: Record<string, string> } {
    const moneda: Record<string, string> = e.moneda === 'USD' ? { moneda: 'USD' } : e.moneda === 'HOY' ? { reexpresar: 'true' } : {};
    if (e.informe === 'ANTIGUEDAD_CLIENTES' || e.informe === 'ANTIGUEDAD_PROVEEDORES')
      return { informe: 'antiguedad', q: { tipo: e.informe === 'ANTIGUEDAD_CLIENTES' ? 'clientes' : 'proveedores', fecha: p.hasta, formato: e.formato, ...moneda } };
    const informe = e.informe === 'VENTAS' ? 'ventas' : e.informe === 'MARGENES' ? 'margenes' : 'rotacion';
    return { informe, q: { desde: p.desde, hasta: p.hasta, formato: e.formato, ...(e.agrupar ? { agrupar: e.agrupar } : {}), ...moneda } };
  }

  /** E117: resumen de cuenta a cada cliente con saldo vencido, de a lotes; aviso a los destinatarios con lo enviado y omitido. */
  private async resumenes(e: EnvioProgramado) {
    const cfg = await this.correo.requerida();
    const { clientes } = await this.agenda.agenda({});
    const ids = clientes.map((c) => c.terceroId);
    const nombre = new Map(clientes.map((c) => [c.terceroId, c.cliente]));
    const enviados: { cliente: string }[] = [];
    const omitidos: { cliente: string; motivo: string }[] = [];
    for (let i = 0; i < ids.length; i += LOTE) {
      const r = await this.mailCobranzas.masivo(ids.slice(i, i + LOTE), true);
      enviados.push(...r.enviados);
      // E151: los que masivo saltea tras la caída llegan sin nombre
      omitidos.push(...r.omitidos.map((o) => ({ ...o, cliente: o.cliente || nombre.get(o.terceroId) || '' })));
      // E127: una tanda que no mandó nada y no pudo conectar (masivo marca sin conexión todo lo que sigue a la falla): las siguientes tampoco, se corta acá
      if (!r.enviados.length && r.omitidos.some((o) => o.motivo === SIN_CONEXION)) {
        // E151: los clientes de las tandas no intentadas también figuran en el aviso
        for (const id of ids.slice(i + LOTE)) omitidos.push({ cliente: nombre.get(id) ?? '', motivo: SIN_CONEXION });
        break;
      }
    }
    // Con el servidor caído tampoco sale el aviso: el error queda en el envío
    if (omitidos.some((o) => o.motivo === SIN_CONEXION) && !enviados.length) throw new BadRequestException(SIN_CONEXION);
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({ where: { id: e.empresaId } });
    const detalle = omitidos.map((o) => `- ${o.cliente || 'Cliente'}: ${o.motivo}`).join('\n');
    await this.correo.enviar(cfg, {
      para: e.destinatarios.join(', '), asunto: `${e.nombre} — ${empresa.razonSocial}`,
      texto: `Resúmenes enviados: ${enviados.length}\nOmitidos: ${omitidos.length}${detalle ? `\n\n${detalle}` : ''}\n\n${empresa.razonSocial}`, adjuntos: [],
    }, { tipo: 'INFORME', origenTipo: 'ENVIO_PROGRAMADO', origenId: e.id });
  }

  /** Arma y manda un envío; guarda el resultado. Devuelve el error o null. */
  private async ejecutar(e: EnvioProgramado, hoy: string): Promise<string | null> {
    let error: string | null = null;
    try {
      const ctx = await this.contextoCreador(e);
      if (!ctx) throw new BadRequestException(SIN_PERMISO_CREADOR);
      await this.cls.run(async () => {
        this.cls.set(CLAVE_CONTEXTO, ctx);
        if (e.informe === 'RESUMENES_CUENTA') return this.resumenes(e);
        const p = periodoDe(e.periodo as PeriodoEnvio, hoy);
        const { informe, q } = this.consulta(e, p);
        const cfg = await this.correo.requerida();
        const { archivo } = await this.exportar.informe(informe, q);
        const empresa = await this.tenant.db.empresa.findUniqueOrThrow({ where: { id: e.empresaId } });
        const cuando = informe === 'antiguedad' ? `al ${fAR(p.hasta)}` : `del ${fAR(p.desde)} al ${fAR(p.hasta)}`;
        await this.correo.enviar(cfg, {
          para: e.destinatarios.join(', '), asunto: `${e.nombre} — ${empresa.razonSocial}`,
          texto: `Adjuntamos el informe "${e.nombre}" ${cuando}.\n\n${empresa.razonSocial}`, adjuntos: [{ nombre: archivo!.nombre, contenido: archivo!.contenido }],
        }, { tipo: 'INFORME', origenTipo: 'ENVIO_PROGRAMADO', origenId: e.id });
      });
    } catch (x) {
      error = x instanceof HttpException ? String((x.getResponse() as { message?: unknown }).message ?? x.message) : 'Error inesperado al armar el envío';
      if (!(x instanceof HttpException)) this.log.error(`Envío ${e.id}: ${x instanceof Error ? x.message : String(x)}`);
    }
    // updateMany: si lo eliminaron mientras salía, no falla
    await this.prisma.envioProgramado.updateMany({ where: { id: e.id }, data: error ? { ultimoError: error } : { ultimoEnvio: new Date(), ultimoError: null } });
    return error;
  }
}
