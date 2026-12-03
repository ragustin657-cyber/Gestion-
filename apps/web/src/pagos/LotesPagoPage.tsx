import { Alert, Anchor, Badge, Button, Checkbox, Group, Loader, NativeSelect, Paper, Stack, Switch, Table, Text, TextInput, Textarea, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, descargar, ErrorApi } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { useCuentasBancarias } from '../tesoreria/comun';
import { numeroOP } from './tipos';

export const ESTADOS_LOTE: Record<string, { etiqueta: string; color: string }> = {
  GENERADO: { etiqueta: 'Generado', color: 'grape' },
  CONFIRMADO: { etiqueta: 'Confirmado', color: 'green' },
  ANULADO: { etiqueta: 'Anulado', color: 'red' },
};

interface FilaLote { id: string; numero: number; cuenta: string; fechaPago: string; cantidad: number; total: string; estado: string }
interface Renglon { ordenPagoId: string; numeroOp: number | null; razonSocial: string; cuit: string; cbu: string; importe: string; resultado: 'PAGADA' | 'RECHAZADA' | null; motivoRechazo: string | null }
interface Lote extends FilaLote { version: number; nombreArchivo: string; motivoAnulacion: string | null; renglones: Renglon[] }
interface Candidata { id: string; numero: number; version: number; proveedor: string; cbu: string | null; totalCancelarPesos: string; totalRetenciones: string; netoPagar: string; motivo: string | null }

const mensaje = (e: unknown) => (e instanceof ErrorApi ? e.mensaje : 'Error');

