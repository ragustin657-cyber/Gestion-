import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { formatearCuit } from '@gestion/shared';
import type { ClienteEmpresa } from '../prisma/tenant-prisma.service';
import { importeAR } from '../ventas/pdf/pdf-venta';
import { CAUSAS_EGRESO } from './contabilizacion.service';
import { sumaAsignaciones } from './importes-recibo';

const D = Prisma.Decimal;
type Tiempo = { anios: number; meses: number; dias: number };

const DIA = 86400000;
/** Suma meses sin recortar el día: el 31/01 más un mes es el 03/03, así un mismo lapso siempre da el mismo texto. */
const masMeses = (f: Date, n: number) => new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + n, f.getUTCDate()));

/** Tiempo de servicios con el día del egreso incluido (art. 80 LCT, E93). */
export function tiempoServicios(ingreso: Date, egreso: Date): Tiempo {
  const fin = new Date(egreso.getTime() + DIA);
  let meses = 0;
  while (masMeses(ingreso, meses + 1) <= fin) meses++;
  return { anios: Math.floor(meses / 12), meses: meses % 12, dias: Math.round((fin.getTime() - masMeses(ingreso, meses).getTime()) / DIA) };
}

export function textoTiempo(t: Tiempo): string {
  const partes = [[t.anios, 'año', 'años'], [t.meses, 'mes', 'meses'], [t.dias, 'día', 'días']].filter(([n]) => n).map(([n, s, p]) => `${n} ${n === 1 ? s : p}`);
  if (!partes.length) return '0 días';
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

export interface PeriodoCertificado { periodo: string; remunerativo: string; noRemunerativo: string; aportes: string; contribuciones: string }
export interface DatosCertificadoTrabajo {
  empresa: { razonSocial: string; cuit: string; domicilio: string | null };
  empleado: { legajo: number; apellido: string; nombre: string; cuil: string; domicilio: string; fechaIngreso: Date; convenio: string; categoria: string };
  egreso: { fecha: Date; causa: string; tiempo: string };
  periodos: PeriodoCertificado[];
}

const ORDEN_TIPO: Record<string, number> = { MENSUAL: 0, SAC: 1, FINAL: 2 };
const DESTINOS = ['SEGURIDAD_SOCIAL', 'OBRA_SOCIAL'];
export const periodoLiquidacion = (x: { tipo: string; anio: number; mes: number }) => {
  const mm = `${String(x.mes).padStart(2, '0')}/${x.anio}`;
  return x.tipo === 'SAC' ? `SAC ${x.mes === 6 ? '1.er' : '2.º'} semestre ${x.anio}` : x.tipo === 'FINAL' ? `Final ${mm}` : `Mensual ${mm}`;
};

/** Datos del certificado: el egreso de la final cerrada y los recibos del empleado en liquidaciones cerradas. */
export async function datosCertificadoTrabajo(db: ClienteEmpresa, empresaId: string, liquidacionId: string): Promise<DatosCertificadoTrabajo> {
  const liq = await db.liquidacion.findFirst({ where: { id: liquidacionId }, include: { egreso: true } });
  if (!liq) throw new NotFoundException('Liquidación inexistente');
  if (liq.tipo !== 'FINAL' || !liq.egreso) throw new BadRequestException('El certificado de trabajo se emite desde una liquidación final');
  if (liq.estado !== 'CERRADA') throw new BadRequestException('Cierre la liquidación final antes de emitir el certificado de trabajo');
  const eg = liq.egreso;
  const [empresa, emp] = await Promise.all([
    db.empresa.findUniqueOrThrow({ where: { id: empresaId } }),
    db.empleado.findFirstOrThrow({ where: { id: eg.empleadoId } }),
  ]);
  const categoria = await db.categoria.findFirstOrThrow({ where: { id: emp.categoriaId }, include: { convenio: true } });
  const recibos = await db.reciboSueldo.findMany({ where: { empleadoId: emp.id, liquidacion: { estado: 'CERRADA', tipo: { not: 'QUINCENA' } } }, include: { liquidacion: true, renglones: true, contribuciones: true } });
  const conceptos = new Map((await db.concepto.findMany({ where: { id: { in: [...new Set(recibos.flatMap((r) => r.renglones.map((x) => x.conceptoId).filter((c): c is string => !!c)))] } } })).map((c) => [c.id, c]));
  recibos.sort((a, b) => a.liquidacion.anio - b.liquidacion.anio || a.liquidacion.mes - b.liquidacion.mes || ORDEN_TIPO[a.liquidacion.tipo] - ORDEN_TIPO[b.liquidacion.tipo] || a.liquidacion.numero - b.liquidacion.numero);
  const periodos = recibos.map((r) => {
    // Sin los conceptos indemnizatorios de la final ni las asignaciones familiares: no son sueldo
    const indemnizatorios = r.renglones.filter((x) => !x.conceptoId && x.clase !== 'DESCUENTO' && Number(x.codigo) >= 300 && Number(x.codigo) < 400).reduce((s, x) => s.plus(x.importe), new D(0));
    const noRem = new D(r.totalNoRemunerativo).minus(indemnizatorios).minus(sumaAsignaciones(r.renglones, conceptos));
    const aportes = r.renglones.filter((x) => x.clase === 'DESCUENTO' && x.conceptoId && DESTINOS.includes(conceptos.get(x.conceptoId)?.destino ?? '')).reduce((s, x) => s.plus(x.importe), new D(0));
    const contribuciones = r.contribuciones.filter((c) => DESTINOS.includes(c.destino)).reduce((s, c) => s.plus(c.importe), new D(0));
    return { periodo: periodoLiquidacion(r.liquidacion), remunerativo: new D(r.totalRemunerativo).toFixed(2), noRemunerativo: noRem.toFixed(2), aportes: aportes.toFixed(2), contribuciones: contribuciones.toFixed(2) };
  });
  return {
    empresa: { razonSocial: empresa.razonSocial, cuit: empresa.cuit, domicilio: empresa.domicilio },
    empleado: { legajo: emp.legajo, apellido: emp.apellido, nombre: emp.nombre, cuil: emp.cuil, domicilio: emp.domicilio, fechaIngreso: emp.fechaIngreso, convenio: categoria.convenio.nombre, categoria: categoria.nombre },
    egreso: { fecha: eg.fechaEgreso, causa: CAUSAS_EGRESO[eg.causa], tiempo: textoTiempo(tiempoServicios(emp.fechaIngreso, eg.fechaEgreso)) },
    periodos,
  };
}

const fechaAR = (f: Date) => `${String(f.getUTCDate()).padStart(2, '0')}/${String(f.getUTCMonth() + 1).padStart(2, '0')}/${f.getUTCFullYear()}`;

/** Certificado de trabajo del art. 80 de la LCT (E93). */
export function pdfCertificadoTrabajo(d: DatosCertificadoTrabajo): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, compress: process.env.NODE_ENV !== 'test' });
    const partes: Buffer[] = [];
    doc.on('data', (b: Buffer) => partes.push(b)).on('end', () => resolve(Buffer.concat(partes))).on('error', reject);
    doc.fontSize(14).font('Helvetica-Bold').text('CERTIFICADO DE TRABAJO', { align: 'center' });
    doc.fontSize(9).font('Helvetica').text('Art. 80 de la Ley de Contrato de Trabajo', { align: 'center' });
    doc.moveDown();
    const seccion = (t: string) => { doc.moveDown(0.5).font('Helvetica-Bold').fontSize(10).text(t, 40); doc.font('Helvetica').fontSize(9); };
    seccion('EMPLEADOR');
    doc.text(`Razón social: ${d.empresa.razonSocial}`);
    doc.text(`CUIT: ${formatearCuit(d.empresa.cuit)}`);
    if (d.empresa.domicilio) doc.text(`Domicilio: ${d.empresa.domicilio}`);
    seccion('TRABAJADOR');
    doc.text(`Apellido y nombre: ${d.empleado.apellido}, ${d.empleado.nombre}`);
    doc.text(`CUIL: ${formatearCuit(d.empleado.cuil)}`);
    doc.text(`Legajo: ${d.empleado.legajo}`);
    doc.text(`Domicilio: ${d.empleado.domicilio}`);
    seccion('RELACIÓN LABORAL');
    doc.text(`Fecha de ingreso: ${fechaAR(d.empleado.fechaIngreso)}`);
    doc.text(`Fecha de egreso: ${fechaAR(d.egreso.fecha)}`);
    doc.text(`Causa del egreso: ${d.egreso.causa}`);
    doc.text(`Tiempo de servicios: ${d.egreso.tiempo}`);
    doc.text(`Convenio: ${d.empleado.convenio}`);
    doc.text(`Categoría y tareas: ${d.empleado.categoria}`);
    seccion('REMUNERACIONES, APORTES Y CONTRIBUCIONES A LA SEGURIDAD SOCIAL');
    const cols: [string, number, number][] = [['Período', 40, 135], ['Remunerativo', 175, 95], ['No remunerativo', 270, 95], ['Aportes', 365, 90], ['Contribuciones', 455, 100]];
    const fila = (v: string[], negrita = false) => {
      if (doc.y > 760) doc.addPage();
      doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica');
      const y = doc.y;
      v.forEach((t, i) => doc.text(t, cols[i][1], y, { width: cols[i][2], align: i ? 'right' : 'left' }));
      doc.moveDown(0.2);
    };
    fila(cols.map((c) => c[0]), true);
    for (const p of d.periodos) fila([p.periodo, importeAR(p.remunerativo), importeAR(p.noRemunerativo), importeAR(p.aportes), importeAR(p.contribuciones)]);
    const tot = (k: keyof Omit<PeriodoCertificado, 'periodo'>) => importeAR(d.periodos.reduce((s, p) => s.plus(p[k]), new D(0)).toFixed(2));
    fila(['Totales', tot('remunerativo'), tot('noRemunerativo'), tot('aportes'), tot('contribuciones')], true);
    doc.font('Helvetica').fontSize(8).text('Aportes y contribuciones con destino a la seguridad social y a la obra social, ingresados mediante el F.931.', 40);
    doc.moveDown(1.5).fontSize(9).text('Se extiende el presente en cumplimiento del art. 80 de la Ley de Contrato de Trabajo.', 40);
    doc.moveDown(3).text('Lugar y fecha: ______________________          Firma y aclaración del empleador: ______________________', 40);
    doc.end();
  });
}
