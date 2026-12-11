import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { TipoCuenta } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { conUnicidad } from '../../comun/errores';
import { fechaQuery } from '../../compras/consultas/consultas.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { D, Dec, esDescendiente, nivelDe } from '../consultas/saldos';

export interface DatosGrupo { nombre: string; empresas: string[]; cuentasEliminacion: string[] }
export interface FilaConsolidada { codigo: string; nombre: string; nivel: number; importes: Record<string, string>; eliminacion: string; consolidado: string }
export interface BloqueConsolidado { filas: FilaConsolidada[]; totales: Record<string, string> }

const BLOQUES: [clave: 'activo' | 'pasivo' | 'patrimonioNeto' | 'resultadosPositivos' | 'resultadosNegativos', tipo: TipoCuenta][] = [
  ['activo', 'ACTIVO'], ['pasivo', 'PASIVO'], ['patrimonioNeto', 'PATRIMONIO_NETO'], ['resultadosPositivos', 'RESULTADO_POSITIVO'], ['resultadosNegativos', 'RESULTADO_NEGATIVO'],
];
const deudora = (t: TipoCuenta) => t === 'ACTIVO' || t === 'RESULTADO_NEGATIVO';
const porCodigo = (a: { codigo: string }, b: { codigo: string }) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true });

/**
 * Consolidación de empresas (E75). Lee la contabilidad de las otras empresas del grupo con el cliente sin filtro
 * de empresa, siempre con `empresaId` explícito y tras verificar que el usuario tiene acceso a cada una.
 */