/** Pagos › Pagos masivos: lotes de pago por archivo bancario (E65). */
export function LotesPagoPage() {
  const q = useQuery({ queryKey: ['/pagos/lotes'], queryFn: () => api<FilaLote[]>('/pagos/lotes') });
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Pagos masivos</Title>
        <Button component={Link} to="/pagos/lotes/nuevo">Nuevo lote</Button>
      </Group>
      {q.isError && <Alert color="red">{mensaje(q.error)}</Alert>}
      <Table withTableBorder striped>
        <Table.Thead>
          <Table.Tr><Table.Th>Lote</Table.Th><Table.Th>Cuenta</Table.Th><Table.Th>Fecha de pago</Table.Th><Table.Th ta="right">Órdenes</Table.Th><Table.Th ta="right">Total</Table.Th><Table.Th>Estado</Table.Th></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((l) => (
            <Table.Tr key={l.id}>
              <Table.Td><Anchor component={Link} to={`/pagos/lotes/${l.id}`}>{l.numero}</Anchor></Table.Td>
              <Table.Td>{l.cuenta}</Table.Td>
              <Table.Td>{formatoFecha(l.fechaPago)}</Table.Td>
              <Table.Td ta="right">{l.cantidad}</Table.Td>
              <Table.Td ta="right">{formatoMoneda(l.total)}</Table.Td>
              <Table.Td><Badge variant="light" color={ESTADOS_LOTE[l.estado]?.color}>{ESTADOS_LOTE[l.estado]?.etiqueta ?? l.estado}</Badge></Table.Td>
            </Table.Tr>
          ))}
          {q.isSuccess && !q.data.length && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" size="sm" ta="center">Sin lotes de pago</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}

/** Nuevo lote: cuenta en pesos, fecha de pago y órdenes aprobadas con su neto a transferir. */
export function NuevoLotePage() {
  const navegar = useNavigate();
  const qc = useQueryClient();
  const cuentas = useCuentasBancarias().filter((c) => c.monedaCodigo === 'ARS');
  const [cuentaId, setCuentaId] = useState('');
  const [fechaPago, setFechaPago] = useState(hoy());
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);
  const candidatas = useQuery({
    queryKey: ['/pagos/lotes/candidatas', cuentaId, fechaPago],
    queryFn: () => api<Candidata[]>('/pagos/lotes/candidatas', { query: { cuentaBancariaId: cuentaId, fechaPago } }),
    enabled: !!cuentaId && !!fechaPago,
  });
  const lista = candidatas.data ?? [];
  const seleccion = lista.filter((c) => elegidas.includes(c.id));
  const neto = seleccion.reduce((s, c) => s + Math.round(Number(c.netoPagar) * 100), 0) / 100;
  const alternar = (id: string) => setElegidas((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const generar = async () => {
    setError('');
    setGenerando(true);
    try {
      const r = await api<{ lote: { id: string }; advertencias: string[] }>('/pagos/lotes', {
        metodo: 'POST', body: { cuentaBancariaId: cuentaId, fechaPago, ordenes: seleccion.map((c) => ({ id: c.id, version: c.version })) },
      });
      notifications.show({ color: 'green', message: 'Lote generado: baje el archivo y súbalo al banco' });
      for (const a of r.advertencias) notifications.show({ color: 'yellow', message: a });
      void qc.invalidateQueries({ queryKey: ['/pagos/lotes'] });
      navegar(`/pagos/lotes/${r.lote.id}`);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setGenerando(false);
    }
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Nuevo lote de pago</Title>
      <Stack>
        <Group align="flex-end">
          <NativeSelect label="Cuenta bancaria" w={340} value={cuentaId} onChange={(e) => { setCuentaId(e.currentTarget.value); setElegidas([]); }}
            data={[{ value: '', label: 'Elija la cuenta (en pesos)' }, ...cuentas.map((c) => ({ value: c.id, label: `${c.banco.nombre} - ${c.numero} · ${c.monedaCodigo}` }))]} />
          <TextInput label="Fecha de pago" type="date" w={200} value={fechaPago} onChange={(e) => setFechaPago(e.currentTarget.value)} />
        </Group>
        {candidatas.isError && <Alert color="red">{mensaje(candidatas.error)}</Alert>}
        {cuentaId && candidatas.isLoading && <Loader size="sm" />}
        {candidatas.isSuccess && (
          <Table withTableBorder striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th /><Table.Th>OP</Table.Th><Table.Th>Proveedor</Table.Th><Table.Th>CBU</Table.Th>
                <Table.Th ta="right">Total</Table.Th><Table.Th ta="right">Retenciones</Table.Th><Table.Th ta="right">Neto a transferir</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lista.map((c) => (
                <Table.Tr key={c.id}>
                  <Table.Td><Checkbox aria-label={`Incluir ${numeroOP(c.numero)}`} disabled={!!c.motivo} checked={elegidas.includes(c.id)} onChange={() => alternar(c.id)} /></Table.Td>
                  <Table.Td>{numeroOP(c.numero)}</Table.Td>
                  <Table.Td>{c.proveedor}</Table.Td>
                  <Table.Td>{c.motivo ? <Text size="sm" c="red">{c.motivo}</Text> : c.cbu}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(c.totalCancelarPesos)}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(c.totalRetenciones)}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(c.netoPagar)}</Table.Td>
                </Table.Tr>
              ))}
              {!lista.length && <Table.Tr><Table.Td colSpan={7}><Text c="dimmed" size="sm" ta="center">No hay órdenes aprobadas</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table>
        )}
        <Text size="xs" c="dimmed">Las retenciones son estimadas a la fecha de pago; al generar se calculan una después de la otra.</Text>
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="space-between">
          <Text fw={700}>Seleccionadas: {seleccion.length} · Neto a transferir: {formatoMoneda(neto)}</Text>
          <Button onClick={generar} loading={generando} disabled={!seleccion.length}>Generar archivo</Button>
        </Group>
      </Stack>
    </Paper>
  );
}

