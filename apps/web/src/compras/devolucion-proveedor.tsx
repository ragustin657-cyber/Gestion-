import { SelectorTercero } from '../terceros/SelectorTercero';
import { BotonLotes, lotesParaApi, type LotesDeRenglon } from '../stock/lotes';
import { SelectorArticulo, useArticulosPorId } from '../articulos/SelectorArticulo';
import { Alert, Button, Group, Modal, NumberInput, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, descargar, ErrorApi } from '../api/cliente';
import { useOperacion } from '../tesoreria/comun';
import { usePuntosVenta } from '../ventas/comun';
import { AccionesCot, cuerpoTraslado, etiquetaCot, SeccionTraslado, useTransportistas, type EstadoCot, type RemitoCot, type Traslado } from '../ventas/cot';
import { useMaestrosCompras } from './datos';
import { formatoMoneda, hoy, numeroAR } from './formato';
import type { RenglonEditable } from './GrillaRenglones';

/** E60: devolución física al proveedor (remito R) y su consulta. */

export type SituacionDevolucion = 'PENDIENTE' | 'ACREDITADA' | 'CERRADA' | 'ANULADA';
const SITUACIONES: Record<SituacionDevolucion, string> = { PENDIENTE: 'Pendiente de NC', ACREDITADA: 'Acreditada', CERRADA: 'Cerrada', ANULADA: 'Anulada' };
export const etiquetaSituacion = (s: SituacionDevolucion) => SITUACIONES[s] ?? s;

export interface PendienteDevolucion { remitoRenglonId: string; remitoId: string; numero: string; fecha: string; articuloId: string | null; descripcion: string; cantidad: string; pendiente: string; costoUnitario: string }

/** Precio propuesto: el costo de salida (en pesos); en dólares, convertido con la cotización cargada (sin cotización, 0 para completar). */
function precioPropuesto(costo: string, moneda: string, cotizacion: string) {
  if (moneda === 'ARS') return String(Number(costo));
  const cot = numeroAR(cotizacion);
  return cot > 0 ? String(Number((Number(costo) / cot).toFixed(4))) : '0';
}

/** Renglón de la nota de crédito que acredita una devolución: lo pendiente al costo de salida (editable). */
export const renglonDeDevolucionProveedor = (p: PendienteDevolucion, cantidad: string, alicuotaIva: string, moneda = 'ARS', cotizacion = ''): RenglonEditable => {
  const precio = precioPropuesto(p.costoUnitario, moneda, cotizacion);
  return {
    articuloId: p.articuloId, descripcion: p.descripcion, cantidad, precioUnitario: precio, bonificacionPct: '0', alicuotaIva,
    soloLectura: ['articuloId'], origen: { origen: 'DEVOLUCION', remitoRenglonId: p.remitoRenglonId }, etiqueta: `Devolución ${p.numero}`,
    // E158: el costo (en pesos) sigue a la moneda y la cotización de la nota, como los precios de una OC (E142)
    precioOrigen: { precio: String(Number(p.costoUnitario)), monedaCodigo: 'ARS', cotizacion: '1', convertido: precio, etiqueta: `Devolución ${p.numero}`, sinCotizacionCero: true },
  };
};

export interface DevolucionProveedor extends RemitoCot {
  numeroTexto: string; fecha: string; proveedor: string; situacion: SituacionDevolucion; cot: string | null; cotEstado: EstadoCot;
  renglones: { id: string; descripcion: string; cantidad: string; cantidadAcreditada?: string; importe?: string | null }[];
}