@Injectable()
export class ConsolidacionService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private ctx() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
  }

  /** Otras empresas activas en las que el usuario puede ver la contabilidad. */
  async empresasAccesibles() {
    const c = this.ctx();
    const accesos = await this.prisma.usuarioEmpresa.findMany({
      where: { usuarioId: c.usuarioId, activo: true, empresa: { activa: true }, empresaId: { not: this.tenant.empresaId } },
      include: { rol: true, empresa: true },
    });
    return accesos
      .filter((a) => c.superadmin || a.rol.permisos.includes('plancuentas.ver'))
      .map((a) => ({ id: a.empresaId, razonSocial: a.empresa.razonSocial }))
      .sort((a, b) => a.razonSocial.localeCompare(b.razonSocial, 'es'));
  }

  private async verificarAcceso(ids: string[]) {
    const accesibles = new Set((await this.empresasAccesibles()).map((e) => e.id));
    for (const id of ids) {
      if (accesibles.has(id)) continue;
      const e = await this.prisma.empresa.findUnique({ where: { id } });
      throw new ForbiddenException(`No tiene acceso a la contabilidad de ${e?.razonSocial ?? 'una empresa del grupo'}`);
    }
  }

  private async validar(d: DatosGrupo) {
    if (!d.empresas.length) throw new BadRequestException('Agregue al menos otra empresa al grupo');
    if (d.empresas.includes(this.tenant.empresaId)) throw new BadRequestException('La empresa actual es la controlante: no la agregue al grupo');
    if (new Set(d.empresas).size !== d.empresas.length) throw new BadRequestException('Hay empresas repetidas en el grupo');
    await this.verificarAcceso(d.empresas);
  }

  listar() {
    return this.tenant.db.grupoConsolidacion.findMany({ orderBy: { nombre: 'asc' } });
  }

  private async grupo(id: string) {
    const g = await this.tenant.db.grupoConsolidacion.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('Grupo no encontrado');
    return g;
  }

  async crear(d: DatosGrupo) {
    await this.validar(d);
    return conUnicidad('Ya existe un grupo con ese nombre', () => this.tenant.transaccion(async (tx) => {
      const g = await tx.grupoConsolidacion.create({ data: { empresaId: this.tenant.empresaId, ...d } });
      await this.auditoria.registrar(tx, { entidad: 'GrupoConsolidacion', entidadId: g.id, accion: 'CREAR', datos: d });
      return g;
    }));
  }

  async modificar(id: string, d: DatosGrupo) {
    await this.grupo(id);
    await this.validar(d);
    return conUnicidad('Ya existe un grupo con ese nombre', () => this.tenant.transaccion(async (tx) => {
      const g = await tx.grupoConsolidacion.update({ where: { id }, data: d });
      await this.auditoria.registrar(tx, { entidad: 'GrupoConsolidacion', entidadId: id, accion: 'MODIFICAR', datos: d });
      return g;
    }));
  }

  async eliminar(id: string) {
    await this.grupo(id);
    return this.tenant.transaccion(async (tx) => {
      await tx.grupoConsolidacion.delete({ where: { id } });
      await this.auditoria.registrar(tx, { entidad: 'GrupoConsolidacion', entidadId: id, accion: 'ELIMINAR' });
      return { ok: true };
    });
  }

  /** Balance consolidado a la fecha: una columna por empresa, eliminaciones y consolidado. */
  async balance(id: string, q: { fecha?: string; nivel?: string }) {
    const g = await this.grupo(id);
    await this.verificarAcceso(g.empresas);
    const nivel = q.nivel ? Number(q.nivel) : 3;
    if (!Number.isInteger(nivel) || nivel < 1) throw new BadRequestException('Nivel inválido');
    const fecha = fechaQuery(q.fecha) ?? new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
    const ids = [this.tenant.empresaId, ...g.empresas];
    const filasEmpresa = await this.prisma.empresa.findMany({ where: { id: { in: ids } } });
    const empresas = ids.map((i) => filasEmpresa.find((e) => e.id === i)).filter((e): e is NonNullable<typeof e> => !!e);
    const avisos: string[] = [];
    /** Catálogo por código: nombre y tipo, primero de la controlante. */
    const catalogo = new Map<string, { nombre: string; tipo: TipoCuenta; imputable: boolean }>();
    /** Saldo deudor neto por código imputable y empresa. */
    const saldos = new Map<string, Map<string, Dec>>();
    const resumen: { id: string; razonSocial: string; ejercicio: number | null }[] = [];
    for (const e of empresas) {
      const ej = await this.prisma.ejercicio.findFirst({ where: { empresaId: e.id, desde: { lte: fecha }, hasta: { gte: fecha } } });
      resumen.push({ id: e.id, razonSocial: e.razonSocial, ejercicio: ej?.numero ?? null });
      const cuentas = await this.prisma.cuentaContable.findMany({ where: { empresaId: e.id } });
      for (const c of cuentas) {
        const previa = catalogo.get(c.codigo);
        if (!previa) catalogo.set(c.codigo, { nombre: c.nombre, tipo: c.tipo, imputable: c.imputable });
        else if (previa.tipo !== c.tipo) avisos.push(`La cuenta ${c.codigo} tiene otro tipo en ${e.razonSocial}: se usa el de la controlante`);
      }
      if (!ej) {
        avisos.push(`${e.razonSocial} no tiene ejercicio contable para la fecha`);
        continue;
      }
      const g2 = await this.prisma.asientoRenglon.groupBy({
        by: ['cuentaContableId'],
        where: { empresaId: e.id, asiento: { empresaId: e.id, ejercicioId: ej.id, fecha: { lte: fecha }, tipo: { notIn: ['CIERRE', 'REFUNDICION'] } } },
        _sum: { debe: true, haber: true },
      });
      const codigoDe = new Map(cuentas.map((c) => [c.id, c.codigo]));
      for (const x of g2) {
        const codigo = codigoDe.get(x.cuentaContableId)!;
        const neto = new D(x._sum.debe ?? 0).minus(x._sum.haber ?? 0);
        if (neto.isZero()) continue;
        const m = saldos.get(codigo) ?? new Map<string, Dec>();
        m.set(e.id, (m.get(e.id) ?? new D(0)).plus(neto));
        saldos.set(codigo, m);
      }
    }
    const elimina = (codigo: string) => g.cuentasEliminacion.some((r) => esDescendiente(codigo, r));
    const bloques = {} as Record<(typeof BLOQUES)[number][0], BloqueConsolidado>;
    const totalConsolidado = {} as Record<(typeof BLOQUES)[number][0], { consolidado: Dec; eliminacion: Dec }>;
    for (const [clave, tipo] of BLOQUES) {
      const signo = (v: Dec) => (deudora(tipo) ? v : v.neg());
      const imputables = [...saldos.keys()].filter((c) => catalogo.get(c)?.tipo === tipo);
      // Filas: cada imputable con saldo y todos sus rubros, hasta el nivel pedido; importes sumados por prefijo.
      const codigos = new Set<string>();
      for (const c of imputables) {
        const partes = c.split('.');
        for (let i = 1; i <= partes.length; i++) if (i <= nivel) codigos.add(partes.slice(0, i).join('.'));
      }
      const suma = (codigo: string) => {
        const importes = new Map<string, Dec>(empresas.map((e) => [e.id, new D(0)]));
        let eliminacion = new D(0);
        for (const c of imputables) {
          if (!esDescendiente(c, codigo)) continue;
          let total = new D(0);
          for (const [eid, v] of saldos.get(c)!) {
            importes.set(eid, importes.get(eid)!.plus(signo(v)));
            total = total.plus(signo(v));
          }
          if (elimina(c)) eliminacion = eliminacion.minus(total);
        }
        const bruto = [...importes.values()].reduce((t, v) => t.plus(v), new D(0));
        return { importes, eliminacion, consolidado: bruto.plus(eliminacion) };
      };
      const texto = (x: ReturnType<typeof suma>) => ({
        importes: Object.fromEntries([...x.importes].map(([k, v]) => [k, v.toString()])), eliminacion: x.eliminacion.toString(), consolidado: x.consolidado.toString(),
      });
      const filas = [...codigos].map((codigo) => ({ codigo, nombre: catalogo.get(codigo)?.nombre ?? '', nivel: nivelDe(codigo), ...texto(suma(codigo)) })).sort(porCodigo);
      // Totales: una sola pasada por los saldos (un código puede ser imputable en una empresa y rubro en otra).
      const tot = { importes: new Map<string, Dec>(empresas.map((e) => [e.id, new D(0)])), eliminacion: new D(0), consolidado: new D(0) };
      for (const c of imputables) {
        for (const [eid, v] of saldos.get(c)!) {
          tot.importes.set(eid, tot.importes.get(eid)!.plus(signo(v)));
          tot.consolidado = tot.consolidado.plus(signo(v));
          if (elimina(c)) tot.eliminacion = tot.eliminacion.minus(signo(v));
        }
      }
      tot.consolidado = tot.consolidado.plus(tot.eliminacion);
      const t = texto(tot);
      bloques[clave] = { filas, totales: { ...t.importes, eliminacion: t.eliminacion, consolidado: t.consolidado } };
      totalConsolidado[clave] = { consolidado: tot.consolidado, eliminacion: tot.eliminacion };
    }
    const cuadre = (k: 'consolidado' | 'eliminacion') => {
      const v = (b: (typeof BLOQUES)[number][0]) => totalConsolidado[b][k];
      return v('activo').minus(v('pasivo')).minus(v('patrimonioNeto')).minus(v('resultadosPositivos').minus(v('resultadosNegativos')));
    };
    const difElim = cuadre('eliminacion');
    if (!difElim.isZero()) avisos.push(`Las cuentas de eliminación no se compensan: diferencia ${difElim.abs().toString()}`);
    return { grupo: { id: g.id, nombre: g.nombre }, fecha, empresas: resumen, bloques, control: cuadre('consolidado').toString(), avisos };
  }
}
