import { describe, expect, it } from 'vitest';
import { propuestoVigente } from './ComprobanteVentaPage';
import { monedaFce } from './fce';
import { restaMoneda } from '../compras/formato';

describe('pulido (136)', () => {
  it('un vendedor propuesto inactivo no se muestra: el servidor factura sin vendedor', () => {
    const vs = [{ id: 'A', nombre: 'A', activo: true }, { id: 'I', nombre: 'I', activo: false }];
    expect([propuestoVigente('A', vs), propuestoVigente('I', vs), propuestoVigente(null, vs)]).toEqual(['A', null, null]);
    // mientras la lista no cargó (o no lo incluye) se deja el propuesto
    expect([propuestoVigente('I', []), propuestoVigente('X', vs)]).toEqual(['I', 'X']);
    // revisión E136: con adicionales cargados se deja (el servidor pide elegir otro principal en vez de perder el reparto)
    expect(propuestoVigente('I', vs, 1)).toBe('I');
  });

  it('las restas de la hoja de Ganancias se muestran «-$ x», como el PDF', () => {
    expect([restaMoneda('100'), restaMoneda('0')]).toEqual(['-$ 100,00', '$ 0,00']);
  });

  it('la moneda de una FCE recibida sale de los códigos de ARCA (antes, todo lo que no era DOL era pesos)', () => {
    expect([monedaFce('PES'), monedaFce('DOL'), monedaFce('060'), monedaFce('ZZZ')]).toEqual(['ARS', 'USD', 'EUR', 'ZZZ']);
  });
});

describe('pulido (137)', () => {
  it('un negativo menor a medio centavo no muestra «-$ 0,00»', async () => {
    const { formatoMoneda } = await import('../compras/formato');
    expect([formatoMoneda('-0.001'), formatoMoneda('-0.004', 'USD'), formatoMoneda('-0.006')]).toEqual(['$ 0,00', 'US$ 0,00', '-$ 0,01']);
  });
});

describe('revisión (137)', () => {
  it('un importe inválido no se disfraza de cero', async () => {
    const { formatoMoneda } = await import('../compras/formato');
    expect([formatoMoneda('abc'), formatoMoneda(NaN)]).toEqual(['$ NaN', '$ NaN']);
  });
});

describe('pulido (138)', () => {
  it('las tablas de artículos y rubros muestran la comisión propia o «—»', async () => {
    const { columnaComision } = await import('../articulos/RubrosArticulosPage');
    expect([columnaComision('3.5'), columnaComision('0'), columnaComision(null), columnaComision(undefined)]).toEqual(['3,5 %', '0 %', '—', '—']);
  });
});