export function TablaDevolucionesProveedor({ filas, onCerrar, onAnular, onCambio }: { filas: DevolucionProveedor[]; onCerrar: (d: DevolucionProveedor) => void; onAnular: (d: DevolucionProveedor) => void; onCambio: () => void }) {
  if (!filas.length) return <Text size="sm" c="dimmed">No hay devoluciones al proveedor.</Text>;
  return (
    <Table withTableBorder striped>
      <Table.Thead><Table.Tr><Table.Th>Número</Table.Th><Table.Th>Fecha</Table.Th><Table.Th>Proveedor</Table.Th><Table.Th>Situación</Table.Th><Table.Th>COT</Table.Th><Table.Th /></Table.Tr></Table.Thead>
      <Table.Tbody>
        {filas.map((d) => (
          <Table.Tr key={d.id}>
            <Table.Td>{d.numeroTexto}</Table.Td>
            <Table.Td>{d.fecha.slice(0, 10).split('-').reverse().join('/')}</Table.Td>
            <Table.Td>{d.proveedor}</Table.Td>
            <Table.Td>{etiquetaSituacion(d.situacion)}</Table.Td>
            <Table.Td>{etiquetaCot(d)}</Table.Td>
            <Table.Td>
              <Group gap={4}>
                <Button size="compact-xs" variant="subtle" onClick={() => void descargar(`/compras/devoluciones/${d.id}/pdf`, {}, 'devolucion-proveedor.pdf')}>PDF</Button>
                {d.situacion === 'PENDIENTE' && <Button size="compact-xs" variant="light" onClick={() => onCerrar(d)}>Cerrar pendiente</Button>}
                {d.situacion === 'PENDIENTE' && <Button size="compact-xs" variant="subtle" color="red" onClick={() => onAnular(d)}>Anular</Button>}
                {d.estado === 'CONFIRMADO' && <AccionesCot remito={d} onCambio={onCambio} base="/compras/devoluciones" />}
              </Group>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

const invalidarDevoluciones = (qc: ReturnType<typeof useQueryClient>) =>
  void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/compras') || String(q.queryKey[0]).startsWith('/stock') });

export function DevolucionesProveedorPage() {
  const qc = useQueryClient();
  const [terceroId, setTerceroId] = useState<string | null>(null);
  const [accion, setAccion] = useState<{ tipo: 'cerrar' | 'anular'; d: DevolucionProveedor } | null>(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const q = useQuery({ queryKey: ['/compras/devoluciones', terceroId], queryFn: () => api<DevolucionProveedor[]>('/compras/devoluciones', { query: { terceroId } }) });
  const hacer = async () => {
    if (!accion) return;
    setError('');
    try {
      await api(`/compras/devoluciones/${accion.d.id}/${accion.tipo}`, { metodo: 'POST', body: { motivo } });
      notifications.show({ color: 'green', message: accion.tipo === 'cerrar' ? `Pendiente de ${accion.d.numeroTexto} cerrado` : `Devolución ${accion.d.numeroTexto} anulada` });
      setAccion(null); setMotivo(''); invalidarDevoluciones(qc);
    } catch (e) { setError(e instanceof ErrorApi ? e.mensaje : 'Error inesperado'); }
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Devoluciones al proveedor</Title>
      <SelectorTercero tipo="proveedor" soloActivos label="Proveedor" w={300} mb="md" clearable value={terceroId} onChange={(t) => setTerceroId(t?.id ?? null)} />
      <TablaDevolucionesProveedor filas={q.data ?? []} onCambio={() => invalidarDevoluciones(qc)} onCerrar={(d) => { setError(''); setAccion({ tipo: 'cerrar', d }); }} onAnular={(d) => { setError(''); setAccion({ tipo: 'anular', d }); }} />
      <Modal opened={!!accion} onClose={() => setAccion(null)} title={accion?.tipo === 'cerrar' ? `Cerrar el pendiente de ${accion.d.numeroTexto}` : `Anular ${accion?.d.numeroTexto ?? ''}`}>
        <Stack>
          {accion?.tipo === 'cerrar' && <Text size="sm">Lo que el proveedor no va a acreditar (repone o rechaza la mercadería) pasa al costo de lo vendido.</Text>}
          <TextInput label="Motivo" value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} />
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end"><Button disabled={!motivo.trim()} onClick={() => void hacer()}>{accion?.tipo === 'cerrar' ? 'Cerrar pendiente' : 'Anular'}</Button></Group>
        </Stack>
      </Modal>
    </Paper>
  );
}

interface RenglonAlta { articuloId: string | null; cantidad: string | number; lotesRenglon?: LotesDeRenglon }

export function DevolucionProveedorPage() {
  const qc = useQueryClient();
  const op = useOperacion();
  const m = useMaestrosCompras();
  const puntos = usePuntosVenta();
  const transportistas = useTransportistas();
  const [terceroId, setTerceroId] = useState<string | null>(null);
  const [puntoVentaId, setPuntoVentaId] = useState<string | null>(null);
  const [depositoId, setDepositoId] = useState<string | null>(null);
  const [fecha, setFecha] = useState(hoy());
  const [observaciones, setObservaciones] = useState('');
  const [renglones, setRenglones] = useState<RenglonAlta[]>([{ articuloId: null, cantidad: '' }]);
  const [traslado, setTraslado] = useState<Traslado>({});
  const [hecho, setHecho] = useState<{ id: string; numeroTexto: string; advertencias?: string[] } | null>(null);
  useEffect(() => { if (!puntoVentaId && puntos.length) setPuntoVentaId(puntos[0].id); }, [puntos, puntoVentaId]);
  const validos = renglones.filter((r) => r.articuloId && Number(r.cantidad) > 0);
  const confirmar = async () => {
    const r = await op.ejecutar(() => api<{ id: string; numeroTexto: string; advertencias?: string[] }>('/compras/devoluciones', {
      metodo: 'POST', body: { terceroId, puntoVentaId, depositoId, fecha, observaciones: observaciones || null, traslado: cuerpoTraslado(traslado), renglones: validos.map((x) => ({ articuloId: x.articuloId, cantidad: Number(x.cantidad), ...(x.lotesRenglon ? lotesParaApi(x.lotesRenglon, 'salida') : {}) })) },
    }), (x) => `Devolución al proveedor ${x.numeroTexto} registrada`);
    if (r) { setHecho(r); setRenglones([{ articuloId: null, cantidad: '' }]); setTraslado({}); invalidarDevoluciones(qc); }
  };
  const articulos = useArticulosPorId(renglones.map((r) => r.articuloId));
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Devolución al proveedor</Title>
      <Group align="flex-end" mb="md">
        <SelectorTercero tipo="proveedor" soloActivos label="Proveedor" w={300} value={terceroId} onChange={(t) => { setTerceroId(t?.id ?? null); setHecho(null); }} />
        <Select label="Punto de venta" w={170} allowDeselect={false} data={puntos.map((p) => ({ value: p.id, label: String(p.numero).padStart(4, '0') }))} value={puntoVentaId} onChange={setPuntoVentaId} />
        <Select label="Depósito" w={220} data={m.depositos} value={depositoId} onChange={setDepositoId} />
        <TextInput label="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} />
        <TextInput label="Observaciones" w={300} value={observaciones} onChange={(e) => setObservaciones(e.currentTarget.value)} />
      </Group>
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Artículo</Table.Th><Table.Th w={160}>Cantidad</Table.Th><Table.Th w={50} /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {renglones.map((r, i) => (
            <Table.Tr key={i}>
              <Table.Td><SelectorArticulo aria-label={`Artículo ${i + 1}`} value={r.articuloId} onChange={(a) => setRenglones(renglones.map((x, j) => (j === i ? { ...x, articuloId: a?.id ?? null } : x)))} /></Table.Td>
              <Table.Td>
                <NumberInput aria-label={`Cantidad ${i + 1}`} min={0} decimalSeparator="," value={r.cantidad} onChange={(v) => setRenglones(renglones.map((x, j) => (j === i ? { ...x, cantidad: v } : x)))} />
                {r.articuloId && (() => {
                  const a = articulos[r.articuloId];
                  return <BotonLotes control={a?.controlLote} modo="salida" codigo={a?.codigo ?? ''} articuloId={r.articuloId} depositoId={depositoId} fecha={fecha} cantidad={Number(r.cantidad) || 0} valor={r.lotesRenglon ?? {}} onChange={(v) => setRenglones(renglones.map((x, j) => (j === i ? { ...x, lotesRenglon: v } : x)))} />;
                })()}
              </Table.Td>
              <Table.Td><Button size="compact-xs" variant="subtle" color="red" aria-label="Quitar renglón" onClick={() => setRenglones(renglones.filter((_, j) => j !== i))}><IconTrash size={14} /></Button></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Button mt="xs" size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setRenglones([...renglones, { articuloId: null, cantidad: '' }])}>Agregar renglón</Button>
      <Paper withBorder p="sm" mt="md"><SeccionTraslado valor={traslado} onChange={setTraslado} transportistas={transportistas} /></Paper>
      {op.alerta}
      {hecho && (
        <Alert color="green" mt="sm">
          Devolución al proveedor {hecho.numeroTexto} registrada: queda pendiente de nota de crédito.{' '}
          <Button size="compact-xs" variant="subtle" onClick={() => void descargar(`/compras/devoluciones/${hecho.id}/pdf`, {}, 'devolucion-proveedor.pdf')}>PDF</Button>
          {hecho.advertencias?.map((a) => <Text key={a} size="xs" c="orange">{a}</Text>)}
        </Alert>
      )}
      <Group justify="flex-end" mt="md">
        <Button loading={op.enviando} disabled={!terceroId || !puntoVentaId || !depositoId || !validos.length} onClick={() => void confirmar()}>Confirmar devolución</Button>
      </Group>
    </Paper>
  );
}

/** Avisos tras cargar un comprobante de compra: el alta y, si los hay, los de stock insuficiente (la casilla no bloquea). */
export const avisosAltaComprobante = (r: { numeroInterno: number; advertencias?: string[]; verificacionArca?: string | null; verificacionDetalle?: string | null }) => [
  { color: 'green', message: `Comprobante cargado (N° interno ${r.numeroInterno})` },
  ...(r.advertencias ?? []).map((a) => ({ color: 'orange', message: a })),
  // E69: lo que ARCA observó queda a la vista hasta que se cierre; lo que no se pudo verificar, como aviso
  ...(r.verificacionArca === 'OBSERVADO' ? [{ color: 'orange', message: `ARCA lo observó: ${r.verificacionDetalle ?? ''}`.trim() }] : []),
  ...(r.verificacionArca === 'SIN_VERIFICAR' ? [{ color: 'yellow', message: `No se verificó en ARCA: ${r.verificacionDetalle ?? ''}`.trim() }] : []),
];

/** Columnas del selector de la nota de crédito. */
export const columnasPendienteDevolucion = (p: PendienteDevolucion) => [p.numero, p.descripcion, formatoMoneda(p.costoUnitario)];
