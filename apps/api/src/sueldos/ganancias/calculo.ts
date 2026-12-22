import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const r2 = (x: Dec) => x.toDecimalPlaces(2, D.ROUND_HALF_UP);
const f = (x: Dec) => r2(x).toFixed(2);
/** E132: importes de los avisos en formato argentino ($ 30.000,00). */
const fAR = (x: Dec) => `$ ${Number(r2(x).toFixed(2)).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cero = () => new D(0);

export type TipoDeduccion =
  | 'CUOTAS_MEDICAS' | 'SEGURO_MUERTE' | 'SEGURO_MIXTO' | 'SEGURO_RETIRO' | 'DONACIONES' | 'INTERESES_HIPOTECARIOS' | 'SEPELIO' | 'GASTOS_MEDICOS'
  | 'INDUMENTARIA' | 'ALQUILER' | 'ALQUILER_10' | 'SERVICIO_DOMESTICO' | 'SGR' | 'VEHICULOS_CORREDORES' | 'INTERESES_CORREDORES' | 'EDUCACION' | 'CAJAS_JUBILACION' | 'ANTARTIDA' | 'ACTORES' | 'OTRA';

export const NOMBRE_DEDUCCION: Record<TipoDeduccion, string> = {
  CUOTAS_MEDICAS: 'Cuotas médico-asistenciales', SEGURO_MUERTE: 'Primas de seguro para el caso de muerte', SEGURO_MIXTO: 'Primas de ahorro de seguros mixtos',
  SEGURO_RETIRO: 'Planes de seguro de retiro privados', DONACIONES: 'Donaciones', INTERESES_HIPOTECARIOS: 'Intereses de préstamo hipotecario', SEPELIO: 'Gastos de sepelio',
  GASTOS_MEDICOS: 'Gastos médicos y paramédicos', INDUMENTARIA: 'Indumentaria y equipamiento', ALQUILER: 'Alquiler de casa habitación', ALQUILER_10: 'Alquiler de casa habitación – 10 % (art. 85 inc. k)', ANTARTIDA: 'Antártida Argentina – adicional remunerativo', ACTORES: 'Actores – retribución a representantes (RG 2442/08)', SERVICIO_DOMESTICO: 'Personal doméstico',
  SGR: 'Aporte a sociedades de garantía recíproca', VEHICULOS_CORREDORES: 'Vehículos de corredores y viajantes', INTERESES_CORREDORES: 'Intereses de corredores y viajantes',
  EDUCACION: 'Gastos de educación', CAJAS_JUBILACION: 'Aportes a cajas de jubilación', OTRA: 'Otra deducción',
};

export interface TablaCalc {
  gni: Dec; deduccionEspecial: Dec; conyuge: Dec; hijo: Dec; hijoIncapacitado: Dec;
  topeHipotecario: Dec; topeSeguroMuerte: Dec; topeSeguroMixto: Dec; topeSeguroRetiro: Dec; topeSepelio: Dec;
  /** Deducción específica J/P/R (E103); las tablas viejas la traen en 0. */
  deduccionEspecifica?: Dec;
  tramos: { desde: Dec; hasta: Dec | null; fijo: Dec; porcentaje: Dec }[];
}

/** Datos acumulados a los meses 1..mes del año fiscal (spec E31 §5). La tabla llega ya acumulada (E32 §3). */
export interface DatosGanancias {
  mes: number;
  tabla: TablaCalc;
  bruta: Dec;
  aportes: Dec;
  deducciones: { tipo: TipoDeduccion; importe: Dec }[];
  /** Cargas de familia con su importe ya acumulado (E32 §3). */
  cargas: { parentesco: 'CONYUGE' | 'HIJO' | 'HIJO_INCAPACITADO' | 'OTRO'; importe: Dec }[];
  retenidoAnterior: Dec;
  /** Lo retenido en el año por esta empresa (límite de la devolución). */
  retenidoEmpresa: Dec;
  brutaRecibo: Dec;
  /** Pagos a cuenta del F.572 acumulados al mes (E32 §4). */
  pagosACuenta?: Dec;
  /** Impuesto autorretenido por el trabajador (RG 5683/25, E106): descuenta como un pago, nunca genera devolución del empleador. */
  autorretenido?: Dec;
  /** Neto del recibo antes de la retención: la retención no lo deja negativo (revisión E31). */
  netoRecibo?: Dec;
  /** F.572 sección 5: jubilado, pensionado o retirado (deducción específica, E103). */
  jubilado?: boolean;
  /** Zona patagónica (Ley 23.272): GNI, especial y cargas de familia con el 22 % (art. 30, E105). */
  zonaPatagonica?: boolean;
}

export interface HojaGanancias {
  mes: number; bruta: string; aportes: string; gananciaNeta: string;
  deducciones: { tipo: TipoDeduccion; nombre: string; informado: string; computado: string }[];
  personales: { gni: string; especial: string; cargas: string; especifica?: string };
  sujeta: string; tramo: { desde: string; fijo: string; porcentaje: string }; impuesto: string;
  retenidoAnterior: string; pagosACuenta: string; autorretenido?: string; calculado: string; topeMes: string; importe: string; noRetenido: string;
  avisos: string[];
}

/** Incremento de las deducciones del art. 30 en la zona patagónica (Ley 23.272). */
export const ZONA_PATAGONICA = 1.22;

const CON_TOPE_PORCENTUAL: TipoDeduccion[] = ['CUOTAS_MEDICAS', 'GASTOS_MEDICOS', 'DONACIONES'];

/**
 * Retención de Ganancias de cuarta del mes (RG 4003, spec E31 §5): acumulado del año, deducciones con sus topes prorrateados
 * por mes/12, escala prorrateada, menos lo retenido; devolución hasta lo retenido por la empresa y tope del 35 % del recibo.
 */
export function retencionGanancias(d: DatosGanancias): { importe: Dec; hoja: HojaGanancias } {
  const t = d.tabla;
  // La tabla llega acumulada al mes (o anual): no se prorratea acá (E32 §3)
  const p = (x: Dec) => x;
  const avisos: string[] = [];
  const informado = new Map<TipoDeduccion, Dec>();
  for (const x of d.deducciones) informado.set(x.tipo, (informado.get(x.tipo) ?? cero()).plus(x.importe));
  const computado = new Map<TipoDeduccion, Dec>();
  const limitar = (tipo: TipoDeduccion, valor: Dec, tope: Dec | null) => computado.set(tipo, r2(tope ? D.min(valor, tope) : valor));
  // Deducciones sin tope porcentual (§5.3)
  for (const [tipo, v] of informado) {
    switch (tipo) {
      case 'SEGURO_MUERTE': limitar(tipo, v, p(t.topeSeguroMuerte)); break;
      case 'SEGURO_MIXTO': limitar(tipo, v, p(t.topeSeguroMixto)); break;
      case 'SEGURO_RETIRO': limitar(tipo, v, p(t.topeSeguroRetiro)); break;
      case 'INTERESES_HIPOTECARIOS': limitar(tipo, v, p(t.topeHipotecario)); break;
      case 'SEPELIO': limitar(tipo, v, p(t.topeSepelio)); break;
      case 'ALQUILER': limitar(tipo, v.times(0.4), p(t.gni)); break;
      // Art. 85 inc. k (Ley 27.737): 10 % adicional sin tope, con contrato registrado
      case 'ALQUILER_10': limitar(tipo, v.times(0.1), null); break;
      case 'SERVICIO_DOMESTICO': limitar(tipo, v, p(t.gni)); break;
      case 'EDUCACION': limitar(tipo, v.times(0.4), p(t.gni).times(0.4)); break;
      case 'INDUMENTARIA': case 'SGR': case 'VEHICULOS_CORREDORES': case 'INTERESES_CORREDORES': case 'CAJAS_JUBILACION': case 'ANTARTIDA': case 'ACTORES': limitar(tipo, v, null); break;
      case 'OTRA': computado.set(tipo, cero()); avisos.push(`${NOMBRE_DEDUCCION.OTRA}: ${fAR(v)} informado que no es deducible en este régimen`); break;
      default: break;
    }
  }
  const sinPorcentual = [...computado.entries()].filter(([k]) => !CON_TOPE_PORCENTUAL.includes(k)).reduce((s, [, v]) => s.plus(v), cero());
  const gananciaNeta = d.bruta.minus(d.aportes).minus(sinPorcentual);
  // Topes del 5 % (RG 4003, Anexo II): cuotas médicas y gastos médicos sobre la misma GN; donaciones sobre la GN menos esas dos
  const base5 = D.max(gananciaNeta, 0).times(0.05);
  if (informado.has('CUOTAS_MEDICAS')) limitar('CUOTAS_MEDICAS', informado.get('CUOTAS_MEDICAS')!, base5);
  if (informado.has('GASTOS_MEDICOS')) limitar('GASTOS_MEDICOS', informado.get('GASTOS_MEDICOS')!.times(0.4), base5);
  if (informado.has('DONACIONES')) {
    const medicas = (computado.get('CUOTAS_MEDICAS') ?? cero()).plus(computado.get('GASTOS_MEDICOS') ?? cero());
    limitar('DONACIONES', informado.get('DONACIONES')!, D.max(gananciaNeta.minus(medicas), 0).times(0.05));
  }
  const conPorcentual = CON_TOPE_PORCENTUAL.reduce((s, k) => s.plus(computado.get(k) ?? 0), cero());
  // Deducciones personales (art. 30) prorrateadas
  // Zona patagónica: incremento del 22 % de los incisos a), b) y c) del art. 30 (E105); los topes de las deducciones no cambian
  const zona = (x: Dec) => (d.zonaPatagonica ? r2(x.times(ZONA_PATAGONICA)) : x);
  if (d.zonaPatagonica) avisos.push('Zona patagónica: ganancia no imponible, deducción especial y cargas de familia con el 22 % (art. 30)');
  let gni = zona(r2(p(t.gni)));
  let especial = zona(r2(p(t.deduccionEspecial)));
  // Jubilados, pensionados o retirados: la específica reemplaza a GNI y especial si es mayor (prevalece la mayor, E103)
  let especifica = cero();
  if (d.jubilado) {
    const e = r2(p(t.deduccionEspecifica ?? cero()));
    if (e.isZero()) avisos.push('Beneficio de jubilado sin deducción específica en la tabla');
    else if (e.gt(gni.plus(especial))) { especifica = e; gni = cero(); especial = cero(); }
  }
  const cargas = r2(d.cargas.reduce((s, c) => (c.parentesco === 'OTRO' ? s : s.plus(zona(c.importe))), cero()));
  const sujeta = r2(D.max(gananciaNeta.minus(conPorcentual).minus(gni).minus(especial).minus(especifica).minus(cargas), 0));
  // Escala del art. 94 con los límites prorrateados
  const tramos = t.tramos.map((x) => ({ desde: p(x.desde), hasta: x.hasta ? p(x.hasta) : null, fijo: p(x.fijo), porcentaje: x.porcentaje }));
  const tramo = [...tramos].reverse().find((x) => sujeta.gt(x.desde)) ?? tramos[0];
  const impuesto = sujeta.gt(0) ? r2(tramo.fijo.plus(sujeta.minus(tramo.desde).times(tramo.porcentaje).div(100))) : cero();
  const pagos = d.pagosACuenta ?? cero();
  const autorretenido = d.autorretenido ?? cero();
  const sinAutorretencion = r2(impuesto.minus(d.retenidoAnterior).minus(pagos));
  const calculado = r2(sinAutorretencion.minus(autorretenido));
  const tope35 = D.max(d.brutaRecibo, 0).times(0.35);
  const topeMes = r2(d.netoRecibo ? D.min(tope35, D.max(d.netoRecibo, 0)) : tope35);
  let importe: Dec;
  let noRetenido = cero();
  if (calculado.lt(0)) importe = D.max(D.min(sinAutorretencion, 0), d.retenidoEmpresa.neg()); // devolución, hasta lo retenido por la empresa (lo autorretenido no se devuelve)
  else if (calculado.gt(topeMes)) { importe = topeMes; noRetenido = calculado.minus(topeMes); }
  else importe = calculado;
  importe = r2(importe);
  // E128: por qué la devolución quedó limitada
  if (calculado.lt(0) && importe.gt(calculado)) {
    if (d.retenidoEmpresa.isZero() && importe.isZero()) avisos.push('Esta empresa no retuvo Ganancias en el año: no hay devolución');
    else if (importe.eq(r2(d.retenidoEmpresa.neg())) && sinAutorretencion.lt(importe)) avisos.push(`La devolución se limita a lo retenido por esta empresa en el año (${fAR(d.retenidoEmpresa)})`);
    else if (autorretenido.gt(0)) avisos.push('Lo autorretenido por el trabajador no se devuelve: la devolución se limita a lo que retuvo el empleador');
  }
  return {
    importe,
    hoja: {
      mes: d.mes, bruta: f(d.bruta), aportes: f(d.aportes), gananciaNeta: f(gananciaNeta),
      deducciones: [...informado.entries()].map(([tipo, v]) => ({ tipo, nombre: NOMBRE_DEDUCCION[tipo], informado: f(v), computado: f(computado.get(tipo) ?? cero()) })),
      personales: { gni: f(gni), especial: f(especial), cargas: f(cargas), especifica: f(especifica) },
      sujeta: f(sujeta), tramo: { desde: f(tramo.desde), fijo: f(tramo.fijo), porcentaje: tramo.porcentaje.toFixed(2) }, impuesto: f(impuesto),
      retenidoAnterior: f(d.retenidoAnterior), pagosACuenta: f(pagos), autorretenido: f(autorretenido), calculado: f(calculado), topeMes: f(topeMes), importe: f(importe), noRetenido: f(noRetenido), avisos,
    },
  };
}
