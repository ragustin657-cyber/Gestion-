import { validarCuit } from '@gestion/shared';
import { CODIGO_ANTICIPO } from './contabilizacion.service';
import { BadRequestException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { AsignacionEventual, Empleado, Empresa, Prisma, ReciboSueldoRenglon } from '@prisma/client';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { ContribucionesService } from './contribuciones.service';
import { importesRecibo } from './importes-recibo';
import { RENGLONES_FIJOS } from './lsd-conceptos';
import { Datos03, Datos04, DatosConceptoLsd, linea, REG01, REG01_RE, REG02, REG03, REG04, REG05, REG06, REG_CONCEPTO } from './lsd-diseno';
import { reduccionesVigentes } from './reducciones.service';

const D = Prisma.Decimal;
const iso8 = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');
const LARGOS: Record<string, number> = { '01': 35, '02': 115, '03': 51, '04': 370, '05': 65, '06': 93 };
const DIA = 86400000;
type Bases = Pick<Datos04, 'remuneracionBruta' | 'imponible1' | 'imponible2' | 'imponible3' | 'imponible4' | 'imponible5' | 'imponible8' | 'imponible9' | 'base10' | 'detraccion'>;
const basesDe = (im: ReturnType<typeof importesRecibo>): Bases => ({
  remuneracionBruta: im.remuneracionTotal, imponible1: im.imponible1, imponible2: im.imponible2, imponible3: im.imponible3, imponible4: im.imponible4, imponible5: im.imponible5,
  imponible8: im.imponible8, imponible9: im.imponible9, base10: im.imponible11, detraccion: im.detraccion,
});
const mmaaaa = (anio: number, mes: number) => `${String(mes).padStart(2, '0')}/${anio}`;
/** Renglones fijos con cantidad: unidad del Libro (Anexo III) y factor para llevar la cantidad guardada a esa unidad. */
const CANTIDAD_FIJOS: Record<string, [string, number]> = { 200: ['D', 1], 201: ['D', 1], 300: ['A', 1], 310: ['D', 30], 320: ['D', 1], 330: ['D', 1] };

const archivo = (lineas: string[]) => Buffer.from(lineas.map((l) => `${l}\r\n`).join(''), 'latin1');

const CUIT_EMPRESA = 'Cargue un CUIT válido de la empresa para generar el Libro de Sueldos';

/** E122: un valor que no entra en el registro 03 nombra el concepto. */
function conConcepto(codigo: string, f: () => string): string {
  try {
    return f();
  } catch (e) {
    throw new Error(`concepto ${codigo}: ${(e as Error).message}`);
  }
}

/** Archivos de importación del Libro de Sueldos Digital (spec E30). */
@Injectable()
export class LsdService {
  constructor(private readonly tenant: TenantPrisma, private readonly contribuciones: ContribucionesService) {}

  /** Asociación de conceptos (Anexo II): todos los conceptos, activos o no, y los renglones fijos del cálculo. */
  async conceptos() {
    const cs = await this.tenant.db.concepto.findMany({ orderBy: { codigo: 'asc' } });
    const datos: DatosConceptoLsd[] = [
      ...cs.map((c) => ({ codigoArca: c.codigoArca, codigo: c.codigo, descripcion: c.nombre, clase: c.clase })),
      ...RENGLONES_FIJOS.map((r) => ({ codigoArca: r.codigoArca, codigo: r.codigo, descripcion: r.nombre, clase: r.clase })),
    ];
    return { nombre: 'LSD-conceptos.txt', contenido: archivo(datos.map((d) => linea(REG_CONCEPTO, d))) };
  }

  /**
   * Fija o cambia el número del Libro de una liquidación (spec E30 §5; revisión: también si ya tenía uno, p. ej. porque ARCA
   * ya tenía ese número). Siempre mayor que el de las demás liquidaciones del período, así los números nunca bajan.
   */
  async fijarNumero(id: string, numero: number) {
    if (!Number.isInteger(numero) || numero < 1 || numero > 99999) throw new BadRequestException('Número inválido');
    return this.tenant.transaccion(async (tx) => {
      const l = await tx.liquidacion.findUnique({ where: { id } });
      if (!l) throw new NotFoundException('Liquidación inexistente');
      // Se decide con los datos leídos después del bloqueo (una descarga simultánea pudo asignar un número)
      await this.bloquear(tx, l.anio, l.mes);
      const max = (await tx.liquidacion.aggregate({ where: { anio: l.anio, mes: l.mes, id: { not: id } }, _max: { numeroLsd: true } }))._max.numeroLsd ?? 0;
      if (numero <= max) throw new BadRequestException(`El número del Libro debe ser mayor que ${max}, el último del período`);
      await tx.liquidacion.update({ where: { id }, data: { numeroLsd: numero } });
      return { numeroLsd: numero };
    });
  }

  private bloquear(tx: TxEmpresa, anio: number, mes: number) {
    return tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `lsd:${this.tenant.empresaId}:${anio}:${mes}`);
  }

  /** Archivo de importación de una liquidación cerrada (Anexo III, registros 01 a 04; spec E30 §3 a §6). */
  async liquidacion(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const l = await tx.liquidacion.findUnique({ where: { id } });
      if (!l) throw new NotFoundException('Liquidación inexistente');
      if (l.estado !== 'CERRADA') throw new BadRequestException('Solo se descarga el Libro de una liquidación cerrada');
      if (l.tipo === 'QUINCENA') throw new BadRequestException('La primera quincena se declara en la liquidación mensual');
      // Número del Libro: se asigna en la primera descarga y no cambia (serializado por empresa y período)
      await this.bloquear(tx, l.anio, l.mes);
      let numero = (await tx.liquidacion.findUniqueOrThrow({ where: { id } })).numeroLsd;
      if (numero === null) {
        const max = await tx.liquidacion.aggregate({ where: { anio: l.anio, mes: l.mes }, _max: { numeroLsd: true } });
        numero = (max._max.numeroLsd ?? 0) + 1;
        await tx.liquidacion.update({ where: { id }, data: { numeroLsd: numero } });
      }
      const [empresa, param, vigentes] = await Promise.all([
        tx.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } }), this.contribuciones.parametros(tx, l.anio, l.mes), this.contribuciones.vigentes(tx, l.anio, l.mes),
      ]);
      const recibos = (await tx.reciboSueldo.findMany({ where: { liquidacionId: id }, include: { renglones: { orderBy: { orden: 'asc' } } } })).sort((a, b) => a.cuil.localeCompare(b.cuil));
      const empleados = new Map((await tx.empleado.findMany({ where: { id: { in: recibos.map((r) => r.empleadoId) } } })).map((e) => [e.id, e]));
      const sucursales = new Map((await tx.sucursal.findMany()).map((x) => [x.id, x.nombre]));
      const conceptos = new Map((await tx.concepto.findMany()).map((c) => [c.id, c]));
      const fijos = new Map(RENGLONES_FIJOS.map((r) => [r.codigo, r]));
      // En el SAC, los días trabajados del registro 04 son los de la mensual del período (ARCA toma la última liquidación)
      const diasMensual = new Map<string, number>();
      if (l.tipo === 'SAC') {
        const m = await tx.liquidacion.findFirst({ where: { anio: l.anio, mes: l.mes, tipo: 'MENSUAL' } });
        if (m) for (const r of await tx.reciboSueldo.findMany({ where: { liquidacionId: m.id }, select: { empleadoId: true, diasTrabajados: true } })) diasMensual.set(r.empleadoId, r.diasTrabajados);
      }
      const scvo = vigentes.some((c) => c.codigo === 'SCVO' && c.importeFijo.gt(0));
      const reducciones = await reduccionesVigentes(tx, recibos.map((r) => r.empleadoId), l.anio, l.mes);
      const asignaciones = await tx.asignacionEventual.findMany({ where: { empleadoId: { in: recibos.map((r) => r.empleadoId) } }, orderBy: { desde: 'asc' } });
      const observaciones = new Map((await tx.observacionLsd.findMany({ where: { liquidacionId: id } })).map((o) => [o.empleadoId, o.texto]));
      const ini = new Date(Date.UTC(l.anio, l.mes - 1, 1));
      const esSac = l.tipo === 'SAC';
      const esFinal = l.tipo === 'FINAL';
      // E122: sin un CUIT válido el registro 01 no se puede armar (antes, 500)
      if (!validarCuit(empresa.cuit.replace(/\D/g, ''))) throw new BadRequestException(CUIT_EMPRESA);
      const lineas: string[] = [linea(REG01, { cuit: empresa.cuit.replace(/\D/g, ''), periodo: `${l.anio}${String(l.mes).padStart(2, '0')}`, numero, cantidad04: recibos.length })];
      // Todos los empleados sin CBU en un solo error (revisión: no de a uno por intento)
      const sinCbu = recibos.filter((r) => { const e = empleados.get(r.empleadoId)!; return (r.formaPago ?? e.formaPago) === 'TRANSFERENCIA' && !/^\d{22}$/.test((e.cbu ?? '').trim()); });
      if (sinCbu.length) throw new BadRequestException(`${sinCbu.map((r) => `${r.apellido}, ${r.nombre}`).join('; ')}: falta el CBU (22 dígitos) para la acreditación en cuenta`);
      for (const r of recibos) {
        const e = empleados.get(r.empleadoId)!;
        const quien = `${r.apellido}, ${r.nombre}`;
        try {
          const forma = r.formaPago ?? e.formaPago;
          const cbu = (e.cbu ?? '').trim();
          const ingresoEnMes = e.fechaIngreso >= ini;
          lineas.push(linea(REG02, {
            cuil: r.cuil.replace(/\D/g, ''), legajo: String(r.legajo), dependencia: e.sucursalId ? sucursales.get(e.sucursalId) ?? '' : '', cbu: forma === 'TRANSFERENCIA' ? cbu : '',
            diasTope: esFinal || (l.tipo === 'MENSUAL' && ingresoEnMes) ? r.diasTrabajados : 0, fechaPago: iso8(l.fechaPago), formaPago: forma === 'TRANSFERENCIA' ? '3' : '1',
          }));
          for (const x of r.renglones.filter((y) => !new D(y.importe).isZero() && !(y.codigo === CODIGO_ANTICIPO && !y.conceptoId))) lineas.push(conConcepto(x.codigo, () => linea(REG03, this.renglon03(r.cuil, x, conceptos, fijos, esFinal))));
          const im = importesRecibo(r, l, param, conceptos, { esSac, esFinal });
          lineas.push(linea(REG04, this.datos04(r.cuil, e, empresa, ini, scvo, reducciones.has(e.id), esSac ? diasMensual.get(e.id) ?? 0 : r.diasTrabajados, basesDe(im))));
          // Registros opcionales (spec E99): 05 por asignación eventual del mes (no en el SAC) y 06 con la observación
          if (!esSac) for (const x of this.registros05(r.cuil, e, asignaciones.filter((a) => a.empleadoId === e.id), l.anio, l.mes, im.remuneracionTotal)) lineas.push(linea(REG05, x));
          const obs = observaciones.get(e.id);
          if (obs) lineas.push(linea(REG06, { cuil: r.cuil.replace(/\D/g, ''), texto: obs }));
        } catch (err) {
          if (err instanceof BadRequestException) throw err;
          throw new BadRequestException(`${quien}: ${(err as Error).message}`);
        }
      }
      // Controles del diseño: largo de cada línea y cantidad de registros 04
      for (const x of lineas) if (x.length !== LARGOS[x.slice(0, 2)]) throw new InternalServerErrorException(`Error interno: registro ${x.slice(0, 2)} de largo ${x.length}`);
      if (lineas.filter((x) => x.startsWith('04')).length !== recibos.length) throw new InternalServerErrorException('Error interno: cantidad de registros 04');
      return { nombre: `LSD-${empresa.cuit.replace(/\D/g, '')}-${l.anio}${String(l.mes).padStart(2, '0')}-${numero}.txt`, contenido: archivo(lineas), numero };
    }, { timeout: 60000 });
  }

  /** Datos del registro 04 con los atributos actuales del empleado. */
  private datos04(cuil: string, e: Empleado, empresa: Empresa, ini: Date, scvo: boolean, reduccion: boolean, dias: number, b: Bases): Datos04 {
    const ingresoEnMes = e.fechaIngreso >= ini;
    return {
      cuil: cuil.replace(/\D/g, ''), conyuge: e.conyuge, hijos: e.cantidadHijos, cct: e.trabajadorConvencionado, scvo, tipoEmpresa: empresa.tipoEmpresaSicoss,
      situacion: e.codigoSituacion, condicion: e.codigoCondicion, actividad: e.codigoActividad, modalidad: e.codigoModalidad, siniestrado: e.codigoSiniestrado,
      zona: e.codigoZona ?? empresa.codigoZonaSicoss, diaInicio: ingresoEnMes ? e.fechaIngreso.getUTCDate() : 1, reduccion, dias,
      obraSocial: e.codigoObraSocial, adherentes: e.adherentesObraSocial, ...b,
    };
  }

  /**
   * Registros 05 del mes (spec E99): uno por asignación que toque el mes dentro de la relación laboral; la remuneración bruta
   * se prorratea por los días de cada asignación y la última lleva el resto. Egreso: el de la asignación si termina en el mes.
   */
  private registros05(cuil: string, e: Empleado, as: AsignacionEventual[], anio: number, mes: number, bruta: Prisma.Decimal) {
    const ini = new Date(Date.UTC(anio, mes - 1, 1)), fin = new Date(Date.UTC(anio, mes, 0));
    const desdeMes = e.fechaIngreso > ini ? e.fechaIngreso : ini;
    const hastaMes = e.fechaEgreso && e.fechaEgreso < fin ? e.fechaEgreso : fin;
    const tramos = as.map((a) => {
      const d = a.desde > desdeMes ? a.desde : desdeMes, h = a.hasta && a.hasta < hastaMes ? a.hasta : hastaMes;
      return { a, dias: Math.round((h.getTime() - d.getTime()) / DIA) + 1 };
    }).filter((t) => t.dias > 0);
    const total = tramos.reduce((s, t) => s + t.dias, 0);
    let resto = new D(bruta);
    // La prestación termina con el egreso del empleado si es anterior al fin de la asignación (revisión E99)
    const finPrestacion = (a: AsignacionEventual) => (a.hasta && (!e.fechaEgreso || a.hasta <= e.fechaEgreso) ? a.hasta : e.fechaEgreso);
    return tramos.map((t, i) => {
      const imp = i === tramos.length - 1 ? resto : new D(bruta).times(t.dias).div(total).toDecimalPlaces(2, D.ROUND_HALF_UP);
      resto = resto.minus(imp);
      return {
        cuil: cuil.replace(/\D/g, ''), categoria: t.a.categoria, puesto: t.a.puesto, ingreso: iso8(t.a.desde), egreso: (() => { const f = finPrestacion(t.a); return f && f <= fin ? iso8(f) : ''; })(),
        remuneracion: imp, cuitEmpleador: t.a.cuitUsuaria,
      };
    });
  }

  /**
   * Archivo de la rectificativa sin impacto en las liquidaciones (envío RE, guía de rectificativas caso 2.B; spec E99): registro 01
   * y un 04 por empleado elegido, con los datos actuales del empleado y las bases de todas las liquidaciones cerradas del mes.
   */
  async rectificativa(anio: number, mes: number, empleadoIds: string[]) {
    if (!Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12) throw new BadRequestException('Mes inválido');
    if (!empleadoIds.length) throw new BadRequestException('Elija al menos un empleado');
    const db = this.tenant.db;
    const liqs = await db.liquidacion.findMany({ where: { anio, mes, tipo: { not: 'QUINCENA' } } });
    const mensual = liqs.find((l) => l.tipo === 'MENSUAL');
    if (mensual && mensual.estado !== 'CERRADA') throw new BadRequestException(`La liquidación mensual de ${mmaaaa(anio, mes)} no está cerrada`);
    const cerradas = liqs.filter((l) => l.estado === 'CERRADA');
    if (!cerradas.length) throw new BadRequestException(`No hay liquidaciones cerradas de ${mmaaaa(anio, mes)}`);
    const [empresa, param, vigentes] = await Promise.all([
      db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } }), this.contribuciones.parametros(db, anio, mes), this.contribuciones.vigentes(db, anio, mes),
    ]);
    const empleados = await db.empleado.findMany({ where: { id: { in: empleadoIds } } });
    if (empleados.length !== new Set(empleadoIds).size) throw new NotFoundException('Empleado inexistente');
    const recibos = await db.reciboSueldo.findMany({ where: { liquidacionId: { in: cerradas.map((l) => l.id) }, empleadoId: { in: empleadoIds } }, include: { renglones: true } });
    const sin = empleados.filter((e) => !recibos.some((r) => r.empleadoId === e.id));
    if (sin.length) throw new BadRequestException(`Sin liquidaciones cerradas de ${mmaaaa(anio, mes)}: ${sin.map((e) => `${e.apellido}, ${e.nombre}`).join('; ')}`);
    const conceptos = new Map((await db.concepto.findMany()).map((c) => [c.id, c]));
    const scvo = vigentes.some((c) => c.codigo === 'SCVO' && c.importeFijo.gt(0));
    const reducciones = await reduccionesVigentes(db, empleadoIds, anio, mes);
    const ini = new Date(Date.UTC(anio, mes - 1, 1));
    const cero = () => new D(0);
    const lineas: string[] = [];
    for (const e of [...empleados].sort((a, b) => a.cuil.localeCompare(b.cuil))) {
      const b: Bases = { remuneracionBruta: cero(), imponible1: cero(), imponible2: cero(), imponible3: cero(), imponible4: cero(), imponible5: cero(), imponible8: cero(), imponible9: cero(), base10: cero(), detraccion: cero() };
      let dias = 0;
      for (const r of recibos.filter((x) => x.empleadoId === e.id)) {
        const l = cerradas.find((x) => x.id === r.liquidacionId)!;
        const im = basesDe(importesRecibo(r, l, param, conceptos, { esSac: l.tipo === 'SAC', esFinal: l.tipo === 'FINAL' }));
        for (const k of Object.keys(b) as (keyof Bases)[]) b[k] = b[k].plus(im[k]);
        // Días trabajados: los de la mensual o la final (el SAC no los informa)
        if (l.tipo !== 'SAC') dias = r.diasTrabajados;
      }
      try {
        lineas.push(linea(REG04, this.datos04(e.cuil, e, empresa, ini, scvo, reducciones.has(e.id), dias, b)));
      } catch (err) {
        throw new BadRequestException(`${e.apellido}, ${e.nombre}: ${(err as Error).message}`);
      }
    }
    const cuit = empresa.cuit.replace(/\D/g, '');
    if (!validarCuit(cuit)) throw new BadRequestException(CUIT_EMPRESA);
    const periodo = `${anio}${String(mes).padStart(2, '0')}`;
    const todas = [linea(REG01_RE, { cuit, periodo, cantidad04: lineas.length }), ...lineas];
    for (const x of todas) if (x.length !== LARGOS[x.slice(0, 2)]) throw new InternalServerErrorException(`Error interno: registro ${x.slice(0, 2)} de largo ${x.length}`);
    return { nombre: `LSD-RE-${cuit}-${periodo}.txt`, contenido: archivo(todas) };
  }

  /** Registro 03 de un renglón (spec E30 §4.1 y §4.2). */
  private renglon03(cuil: string, x: ReciboSueldoRenglon, conceptos: Map<string, { codigo: string; tipo: string }>, fijos: Map<string, unknown>, esFinal: boolean): Datos03 {
    const c = x.conceptoId ? conceptos.get(x.conceptoId) : undefined;
    // El SAC de la final se informa con el código propio 201 (SAC proporcional, 120003)
    const codigo = c ? c.codigo : x.codigo === '200' && esFinal ? '201' : x.codigo;
    if (!c && !fijos.has(codigo)) throw new Error(`el renglón ${x.codigo} no tiene código ARCA`);
    const importe = new D(x.importe);
    const positivo = importe.gt(0);
    const dc = x.clase === 'DESCUENTO' ? (positivo ? 'D' : 'C') : positivo ? 'C' : 'D';
    let unidad = '';
    let factor = 1;
    if (c?.tipo === 'HORAS_EXTRA') unidad = 'H';
    else if (c?.tipo === 'VACACIONES' && positivo) unidad = 'D';
    else if (!c && CANTIDAD_FIJOS[codigo]) [unidad, factor] = CANTIDAD_FIJOS[codigo];
    // E123: ARCA exige la cantidad en horas extra y vacaciones: no se informa 00000
    if ((c?.tipo === 'HORAS_EXTRA' || (c?.tipo === 'VACACIONES' && positivo)) && x.cantidad === null) {
      throw new Error(`falta la cantidad de ${unidad === 'H' ? 'horas' : 'días'} (recalcule la liquidación)`);
    }
    const cantidad = unidad && x.cantidad !== null ? new D(x.cantidad).times(factor) : null;
    return { cuil: cuil.replace(/\D/g, ''), codigo, cantidad, unidad: cantidad ? unidad : '', importe: importe.abs(), dc };
  }
}
