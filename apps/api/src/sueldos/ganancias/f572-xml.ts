import { XMLParser } from 'fast-xml-parser';
import { NOMBRE_DEDUCCION, TipoDeduccion } from './calculo';

/** Contenido del F.572 web que usa el cálculo (spec E31 §4). Importes como texto con 2 decimales. */
export interface DatosF572 {
  cargas: { parentesco: string; documento: string; nombre: string; mesDesde: number; mesHasta: number; porcentaje: number }[];
  otrosEmpleadores: { cuit: string; nombre: string; meses: { mes: number; bruta: string; aportes: string; retenido: string }[] }[];
  deducciones: { tipo: TipoDeduccion; codigo: string; prestador: string; meses: { mes: number; importe: string }[] }[];
  /** Sección 4 del F.572 (E32 §4); los F.572 guardados antes de la E32 no la tienen. */
  pagosACuenta?: { tipo: TipoPagoACuenta; codigo: string; meses: { mes: number; importe: string }[] }[];
  /** Sección 5 (E103): jubilado, pensionado o retirado con deducción específica. Carga manual. */
  /** Sección 5 y marcas del empleador: jubilado (E103), zona patagónica y medida cautelar (E105). */
  beneficios?: { jubilado: boolean; zonaPatagonica?: boolean; cautelar?: boolean };
  /** Sección 6 (E104): retroactivos de otros empleadores y reintegro de aportes a SGR. Carga manual. */
  ajustes?: AjustesF572;
  /** Impuesto autorretenido por el trabajador con VEP (RG ARCA 5683/25, E106): mes del pago e importe; se carga a mano. */
  autorretenciones?: { mes: number; importe: string }[];
  /** E159: marca interna (no se expone en la vista): la última presentación importada no tenía número. */
  presentacionSinNumero?: boolean;
}
export interface AjustesF572 {
  retroactivos: { cuit: string; nombre: string; mes: number; gravado: string; exento: string; aportes: string }[];
  sgr: { mes: number; importe: string }[];
}

/** Pagos a cuenta del registro 07 del F.1359 (E32 §4). */
export type TipoPagoACuenta = 'ADUANERAS' | 'CHEQUE_BANCARIO' | 'CHEQUE_MOVIMIENTOS' | 'EFECTIVO_AGENCIAS' | 'EFECTIVO_TRANSPORTE' | 'DOLAR_ATESORAMIENTO' | 'DOLAR_BIENES_EXTERIOR' | 'DOLAR_SERVICIOS_NO_RESIDENTES' | 'DOLAR_AGENCIAS' | 'DOLAR_TRANSPORTE' | 'OTRO';
export const TIPOS_PAGO_A_CUENTA: TipoPagoACuenta[] = ['ADUANERAS', 'CHEQUE_BANCARIO', 'CHEQUE_MOVIMIENTOS', 'EFECTIVO_AGENCIAS', 'EFECTIVO_TRANSPORTE', 'DOLAR_ATESORAMIENTO', 'DOLAR_BIENES_EXTERIOR', 'DOLAR_SERVICIOS_NO_RESIDENTES', 'DOLAR_AGENCIAS', 'DOLAR_TRANSPORTE', 'OTRO'];
/** Códigos de pagos a cuenta del SiRADIG (PROVISIONAL, E32 §14). */
export const CODIGOS_PAGO_A_CUENTA: Record<string, TipoPagoACuenta> = {
  1: 'ADUANERAS', 2: 'CHEQUE_BANCARIO', 3: 'CHEQUE_MOVIMIENTOS', 4: 'EFECTIVO_AGENCIAS', 5: 'EFECTIVO_TRANSPORTE',
  6: 'DOLAR_ATESORAMIENTO', 7: 'DOLAR_BIENES_EXTERIOR', 8: 'DOLAR_SERVICIOS_NO_RESIDENTES', 9: 'DOLAR_AGENCIAS', 10: 'DOLAR_TRANSPORTE',
};

/**
 * Mapeo declarativo del XML del SiRADIG (Sección A). PROVISIONAL (spec E31 §11): armado con la estructura conocida del formulario;
 * se verifica con un XML real descargado del SiRADIG y se corrige acá, sin tocar la lógica.
 */
