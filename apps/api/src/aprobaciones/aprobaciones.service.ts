import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { Candidato, nivelActual, puedeFirmar } from './motor';
import { Prisma, TipoOrdenAprobacion } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { Circuito, DatosTramos, NivelConfig, TramoConfig } from './tipos';

/** E68: tramos de aprobación por monto de las órdenes de compra y de pago. */
@Injectable()
export class AprobacionesService {
  constructor(private readonly tenant: TenantPrisma, private readonly auditoria: AuditoriaService, private readonly cls: ClsService) {}

  get db(): TxEmpresa {
    return this.tenant.db;
  }

  /** Tramos del tipo, ordenados por monto desde. */
  async tramos(tx: TxEmpresa, tipo: TipoOrdenAprobacion): Promise<TramoConfig[]> {
    const t = await tx.tramoAprobacion.findMany({ where: { tipo }, orderBy: { desde: 'asc' } });
    return t.map((x) => ({ desde: x.desde.toString(), niveles: x.niveles as NivelConfig[] }));
  }

  reemplazarTramos(tipo: TipoOrdenAprobacion, d: DatosTramos) {
    return this.tenant.transaccion(async (tx) => {
      const desdes = d.tramos.map((t) => new Prisma.Decimal(t.desde).toFixed(2));
      if (new Set(desdes).size !== desdes.length) throw new BadRequestException('Hay dos tramos con el mismo monto desde');
      const rolIds = [...new Set(d.tramos.flatMap((t) => t.niveles.flatMap((n) => n.rolIds)))];
      if (rolIds.length && (await tx.rol.count({ where: { id: { in: rolIds } } })) !== rolIds.length) throw new BadRequestException('Rol inválido');
      await tx.tramoAprobacion.deleteMany({ where: { tipo } });
      for (const t of d.tramos) {
        await tx.tramoAprobacion.create({
          data: { empresaId: this.tenant.empresaId, tipo, desde: t.desde, niveles: t.niveles.map((n) => ({ nombre: n.nombre, rolIds: n.rolIds })) },
        });
      }
      await this.auditoria.registrar(tx, { entidad: 'TramoAprobacion', entidadId: this.tenant.empresaId, accion: 'MODIFICAR', datos: { tipo, tramos: d.tramos } });
      return { tramos: await this.tramos(tx, tipo) };
    });
  }

  /** Usuarios activos de la empresa que podrían firmar, y el usuario que hace el pedido. */
  async firmantes(tx: TxEmpresa): Promise<{ candidatos: Candidato[]; yo: Candidato }> {
    const ctx = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
    const ue = await tx.usuarioEmpresa.findMany({
      where: { activo: true, usuario: { activo: true } },
      include: { rol: { select: { permisos: true } }, usuario: { select: { superadmin: true } } },
    });
    const candidatos = ue.map((x) => ({ usuarioId: x.usuarioId, rolId: x.rolId, permisos: x.rol.permisos, superadmin: x.usuario.superadmin }));
    const propio = candidatos.find((c) => c.usuarioId === ctx.usuarioId);
    const yo: Candidato = { usuarioId: ctx.usuarioId, rolId: propio?.rolId ?? '', permisos: ctx.permisos, superadmin: ctx.superadmin };
    return { candidatos, yo };
  }

  /** Si el usuario del pedido puede firmar el nivel actual (para bandejas y botones). */
  evaluar(f: { candidatos: Candidato[]; yo: Candidato }, circuito: Circuito, creadoPor: string, permiso: string) {
    return puedeFirmar({ circuito, creadoPor, usuario: f.yo, candidatos: f.candidatos, permiso });
  }

  /** Firma el nivel actual: 403 con el motivo si no le corresponde. Devuelve el circuito firmado. */
  async firmar(tx: TxEmpresa, circuito: Circuito, creadoPor: string, permiso: string) {
    const f = await this.firmantes(tx);
    const r = this.evaluar(f, circuito, creadoPor, permiso);
    if (!r.puede) throw new ForbiddenException(r.motivo);
    const i = nivelActual(circuito);
    const nuevo: Circuito = circuito.map((n, j) => (j === i
      ? { ...n, firmadoPor: f.yo.usuarioId, firmadoEn: new Date().toISOString(), ...(r.autoaprobacion ? { autoaprobacion: true } : {}) }
      : n));
    return { circuito: nuevo, nivel: circuito[i].nombre, autoaprobacion: r.autoaprobacion, completo: nivelActual(nuevo) < 0 };
  }

  /** Exige poder firmar el nivel actual (para rechazar). */
  async exigirFirmante(tx: TxEmpresa, circuito: Circuito, creadoPor: string, permiso: string) {
    const r = this.evaluar(await this.firmantes(tx), circuito, creadoPor, permiso);
    if (!r.puede) throw new ForbiddenException(r.motivo);
  }

  /** Datos de firmas para el detalle de una orden: nombres, nivel actual y si quien mira puede firmar. */
  async detalle(tx: TxEmpresa, circuito: Circuito | null, creadoPor: string, permiso: string) {
    if (!circuito) return { circuito: null, nivelActual: -1, puedoFirmar: false };
    const ids = circuito.map((n) => n.firmadoPor).filter((x): x is string => !!x);
    const nombres = new Map((await tx.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })).map((u) => [u.id, u.nombre]));
    const actual = nivelActual(circuito);
    return {
      circuito: circuito.map((n) => (n.firmadoPor ? { ...n, firmadoPorNombre: nombres.get(n.firmadoPor) } : n)),
      nivelActual: actual,
      puedoFirmar: actual >= 0 && this.evaluar(await this.firmantes(tx), circuito, creadoPor, permiso).puede,
    };
  }
}
