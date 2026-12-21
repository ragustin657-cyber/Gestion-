import { camposAlta, valoresAlta } from './paginas/PlanCuentasPage';

describe('pulido (123)', () => {
  it('el alta de una cuenta raíz pide el tipo; la de una subcuenta lo hereda', () => {
    const raiz = camposAlta(null);
    expect(raiz.map((c) => c.nombre)).toEqual(['codigo', 'nombre', 'tipo', 'imputable']);
    expect(raiz.find((c) => c.nombre === 'tipo')?.opciones?.map((o) => o.value)).toEqual(['ACTIVO', 'PASIVO', 'PATRIMONIO_NETO', 'RESULTADO_POSITIVO', 'RESULTADO_NEGATIVO']);
    expect(camposAlta({ id: 'p', codigo: '1', nombre: 'Activo', imputable: false, tipo: 'ACTIVO', activa: true, monetaria: true, cuentaAjusteId: null, hijos: [] }).map((c) => c.nombre)).toEqual(['codigo', 'nombre', 'imputable']);
    expect(valoresAlta(null)).toEqual({ codigo: '', nombre: '', tipo: '', imputable: false });
  });
});

describe('pulido (123): detalle de retenciones', () => {
  it('la exclusión se muestra como porcentaje y la fecha en formato local', async () => {
    const { textoDetalle } = await import('./pagos/TablaRetenciones');
    expect(textoDetalle({ pagado: '1000', fecha: '2026-11-05', exclusion: '50' })).toBe('Pagado de la factura: $ 1.000,00 · Fecha de la factura: 05/11/2026 · Exclusión (%): 50 %');
  });
});