export const XML_F572 = {
  raiz: 'presentacion', periodo: 'periodo', nroPresentacion: 'nroPresentacion', fecha: 'fechaPresentacion',
  empleado: 'empleado', agente: 'agenteRetencion', cuit: 'cuit',
  cargas: ['cargasFamilia', 'cargaFamilia'], carga: { nroDoc: 'nroDoc', apellido: 'apellido', nombre: 'nombre', mesDesde: 'mesDesde', mesHasta: 'mesHasta', parentesco: 'parentesco', porcentaje: 'porcentajeDeduccion' },
  otros: ['ganLiqOtrosEmpEnt', 'empEnt'], otro: { cuit: 'cuit', nombre: 'denominacion', meses: ['ingresosAportes', 'ingAp'], mes: '@_mes', bruta: 'ganBrut', obraSocial: 'obraSoc', seguridadSocial: 'segSoc', sindicato: 'sind', retenido: 'retGan' },
  pagos: ['retPerPagos', 'retPerPago'],
  deducciones: ['deducciones', 'deduccion'], deduccion: { tipo: '@_tipo', prestador: 'denominacion', periodos: ['periodos', 'periodo'], desde: '@_mesDesde', hasta: '@_mesHasta', monto: '@_montoMensual' },
} as const;

/** Códigos de parentesco del SiRADIG (PROVISIONAL, §11). */
export const PARENTESCOS: Record<string, string> = { 1: 'CONYUGE', 51: 'CONYUGE', 3: 'HIJO', 31: 'HIJO_INCAPACITADO' };
/** Códigos de tipo de deducción del SiRADIG (PROVISIONAL, §11). */
export const TIPOS_DEDUCCION: Record<string, TipoDeduccion> = {
  1: 'CUOTAS_MEDICAS', 2: 'SEGURO_MUERTE', 3: 'DONACIONES', 4: 'INTERESES_HIPOTECARIOS', 5: 'SEPELIO', 7: 'GASTOS_MEDICOS', 8: 'SERVICIO_DOMESTICO',
  9: 'SGR', 10: 'VEHICULOS_CORREDORES', 11: 'INTERESES_CORREDORES', 21: 'CAJAS_JUBILACION', 22: 'ALQUILER', 23: 'SEGURO_MIXTO', 24: 'SEGURO_RETIRO', 32: 'EDUCACION', 33: 'INDUMENTARIA',
};

export class ErrorF572 extends Error {}

type Nodo = Record<string, unknown>;
const lista = (n: unknown, ruta: readonly string[]): Nodo[] => {
  let actual: unknown = n;
  for (const k of ruta.slice(0, -1)) actual = (actual as Nodo | undefined)?.[k];
  const v = (actual as Nodo | undefined)?.[ruta[ruta.length - 1]];
  return v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? (v as Nodo[]) : [v as Nodo];
};
const texto = (n: Nodo | undefined, k: string) => (n?.[k] === undefined || n?.[k] === null ? '' : String(n[k]).trim());
// E157: entero estricto («12abc» o «3.5» no son números válidos)
const entero = (n: Nodo | undefined, k: string) => { const t = texto(n, k); return /^-?\d+(\.0+)?$/.test(t) ? Number(t) : Number.NaN; }; // «50.00» o «3.0» son enteros
const importe = (v: string | number) => {
  const x = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(x) || x < 0) throw new ErrorF572('Importe inválido');
  return x.toFixed(2);
};
const mesValido = (m: number) => Number.isInteger(m) && m >= 1 && m <= 12;

