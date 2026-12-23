/** Filas de un CSV con ';' o ',' (detectado por línea), campos entre comillas ("" escapa una comilla) y BOM. Conserva las líneas vacías como []. */
export type FilaCsv = string[] & { sep?: ';' | ','; comillas?: boolean[] };

/**
 * E135: ¿el punto de este campo es decimal? Con coma como separador de campos sí, salvo que el campo venga entre comillas:
 * entonces es un importe argentino ("1.234" = 1234; "1.234,50" = 1234,50), salvo "1,234", que es ambiguo
 * (miles en inglés o tres decimales argentinos) y no se acepta ('comillas').
 */
export const puntoDecimalCsv = (fila: FilaCsv, j: number): boolean | 'comillas' => fila.sep === ',' && (fila.comillas?.[j] ? 'comillas' : true);

export function filasCsv(texto: string): FilaCsv[] {
  return texto.replace(/^\uFEFF/, '').split(/\r?\n/).map((linea): FilaCsv => {
    if (!linea.trim()) return [];
    // E136: un «;» dentro de un texto entre comillas no decide el separador
    const sep = linea.replace(/"(?:[^"]|"")*"/g, '').includes(';') ? ';' : ',';
    const campos: string[] = [];
    const citados: boolean[] = [];
    let citado = false;
    let actual = '';
    let comillas = false;
    for (let i = 0; i < linea.length; i++) {
      const c = linea[i];
      if (comillas) {
        if (c === '"' && linea[i + 1] === '"') { actual += '"'; i++; } else if (c === '"') comillas = false; else actual += c;
      } else if (c === '"') { comillas = true; citado = true; }
      else if (c === sep) { campos.push(actual); citados.push(citado); actual = ''; citado = false; } else actual += c;
    }
    campos.push(actual);
    citados.push(citado);
    // Separadores finales sobrantes ("2025-06;50;")
    while (campos.length > 2 && !campos[campos.length - 1].trim()) { campos.pop(); citados.pop(); }
    return Object.assign(campos.map((x) => x.trim()), { sep: sep as ';' | ',', comillas: citados });
  });
}

/** Número positivo en formato argentino ("1.234,50", "2.500", "2,5") o con punto decimal ("2.5"). Ambiguo o inválido: null. */
export function numeroAR(t: string, puntoDecimal: boolean | 'comillas' = false): string | null {
  let s = t.trim().replace(/\s/g, '');
  // Revisión E135: un campo entre comillas de un CSV con coma, "1,234", es ambiguo
  if (puntoDecimal === 'comillas') {
    if (/^\d{1,3},\d{3}$/.test(s)) return null;
    puntoDecimal = false;
  }
  // Con coma como separador de campos, o un número que vino de una celda de Excel, el punto solo puede ser decimal
  if (puntoDecimal) {
    if (!/^\d+(\.\d+)?$/.test(s) || Number(s) <= 0) return null;
    return s.replace(/^0+(?=\d)/, '');
  }
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
  else if (!/^\d+(\.\d+)?$/.test(s)) return null;
  if (Number(s) <= 0) return null;
  return s.replace(/^0+(?=\d)/, '');
}
