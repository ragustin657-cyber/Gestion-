import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { formatoDesdeModelo, TablaImportacion, type GrupoImportado } from './ImportacionTarjetas';

const rutas = (n: NodoMenu[]): string[] => n.flatMap((x) => [...(x.ruta ? [x.ruta] : []), ...rutas(x.hijos ?? [])]);
const grupo = (o: Partial<GrupoImportado>): GrupoImportado => ({
  clave: '2026-11-06|L-500', fecha: '2026-11-06', referencia: 'L-500', liquidable: true, motivo: null, bruto: '150000.00', arancel: '2700.00', ivaArancel: '567.00', neto: '142983.00',
  filas: [{ fila: 2, lote: 'L1', cupon: '1001', bruto: '100000.00', estado: 'ENCONTRADO', cuponId: 'c1' }], ...o,
});

describe('importación de liquidaciones de tarjeta (E114)', () => {
  it('tabla: estados, motivo y solo se eligen las liquidables', () => {
    const cambios: string[][] = [];
    render(<MantineProvider><TablaImportacion elegidas={['2026-11-06|L-500']} onCambiar={(x) => cambios.push(x)} grupos={[
      grupo({}),
      grupo({ clave: '2026-11-07|L-501', fecha: '2026-11-07', referencia: 'L-501', liquidable: false, motivo: 'Hay cupones sin conciliar', filas: [{ fila: 4, lote: null, cupon: '9999', bruto: '20000.00', estado: 'NO_ENCONTRADO', cuponId: null }] }),
    ]} /></MantineProvider>);
    expect(screen.getByText('Encontrado')).toBeTruthy();
    expect(screen.getByText('No encontrado')).toBeTruthy();
    expect(screen.getByText('Hay cupones sin conciliar')).toBeTruthy();
    expect((screen.getByLabelText('Liquidación L-501 del 07/11/2026') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Liquidación L-500 del 06/11/2026'));
    expect(cambios).toEqual([[]]);
  });

  it('formato desde un modelo: sin el nombre y con vacíos para las columnas sin dato', () => {
    const f = formatoDesdeModelo({ nombre: 'Prisma', tipoArchivo: 'CSV', separador: ';', columnaLote: null, columnaCupon: '4' });
    expect(f).toEqual({ tipoArchivo: 'CSV', separador: ';', columnaLote: '', columnaCupon: '4' });
  });

  it('menú', () => {
    expect(rutas(filtrarMenu(MENU, ['tesoreria.tarjetas']))).toContain('/tesoreria/tarjetas/importar');
    expect(rutas(filtrarMenu(MENU, ['tesoreria.ver']))).not.toContain('/tesoreria/tarjetas/importar');
  });
});