/** Detalle del lote: bajar el archivo, confirmar (pagadas y rechazadas) o anular. */
export function LotePagoPage() {
  const { id } = useParams();
  const { puede } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['/pagos/lotes', id], queryFn: () => api<Lote>(`/pagos/lotes/${id}`) });
  const [accion, setAccion] = useState<'confirmar' | 'anular' | null>(null);
  const [rechazos, setRechazos] = useState<Record<string, string>>({});
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const lote = q.data;
  if (q.isError) return <Alert color="red">{mensaje(q.error)}</Alert>;
  if (!lote) return <Loader size="sm" />;
  const generado = lote.estado === 'GENERADO' && puede('pago.ejecutar');
  const faltaMotivo = Object.values(rechazos).some((m) => !m.trim());

  const enviar = async (ruta: string, body: unknown, ok: string) => {
    setError('');
    setEnviando(true);
    try {
      await api(ruta, { metodo: 'POST', body });
      notifications.show({ color: 'green', message: ok });
      setAccion(null);
      setRechazos({});
      void qc.invalidateQueries({ queryKey: ['/pagos/lotes'] });
      void qc.invalidateQueries({ queryKey: ['/pagos/ordenes'] });
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setEnviando(false);
    }
  };
  const resultado = (r: Renglon) => (r.resultado === 'PAGADA' ? 'Pagada' : r.resultado === 'RECHAZADA' ? `Rechazada: ${r.motivoRechazo ?? ''}` : 'En el banco');

  return (
    <Paper withBorder p="md" radius="md">
      <Stack>
        <Group justify="space-between">
          <div>
            <Title order={3}>Lote de pago {lote.numero}</Title>
            <Text size="sm" c="dimmed">{lote.cuenta} · Fecha de pago {formatoFecha(lote.fechaPago)} · {lote.cantidad} órdenes · {formatoMoneda(lote.total)}</Text>
          </div>
          <Badge variant="light" color={ESTADOS_LOTE[lote.estado]?.color}>{ESTADOS_LOTE[lote.estado]?.etiqueta ?? lote.estado}</Badge>
        </Group>
        {lote.motivoAnulacion && <Alert color="red">Anulado: {lote.motivoAnulacion}</Alert>}
        <Table withTableBorder striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>OP</Table.Th><Table.Th>Proveedor</Table.Th><Table.Th>CBU</Table.Th><Table.Th ta="right">Importe</Table.Th>
              <Table.Th>{accion === 'confirmar' ? 'Pagada por el banco' : 'Resultado'}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {lote.renglones.map((r) => {
              const op = numeroOP(r.numeroOp);
              const rechazada = r.ordenPagoId in rechazos;
              return (
                <Table.Tr key={r.ordenPagoId}>
                  <Table.Td>{op}</Table.Td>
                  <Table.Td>{r.razonSocial}</Table.Td>
                  <Table.Td>{r.cbu}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(r.importe)}</Table.Td>
                  <Table.Td>
                    {accion === 'confirmar' ? (
                      <Group gap="xs" wrap="nowrap">
                        <Switch aria-label={`Pagada ${op}`} checked={!rechazada}
                          onChange={() => setRechazos((x) => {
                            const n = { ...x };
                            if (rechazada) delete n[r.ordenPagoId];
                            else n[r.ordenPagoId] = '';
                            return n;
                          })} />
                        {rechazada && (
                          <TextInput aria-label={`Motivo del rechazo ${op}`} placeholder="Motivo del rechazo" value={rechazos[r.ordenPagoId]}
                            onChange={(e) => { const v = e.currentTarget.value; setRechazos((x) => ({ ...x, [r.ordenPagoId]: v })); }} />
                        )}
                      </Group>
                    ) : (
                      resultado(r)
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
        {error && <Alert color="red">{error}</Alert>}
        {accion === 'confirmar' && (
          <Group>
            <Text size="sm" c="dimmed">Las pagadas quedan registradas con su transferencia y su asiento; las rechazadas vuelven a aprobadas.</Text>
            <Button variant="default" onClick={() => { setAccion(null); setRechazos({}); }}>Cancelar</Button>
            <Button loading={enviando} disabled={faltaMotivo}
              onClick={() => enviar(`/pagos/lotes/${lote.id}/confirmar`, { version: lote.version, rechazadas: Object.entries(rechazos).map(([ordenPagoId, m]) => ({ ordenPagoId, motivo: m.trim() })) }, 'Lote confirmado')}>
              Confirmar lote
            </Button>
          </Group>
        )}
        {accion === 'anular' && (
          <Stack>
            <Alert color="yellow">Anule el lote solo si el archivo no se subió al banco: todas las órdenes vuelven a aprobadas.</Alert>
            <Textarea label="Motivo" value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} />
            <Group>
              <Button variant="default" onClick={() => setAccion(null)}>Cancelar</Button>
              <Button color="red" loading={enviando} disabled={!motivo.trim()} onClick={() => enviar(`/pagos/lotes/${lote.id}/anular`, { version: lote.version, motivo: motivo.trim() }, 'Lote anulado')}>Anular lote</Button>
            </Group>
          </Stack>
        )}
        {!accion && (
          <Group>
            <Button variant="default" onClick={() => descargar(`/pagos/lotes/${lote.id}/archivo`, {}, lote.nombreArchivo).catch((e) => setError(mensaje(e)))}>Bajar archivo</Button>
            {generado && <Button onClick={() => setAccion('confirmar')}>Confirmar</Button>}
            {generado && <Button color="red" variant="light" onClick={() => setAccion('anular')}>Anular</Button>}
          </Group>
        )}
      </Stack>
    </Paper>
  );
}