/** Lee un XML del F.572 web (Sección A). Lanza ErrorF572 si el archivo no se puede interpretar. */
export function leerF572(xml: string): { cuil: string; cuitAgente: string; anio: number; nroPresentacion: number; fecha: string | null; datos: DatosF572; avisos: string[] } {
  let doc: Nodo;
  try {
    doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false, parseAttributeValue: false }).parse(xml, true) as Nodo;
  } catch {
    throw new ErrorF572('XML inválido');
  }
  const m = XML_F572;
  const p = doc[m.raiz] as Nodo | undefined;
  if (!p || typeof p !== 'object') throw new ErrorF572('XML inválido');
  const anio = entero(p, m.periodo);
  const cuil = texto(p[m.empleado] as Nodo, m.cuit).replace(/\D/g, '');
  const cuitAgente = texto(p[m.agente] as Nodo, m.cuit).replace(/\D/g, '');
  if (!Number.isInteger(anio) || cuil.length !== 11) throw new ErrorF572('XML inválido');
  const avisos: string[] = [];
  // E154: lo que no se puede usar se avisa en vez de perderse en silencio
  const cargas = lista(p, m.cargas).map((c) => {
    const nombre = `${texto(c, m.carga.apellido)} ${texto(c, m.carga.nombre)}`.trim();
    const quien = nombre || 'sin nombre';
    const codigo = texto(c, m.carga.parentesco);
    const parentesco = PARENTESCOS[codigo] ?? 'OTRO';
    if (parentesco === 'OTRO') avisos.push(`Carga de familia ${quien} con parentesco ${codigo || 'vacío'} sin equivalente: se guarda y no se deduce`);
    const vd = texto(c, m.carga.mesDesde), vh = texto(c, m.carga.mesHasta);
    let mesDesde = vd ? entero(c, m.carga.mesDesde) : 1, mesHasta = vh ? entero(c, m.carga.mesHasta) : 12;
    // Solo se corrige el mes inválido; un rango invertido queda como vino (no deduce)
    if (!mesValido(mesDesde)) { avisos.push(`Carga de familia ${quien} con mes desde inválido: se toma enero`); mesDesde = 1; }
    if (!mesValido(mesHasta)) { avisos.push(`Carga de familia ${quien} con mes hasta inválido: se toma diciembre`); mesHasta = 12; }
    if (mesDesde > mesHasta) avisos.push(`Carga de familia ${quien} con mes desde posterior al mes hasta: no se deduce`);
    return { parentesco, documento: texto(c, m.carga.nroDoc), nombre, mesDesde, mesHasta, porcentaje: entero(c, m.carga.porcentaje) === 50 ? 50 : 100 };
  });
  const otrosEmpleadores = lista(p, m.otros).map((o) => {
    const cuit = texto(o, m.otro.cuit).replace(/\D/g, '');
    const todos = lista(o, m.otro.meses).map((x) => ({
      mes: entero(x, m.otro.mes), bruta: importe(texto(x, m.otro.bruta) || 0),
      aportes: importe(['obraSocial', 'seguridadSocial', 'sindicato'].reduce((s, k) => s + Number(texto(x, m.otro[k as 'obraSocial']) || 0), 0)),
      retenido: importe(texto(x, m.otro.retenido) || 0),
    }));
    const meses = todos.filter((x) => mesValido(x.mes));
    if (meses.length < todos.length) avisos.push(`Otro empleador ${cuit || 'sin CUIT'}: un período sin mes válido se descarta`);
    return { cuit, nombre: texto(o, m.otro.nombre), meses };
  });
  const meses = (n: Nodo, quien: string) => {
    const out: { mes: number; importe: string }[] = [];
    let descartado = false, recortado = false;
    for (const per of lista(n, m.deduccion.periodos)) {
      const desde = entero(per, m.deduccion.desde);
      // E156: sin «hasta» es un solo mes; un «hasta» 0 o no numérico es inválido
      const hasta = texto(per, m.deduccion.hasta) ? entero(per, m.deduccion.hasta) : desde;
      const monto = importe(texto(per, m.deduccion.monto) || 0);
      if (!Number.isInteger(desde) || !Number.isInteger(hasta) || desde > hasta) { descartado = true; continue; }
      const antes = out.length;
      let fuera = false;
      for (let mes = desde; mes <= hasta; mes++) if (mesValido(mes)) out.push({ mes, importe: monto }); else fuera = true;
      if (fuera) { if (out.length > antes) recortado = true; else descartado = true; }
    }
    if (descartado) avisos.push(`${quien}: un período sin mes válido se descarta`);
    if (recortado) avisos.push(`${quien}: se descartan los meses fuera de 1 a 12`);
    return out;
  };
  const deducciones = lista(p, m.deducciones).map((d) => {
    const codigo = texto(d, m.deduccion.tipo);
    const prestador = texto(d, m.deduccion.prestador);
    const tipo = TIPOS_DEDUCCION[codigo] ?? 'OTRA';
    if (tipo === 'OTRA') avisos.push(`Deducción con código ${codigo} (${prestador || 'sin prestador'}) sin equivalente: se guarda y no se deduce`);
    return { tipo, codigo, prestador, meses: meses(d, `Deducción con código ${codigo} (${prestador || 'sin prestador'})`) };
  });
  const pagosACuenta = lista(p, m.pagos).map((x) => {
    const codigo = texto(x, m.deduccion.tipo);
    const tipo = CODIGOS_PAGO_A_CUENTA[codigo] ?? 'OTRO';
    if (tipo === 'OTRO') avisos.push(`Pago a cuenta con código ${codigo} sin equivalente: se guarda y no se computa`);
    return { tipo, codigo, meses: meses(x, `Pago a cuenta con código ${codigo}`) };
  });
  const fecha = texto(p, m.fecha);
  const nroLeido = entero(p, m.nroPresentacion) || 0;
  if (nroLeido < 0) avisos.push(`Número de presentación ${nroLeido} inválido: se toma como sin número`);
  return { cuil, cuitAgente, anio, nroPresentacion: Math.max(0, nroLeido), fecha: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null, datos: { cargas, otrosEmpleadores, deducciones, pagosACuenta }, avisos };
}

export const TIPOS_DEDUCCION_VALIDOS = Object.keys(NOMBRE_DEDUCCION) as TipoDeduccion[];
