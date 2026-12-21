import { CAMPO_COMISION, CAMPO_COMISION_RUBRO } from './articulos/RubrosArticulosPage';
import { textoDetalle } from './pagos/TablaRetenciones';

describe('pulido (127)', () => {
  it('la exclusión no repite el signo de porcentaje', () => {
    expect(textoDetalle({ exclusion: '50' })).toBe('Exclusión: 50 %');
  });
  it('la ayuda de la comisión del rubro no menciona «el del rubro»; la del artículo sí', () => {
    expect(CAMPO_COMISION_RUBRO.ayuda).not.toMatch(/del rubro/);
    expect(CAMPO_COMISION_RUBRO.ayuda).toMatch(/vendedor/);
    expect(CAMPO_COMISION.ayuda).toMatch(/del rubro/);
  });
});
