import { Alert, Badge, Button, Group, Modal, Paper, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, descargar, ErrorApi } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { useArticulosPorId } from '../articulos/SelectorArticulo';
import { hoy } from '../compras/formato';
import { BotonLotes, type ControlLote } from '../stock/lotes';
import { consumoTeorico, cuerpoTerminar, ETIQUETA_ESTADO_ORDEN, type EstadoOrden, type TerminarForm } from './comun';
import { colorEstado } from './OrdenesProduccionPage';

interface Orden {
  id: string; numero: number; fecha: string; articuloId: string; codigo: string; descripcion: string; cantidad: string; cantidadTerminada: string; estado: EstadoOrden;
  depositoInsumosId: string; depositoProductoId: string; costoConversionUnitario: string; motivoCierre?: string | null; motivoAnulacion?: string | null;
  renglones: { id: string; articuloId: string; codigo: string; descripcion: string; cantidadPorUnidad: string; cantidadPlanificada: string; cantidadConsumida: string }[];
  partes: { id: string; numero: number; fecha: string; cantidad: string; costoInsumos: string; costoConversion: string; estado: 'VIGENTE' | 'ANULADA'; lotes: { tipo: 'CONSUMIDO' | 'PRODUCIDO'; articulo: string; lote: string; cantidad: string }[] }[];
}
const n = (s: string) => Number(s).toLocaleString('es-AR', { maximumFractionDigits: 4 });
const pesos = (s: string) => Number(s).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OrdenProduccionPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const opera = useAuth().puede('stock.operar');
  const q = useQuery({ queryKey: ['/produccion/ordenes', id], queryFn: () => api<Orden>(`/produccion/ordenes/${id}`), enabled: !!id });
  // E66: control de lote del producto y los insumos, pedido por id
  const arts = useArticulosPorId([q.data?.articuloId, ...(q.data?.renglones ?? []).map((r) => r.articuloId)]);
  const controles = Object.fromEntries(Object.values(arts).map((a) => [a.id, a.controlLote]));
  const [terminar, setTerminar] = useState<TerminarForm | null>(null);
  const [accion, setAccion] = useState<{ tipo: 'cerrar' | 'anular' | 'parte'; parteId?: string } | null>(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const o = q.data;
  const recargar = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('/produccion') || String(x.queryKey[0]).startsWith('/stock') });
  const enviar = async (fn: () => Promise<{ advertencias?: string[] } | unknown>, ok: string) => {
    setError('');
    try {
      const r = (await fn()) as { advertencias?: string[] };
      notifications.show({ color: 'green', message: ok });
      for (const a of r?.advertencias ?? []) notifications.show({ color: 'orange', message: a, autoClose: false });
      setTerminar(null); setAccion(null); setMotivo(''); recargar();
    } catch (e) { setError(e instanceof ErrorApi ? e.mensaje : 'Error inesperado'); }
  };
  if (!o) return null;
  const abierta = opera && o.estado !== 'CERRADA' && o.estado !== 'ANULADA';
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>{`Orden de producción N° ${o.numero}`} <Badge color={colorEstado(o.estado)} ml="xs">{ETIQUETA_ESTADO_ORDEN[o.estado]}</Badge></Title>
        <Group gap="xs">
          {abierta && <Button onClick={() => { setError(''); setTerminar({ fecha: hoy(), cantidad: '', insumos: Object.fromEntries(o.renglones.map((r) => [r.articuloId, { cantidad: '' }])) }); }}>Terminar</Button>}
          {opera && (o.estado === 'PENDIENTE' || o.estado === 'EN_CURSO') && <Button variant="light" onClick={() => { setError(''); setAccion({ tipo: 'cerrar' }); }}>Cerrar</Button>}
          {opera && o.estado !== 'ANULADA' && <Button variant="subtle" color="red" onClick={() => { setError(''); setAccion({ tipo: 'anular' }); }}>Anular</Button>}
          <Button variant="subtle" onClick={() => void descargar(`/produccion/ordenes/${o.id}/pdf`, {}, `orden-produccion-${o.numero}.pdf`)}>PDF</Button>
        </Group>
      </Group>
      <Text mb="sm">{`${o.codigo} ${o.descripcion} · terminado ${n(o.cantidadTerminada)} de ${n(o.cantidad)}`}</Text>
      {o.motivoCierre && <Text size="sm" c="dimmed">{`Motivo de cierre: ${o.motivoCierre}`}</Text>}
      {o.motivoAnulacion && <Text size="sm" c="dimmed">{`Motivo de anulación: ${o.motivoAnulacion}`}</Text>}
      {error && !terminar && !accion && <Alert color="red" mb="sm">{error}</Alert>}
      <Title order={5} mb="xs">Insumos</Title>
      <Table withTableBorder mb="md">
        <Table.Thead><Table.Tr><Table.Th>Insumo</Table.Th><Table.Th ta="right">Por unidad</Table.Th><Table.Th ta="right">Planificado</Table.Th><Table.Th ta="right">Consumido</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {o.renglones.map((r) => (
            <Table.Tr key={r.id}><Table.Td>{`${r.codigo} ${r.descripcion}`}</Table.Td><Table.Td ta="right">{n(r.cantidadPorUnidad)}</Table.Td><Table.Td ta="right">{n(r.cantidadPlanificada)}</Table.Td><Table.Td ta="right">{n(r.cantidadConsumida)}</Table.Td></Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Title order={5} mb="xs">Partes terminadas</Title>
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Parte</Table.Th><Table.Th>Fecha</Table.Th><Table.Th ta="right">Cantidad</Table.Th><Table.Th ta="right">Insumos</Table.Th><Table.Th ta="right">Conversión</Table.Th><Table.Th>Lotes</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {o.partes.map((p) => (
            <Table.Tr key={p.id} c={p.estado === 'ANULADA' ? 'dimmed' : undefined}>
              <Table.Td>{`${o.numero}-${p.numero}${p.estado === 'ANULADA' ? ' (anulada)' : ''}`}</Table.Td>
              <Table.Td>{p.fecha.slice(0, 10).split('-').reverse().join('/')}</Table.Td>
              <Table.Td ta="right">{n(p.cantidad)}</Table.Td>
              <Table.Td ta="right">{pesos(p.costoInsumos)}</Table.Td>
              <Table.Td ta="right">{pesos(p.costoConversion)}</Table.Td>
              <Table.Td>
                {(p.lotes ?? []).map((l, i) => (
                  <Text key={i} size="xs">{`${l.tipo === 'PRODUCIDO' ? 'Producido' : 'Consumido'}: ${l.articulo} ${l.lote} × ${n(l.cantidad)}`}</Text>
                ))}
              </Table.Td>
              <Table.Td>{opera && p.estado === 'VIGENTE' && <Button size="compact-xs" variant="subtle" color="red" onClick={() => { setError(''); setAccion({ tipo: 'parte', parteId: p.id }); }}>Anular</Button>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!o.partes.length && <Text size="sm" c="dimmed" mt="xs">Sin partes terminadas.</Text>}

      <Modal opened={!!terminar} onClose={() => setTerminar(null)} title="Terminar una parte" size="lg">
        {terminar && (
          <Stack>
            <Group align="flex-end">
              <TextInput label="Cantidad terminada" w={160} inputMode="decimal" value={terminar.cantidad} onChange={(e) => setTerminar({ ...terminar, cantidad: e.currentTarget.value })} />
              <TextInput label="Fecha" type="date" value={terminar.fecha} onChange={(e) => setTerminar({ ...terminar, fecha: e.currentTarget.value })} />
              <BotonLotes control={controles[o.articuloId]} modo="entrada" codigo={o.codigo} articuloId={o.articuloId} fecha={terminar.fecha} cantidad={Number(terminar.cantidad) || 0} valor={terminar.producto ?? {}} onChange={(v) => setTerminar({ ...terminar, producto: v })} />
            </Group>
            <Text fw={600} size="sm">Insumos consumidos (vacío: lo de la fórmula)</Text>
            {o.renglones.map((r) => {
              const teorica = consumoTeorico(r.cantidadPorUnidad, Number(terminar.cantidad) || 0);
              const v = terminar.insumos[r.articuloId] ?? { cantidad: '' };
              return (
                <Group key={r.id} align="flex-end">
                  <Text size="sm" w={240}>{`${r.codigo} ${r.descripcion}`}</Text>
                  <TextInput aria-label={`Consumo de ${r.codigo}`} w={140} inputMode="decimal" placeholder={teorica ? teorica.toLocaleString('es-AR', { maximumFractionDigits: 4 }) : ''} value={v.cantidad}
                    onChange={(e) => setTerminar({ ...terminar, insumos: { ...terminar.insumos, [r.articuloId]: { ...v, cantidad: e.currentTarget.value } } })} />
                  <BotonLotes control={controles[r.articuloId]} modo="salida" codigo={r.codigo} articuloId={r.articuloId} depositoId={o.depositoInsumosId} fecha={terminar.fecha} cantidad={v.cantidad !== '' ? Number(v.cantidad) : teorica}
                    valor={v.lotes ?? {}} onChange={(l) => setTerminar({ ...terminar, insumos: { ...terminar.insumos, [r.articuloId]: { ...v, lotes: l } } })} />
                </Group>
              );
            })}
            {error && <Alert color="red">{error}</Alert>}
            <Group justify="flex-end"><Button disabled={!(Number(terminar.cantidad) > 0)} onClick={() => void enviar(() => api(`/produccion/ordenes/${o.id}/terminar`, { metodo: 'POST', body: cuerpoTerminar(terminar) }), 'Parte registrada')}>Confirmar</Button></Group>
          </Stack>
        )}
      </Modal>
      <Modal opened={!!accion} onClose={() => setAccion(null)} title={accion?.tipo === 'cerrar' ? 'Cerrar la orden' : accion?.tipo === 'anular' ? 'Anular la orden' : 'Anular la parte'}>
        <Stack>
          <TextInput label="Motivo" value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} />
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button disabled={!motivo.trim()} onClick={() => void enviar(() => api(accion?.tipo === 'parte' ? `/produccion/ordenes/${o.id}/partes/${accion.parteId}/anular` : `/produccion/ordenes/${o.id}/${accion?.tipo}`, { metodo: 'POST', body: { motivo } }), 'Listo')}>Confirmar</Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
