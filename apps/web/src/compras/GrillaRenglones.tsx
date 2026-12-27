import { BotonLotes, type LotesDeRenglon } from '../stock/lotes';
import type { PrecioOrigen } from './formato';
import { SelectorArticulo, useArticulosPorId } from '../articulos/SelectorArticulo';
import { ActionIcon, Button, Group, ScrollArea, Select, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { ALICUOTAS_IVA, calcularTotales, EntradaTotales, importeRenglon } from '@gestion/shared';
import { Fragment, useRef } from 'react';
import { Opcion } from '../abm/tipos';
import { BienRenglon, CamposBien, Rubro } from '../bienes-uso/comun';
import { decimalEscrito, formatoMoneda, milesAlSalir } from './formato';

export interface RenglonEditable {
  articuloId?: string | null;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  bonificacionPct: string;
  alicuotaIva: string;
  centroCostoId?: string | null;
  cuentaContableId?: string | null;
  soloLectura?: ('cantidad' | 'precioUnitario' | 'articuloId')[];
  origen?: unknown;
  etiqueta?: string;
  /** Precio de la OC o recepción de origen, para reconvertirlo si cambia la moneda de la factura (E142). */
  precioOrigen?: PrecioOrigen;
  /** Datos del bien de uso cuando la cuenta es la de un rubro. */
  bien?: BienRenglon;
  /** E61: lotes o números de serie de la compra directa. */
  lotesRenglon?: LotesDeRenglon;
  /** E64: si la recepción de origen movió stock (si no, la factura da el alta y lleva lotes). */
  movioStock?: boolean;
}

/** E64: el renglón lleva lotes si es directo, o si viene de una recepción que no movió stock. */
export const muestraLotes = (r: Pick<RenglonEditable, 'articuloId' | 'origen' | 'movioStock'>) =>
  !!r.articuloId && (!r.origen || ((r.origen as { origen?: string }).origen === 'RECEPCION' && r.movioStock === false));

export const renglonVacio = (): RenglonEditable => ({ descripcion: '', cantidad: '1', precioUnitario: '0', bonificacionPct: '0', alicuotaIva: '21' });

/** Importe del renglón o null si los valores no son válidos. */
export function importeSeguro(r: RenglonEditable): string | null {
  try {
    return importeRenglon(r);
  } catch {
    return null;
  }
}

/** Totales calculados con los renglones válidos. */
export type ExtrasTotales = Omit<EntradaTotales, 'renglones' | 'discriminaIva'>;

export function totalesGrilla(renglones: RenglonEditable[], discriminaIva: boolean, extras: ExtrasTotales = {}) {
  const validos = renglones.map((r) => ({ importe: importeSeguro(r), alicuotaIva: r.alicuotaIva })).filter((r): r is { importe: string; alicuotaIva: string } => r.importe !== null);
  return calcularTotales({ discriminaIva, renglones: validos, ...extras });
}

const ALICUOTAS: Opcion[] = ALICUOTAS_IVA.map((a) => ({ value: String(a), label: `${String(a).replace('.', ',')} %` }));
// E150: con coma, los puntos son de miles («1.050,5»); antes solo se cambiaba la coma («1.050.5», inválido)
const limpiar = decimalEscrito;

export interface PropsGrilla {
  renglones: RenglonEditable[];
  onChange: (r: RenglonEditable[]) => void;
  discriminaIva: boolean;
  centrosCosto: { id: string; codigo: string; nombre: string }[];
  cuentas?: Opcion[];
  mostrarCuenta?: boolean;
  moneda?: string;
  permitirAgregar?: boolean;
  extrasTotales?: ExtrasTotales;
  /** Rubros de bienes de uso: un renglón a su cuenta pide los datos del bien. */
  rubros?: Rubro[];
  /** E61: botón Lotes en los renglones directos de artículos con lote o serie. */
  lotes?: { fecha: string; modo?: 'entrada' | 'salida'; depositoId?: string | null };
}

export function GrillaRenglones({
  renglones, onChange, discriminaIva, centrosCosto, cuentas = [], mostrarCuenta, moneda = 'ARS', permitirAgregar = true, extrasTotales, rubros = [], lotes,
}: PropsGrilla) {
  const rubroDe = (r: RenglonEditable) => (mostrarCuenta && r.cuentaContableId ? rubros.find((x) => x.cuentaOrigenId === r.cuentaContableId) : undefined);
  // Revisión E150: la regla de miles al salir solo para precios escritos a mano (no los convertidos o guardados)
  const precioEditado = useRef(new Set<number>());
  const cambiar = (i: number, cambios: Partial<RenglonEditable>) => onChange(renglones.map((r, j) => (j === i ? { ...r, ...cambios } : r)));
  // E66: datos de los artículos de los renglones, pedidos por id
  const articulos = useArticulosPorId(renglones.map((r) => r.articuloId));
  const opcionesCentro = centrosCosto.map((c) => ({ value: c.id, label: `${c.codigo} - ${c.nombre}` }));
  const tot = totalesGrilla(renglones, discriminaIva, extrasTotales);
  const bloqueado = (r: RenglonEditable, campo: 'cantidad' | 'precioUnitario' | 'articuloId') => !!r.soloLectura?.includes(campo);

  return (
    <Stack gap="xs">
      <ScrollArea>
        <Table withTableBorder verticalSpacing={4} miw={mostrarCuenta ? 1100 : 950}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={200}>Artículo</Table.Th>
              <Table.Th>Descripción</Table.Th>
              <Table.Th w={90}>Cantidad</Table.Th>
              <Table.Th w={110}>Precio unit.</Table.Th>
              <Table.Th w={70}>Bonif. %</Table.Th>
              <Table.Th w={95}>IVA</Table.Th>
              {mostrarCuenta && <Table.Th w={200}>Cuenta contable</Table.Th>}
              <Table.Th w={150}>Centro de costo</Table.Th>
              <Table.Th w={120} ta="right">Importe</Table.Th>
              <Table.Th w={36} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {renglones.map((r, i) => {
              const imp = importeSeguro(r);
              const rubro = rubroDe(r);
              return (
                <Fragment key={i}>
                <Table.Tr>
                  <Table.Td>
                    {r.etiqueta && <Text size="xs" c="dimmed">{r.etiqueta}</Text>}
                    <SelectorArticulo
                      size="xs" aria-label="Artículo" clearable value={r.articuloId ?? null} disabled={bloqueado(r, 'articuloId')}
                      onChange={(a) => cambiar(i, a ? { articuloId: a.id, descripcion: a.descripcion, alicuotaIva: String(Number(a.alicuotaIva)) } : { articuloId: null })}
                    />
                  </Table.Td>
                  <Table.Td><TextInput size="xs" aria-label="Descripción" value={r.descripcion} onChange={(e) => cambiar(i, { descripcion: e.currentTarget.value })} /></Table.Td>
                  <Table.Td>
                    <TextInput size="xs" aria-label="Cantidad" inputMode="decimal" value={r.cantidad} disabled={bloqueado(r, 'cantidad')} onChange={(e) => cambiar(i, { cantidad: limpiar(e.currentTarget.value) })} />
                    {lotes && muestraLotes(r) && (
                      <BotonLotes control={articulos[r.articuloId!]?.controlLote} modo={lotes.modo ?? 'entrada'} depositoId={lotes.depositoId} codigo={articulos[r.articuloId!]?.codigo ?? r.descripcion} articuloId={r.articuloId!} fecha={lotes.fecha} cantidad={Number(r.cantidad) || 0} valor={r.lotesRenglon ?? {}} onChange={(v) => cambiar(i, { lotesRenglon: v })} />
                    )}
                  </Table.Td>
                  <Table.Td><TextInput size="xs" aria-label="Precio unitario" inputMode="decimal" value={r.precioUnitario} disabled={bloqueado(r, 'precioUnitario')} onFocus={() => precioEditado.current.delete(i)}
                    onChange={(e) => { precioEditado.current.add(i); cambiar(i, { precioUnitario: limpiar(e.currentTarget.value) }); }}
                    onBlur={() => { if (!precioEditado.current.delete(i)) return; const v = milesAlSalir(r.precioUnitario); if (v !== r.precioUnitario) cambiar(i, { precioUnitario: v }); }} /></Table.Td>
                  <Table.Td><TextInput size="xs" aria-label="Bonificación" inputMode="decimal" value={r.bonificacionPct} onChange={(e) => cambiar(i, { bonificacionPct: limpiar(e.currentTarget.value) })} /></Table.Td>
                  <Table.Td><Select size="xs" aria-label="Alícuota IVA" data={ALICUOTAS} value={String(Number(r.alicuotaIva))} onChange={(v) => v && cambiar(i, { alicuotaIva: v })} allowDeselect={false} /></Table.Td>
                  {mostrarCuenta && (
                    <Table.Td><Select size="xs" aria-label="Cuenta contable" searchable clearable data={cuentas} value={r.cuentaContableId ?? null} placeholder="Por defecto" onChange={(v) => cambiar(i, { cuentaContableId: v })} /></Table.Td>
                  )}
                  <Table.Td><Select size="xs" aria-label="Centro de costo" clearable data={opcionesCentro} value={r.centroCostoId ?? null} onChange={(v) => cambiar(i, { centroCostoId: v })} /></Table.Td>
                  <Table.Td ta="right"><Text size="sm">{imp === null ? '—' : formatoMoneda(imp, moneda)}</Text></Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" aria-label="Quitar renglón" onClick={() => onChange(renglones.filter((_, j) => j !== i))}><IconTrash size={16} /></ActionIcon>
                  </Table.Td>
                </Table.Tr>
                {rubro && (
                  <Table.Tr>
                    <Table.Td colSpan={mostrarCuenta ? 10 : 9}>
                      <CamposBien rubro={rubro} valor={r.bien ?? { descripcion: r.descripcion, vidaUtilMeses: '', valorResidual: '' }} onChange={(bien) => cambiar(i, { bien })} />
                    </Table.Td>
                  </Table.Tr>
                )}
                </Fragment>
              );
            })}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      <Group justify="space-between" align="flex-start" wrap="wrap">
        {permitirAgregar ? (
          <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} onClick={() => onChange([...renglones, renglonVacio()])}>Agregar renglón</Button>
        ) : <span />}
        <Stack gap={2} align="flex-end">
          <Text size="sm">Neto: {formatoMoneda(tot.netoGravado, moneda)}</Text>
          {tot.ivaPorAlicuota.map((x) => (
            <Text size="sm" key={x.alicuota}>IVA {x.alicuota.replace('.', ',')} %: {formatoMoneda(x.importe, moneda)}</Text>
          ))}
          {Number(tot.percepciones) !== 0 && <Text size="sm">Percepciones: {formatoMoneda(tot.percepciones, moneda)}</Text>}
          <Text fw={700} data-testid="total-comprobante">Total: {formatoMoneda(tot.total, moneda)}</Text>
        </Stack>
      </Group>
    </Stack>
  );
}
