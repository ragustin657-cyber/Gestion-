import { Badge, Button, Checkbox, Group, Modal, Paper, Select, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta, opcionesCuentas, useCuentasBancarias, useOperacion } from './comun';

/** Tarjetas corporativas (Entrega 116): pagan órdenes de pago y su resumen se paga desde el banco. */
export interface TarjetaCorporativa { id: string; nombre: string; ultimosDigitos: string | null; cuentaBancariaId: string; cuentaContableId: string; activa: boolean }
export interface ConsumoCorporativo { id: string; fecha: string; importe: string; descripcion: string }
interface ResumenLista { id: string; tarjeta: string; fechaCierre: string; fechaPago: string; totalConsumos: string; cargos: string; ivaCargos: string; total: string; estado: string; motivoAnulacion: string | null }
export interface DatosResumenWeb { fechaCierre: string; fechaPago: string; consumoIds: string[]; cargos: number; ivaCargos: number; cuentaBancariaId: string | null }

export const etiquetaTarjetaCorporativa = (t: Pick<TarjetaCorporativa, 'nombre' | 'ultimosDigitos'>) => `${t.nombre}${t.ultimosDigitos ? ` ···${t.ultimosDigitos}` : ''}`;
export const useTarjetasCorporativas = () =>
  useQuery({ queryKey: ['/tesoreria/tarjetas-corporativas'], queryFn: () => api<TarjetaCorporativa[]>('/tesoreria/tarjetas-corporativas'), retry: false }).data ?? [];

const importe = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return s.trim() === '' || Number.isNaN(n) ? 0 : n;
};
/** Total a debitar: consumos elegidos más los cargos del resumen y su IVA. */
export function totalResumen(consumos: Pick<ConsumoCorporativo, 'id' | 'importe'>[], elegidos: string[], cargos: string, iva: string) {
  const c = consumos.filter((x) => elegidos.includes(x.id)).reduce((s, x) => s + Number(x.importe), 0);
  return Math.round((c + importe(cargos) + importe(iva)) * 100) / 100;
}

/** Resumen: fechas, consumos incluidos (por defecto los hasta el cierre), cargos e IVA. */
export function FormResumen({ consumos, fechaInicial, onPagar, enviando, cuentas, cuentaInicial }: {
  consumos: ConsumoCorporativo[]; fechaInicial: string; onPagar: (d: DatosResumenWeb) => void; enviando?: boolean; cuentas: { value: string; label: string }[]; cuentaInicial: string | null;
}) {
  const [cuentaBancariaId, setCuenta] = useState<string | null>(cuentaInicial);
  const [fechaCierre, setFechaCierre] = useState(fechaInicial);
  const [fechaPago, setFechaPago] = useState(fechaInicial);
  const [elegidos, setElegidos] = useState(() => consumos.filter((c) => c.fecha <= fechaInicial).map((c) => c.id));
  const [cargos, setCargos] = useState('');
  const [iva, setIva] = useState('');
  const cambiarCierre = (f: string) => {
    setFechaCierre(f);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f)) setElegidos(consumos.filter((c) => c.fecha <= f).map((c) => c.id));
  };
  const total = totalResumen(consumos, elegidos, cargos, iva);
  return (
    <Stack>
      <SimpleGrid cols={2}>
        <TextInput type="date" label="Fecha de cierre" value={fechaCierre} onChange={(e) => cambiarCierre(e.currentTarget.value)} />
        <TextInput type="date" label="Fecha de pago" value={fechaPago} onChange={(e) => setFechaPago(e.currentTarget.value)} />
      </SimpleGrid>
      <Select label="Se debita de" data={cuentas} value={cuentaBancariaId} onChange={setCuenta} allowDeselect={false} />
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th w={36} /><Table.Th>Fecha</Table.Th><Table.Th>Consumo</Table.Th><Table.Th ta="right">Importe</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {consumos.map((c) => (
            <Table.Tr key={c.id}>
              <Table.Td><Checkbox aria-label={`Incluir ${c.descripcion}`} checked={elegidos.includes(c.id)} onChange={(e) => setElegidos(e.currentTarget.checked ? [...elegidos, c.id] : elegidos.filter((x) => x !== c.id))} /></Table.Td>
              <Table.Td>{formatoFecha(c.fecha)}</Table.Td><Table.Td>{c.descripcion}</Table.Td><Table.Td ta="right">{formatoMoneda(c.importe)}</Table.Td>
            </Table.Tr>
          ))}
          {!consumos.length && <Table.Tr><Table.Td colSpan={4}><Text size="sm" c="dimmed">No hay consumos pendientes</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      <SimpleGrid cols={2}>
        <TextInput label="Cargos del resumen" description="Intereses, comisiones, sellos" inputMode="decimal" value={cargos} onChange={(e) => setCargos(e.currentTarget.value)} />
        <TextInput label="IVA de los cargos" inputMode="decimal" value={iva} onChange={(e) => setIva(e.currentTarget.value)} />
      </SimpleGrid>
      <Group justify="space-between">
        <Text fw={700} data-testid="total-resumen">Total a debitar {formatoMoneda(total)}</Text>
        <Button disabled={!elegidos.length || !fechaCierre || !fechaPago || !cuentaBancariaId} loading={enviando}
          onClick={() => onPagar({ fechaCierre, fechaPago, consumoIds: consumos.filter((c) => elegidos.includes(c.id)).map((c) => c.id), cargos: importe(cargos), ivaCargos: importe(iva), cuentaBancariaId })}>Pagar resumen</Button>
      </Group>
    </Stack>
  );
}

export function TarjetasCorporativasPage() {
  const qc = useQueryClient();
  const op = useOperacion();
  const tarjetas = useTarjetasCorporativas();
  const cuentas = useCuentasBancarias().filter((c) => c.monedaCodigo === 'ARS');
  const [form, setForm] = useState<{ id?: string; nombre: string; ultimosDigitos: string; cuentaBancariaId: string | null; activa: boolean } | null>(null);
  const guardar = async () => {
    if (!form) return;
    const body = { nombre: form.nombre, ultimosDigitos: form.ultimosDigitos || null, cuentaBancariaId: form.cuentaBancariaId, activa: form.activa };
    if (await op.ejecutar(() => api(form.id ? `/tesoreria/tarjetas-corporativas/${form.id}` : '/tesoreria/tarjetas-corporativas', { metodo: form.id ? 'PUT' : 'POST', body }), () => 'Tarjeta guardada')) {
      setForm(null);
      void qc.invalidateQueries({ queryKey: ['/tesoreria/tarjetas-corporativas'] });
    }
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Tarjetas corporativas</Title>
        <Button size="xs" onClick={() => setForm({ nombre: '', ultimosDigitos: '', cuentaBancariaId: cuentas[0]?.id ?? null, activa: true })}>Nueva tarjeta</Button>
      </Group>
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>Tarjeta</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {tarjetas.map((t) => (
            <Table.Tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setForm({ id: t.id, nombre: t.nombre, ultimosDigitos: t.ultimosDigitos ?? '', cuentaBancariaId: t.cuentaBancariaId, activa: t.activa })}>
              <Table.Td>{etiquetaTarjetaCorporativa(t)}</Table.Td>
              <Table.Td>{t.activa ? <Badge color="green" variant="light">Activa</Badge> : <Badge color="gray" variant="light">Inactiva</Badge>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Modal opened={!!form} onClose={() => setForm(null)} title={form?.id ? 'Editar tarjeta corporativa' : 'Nueva tarjeta corporativa'}>
        {form && (
          <Stack>
            <TextInput label="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.currentTarget.value })} />
            <TextInput label="Últimos 4 dígitos" maxLength={4} value={form.ultimosDigitos} onChange={(e) => setForm({ ...form, ultimosDigitos: e.currentTarget.value.replace(/\D/g, '') })} />
            <Select label="El resumen se paga desde" data={opcionesCuentas(cuentas)} value={form.cuentaBancariaId} onChange={(v) => setForm({ ...form, cuentaBancariaId: v })} />
            <Checkbox label="Activa" checked={form.activa} onChange={(e) => setForm({ ...form, activa: e.currentTarget.checked })} />
            {op.alerta}
            <Button onClick={guardar} loading={op.enviando} disabled={!form.nombre.trim() || !form.cuentaBancariaId}>Guardar</Button>
          </Stack>
        )}
      </Modal>
    </Paper>
  );
}

export function ResumenesTarjetaCorporativaPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const tarjetas = useTarjetasCorporativas();
  const cuentas = useCuentasBancarias().filter((c) => c.monedaCodigo === 'ARS');
  const [tarjetaId, setTarjetaId] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [anular, setAnular] = useState<ResumenLista | null>(null);
  const [motivo, setMotivo] = useState('');
  const lista = useQuery({ queryKey: ['/tesoreria/resumenes-tarjeta-corporativa'], queryFn: () => api<ResumenLista[]>('/tesoreria/resumenes-tarjeta-corporativa') });
  const consumos = useQuery({
    queryKey: ['/tesoreria/tarjetas-corporativas', tarjetaId, 'consumos'], enabled: !!tarjetaId,
    queryFn: () => api<ConsumoCorporativo[]>(`/tesoreria/tarjetas-corporativas/${tarjetaId}/consumos`, { query: { pendientes: 'true' } }),
  });
  const refrescar = () => void qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('/tesoreria') });
  const pagar = async (d: DatosResumenWeb) => {
    if (await op.ejecutar(() => api('/tesoreria/resumenes-tarjeta-corporativa', { metodo: 'POST', body: { ...d, tarjetaId } }), () => 'Resumen pagado')) { setNuevo(false); refrescar(); }
  };
  const confirmarAnulacion = async () => {
    if (anular && await op.ejecutar(() => api(`/tesoreria/resumenes-tarjeta-corporativa/${anular.id}/anular`, { metodo: 'POST', body: { motivo } }), () => 'Resumen anulado')) { setAnular(null); setMotivo(''); refrescar(); }
  };
  const habilitado = puede('tesoreria.tarjetas');
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Resúmenes de tarjetas corporativas</Title>
        {habilitado && (
          <Group>
            <Select size="xs" placeholder="Tarjeta" aria-label="Tarjeta corporativa" data={tarjetas.map((t) => ({ value: t.id, label: etiquetaTarjetaCorporativa(t) }))} value={tarjetaId} onChange={setTarjetaId} />
            <Button size="xs" disabled={!tarjetaId || !consumos.data} onClick={() => setNuevo(true)}>Pagar resumen</Button>
          </Group>
        )}
      </Group>
      {!nuevo && op.alerta}
      {errorConsulta(lista.error)}
      <Table withTableBorder striped>
        <Table.Thead>
          <Table.Tr><Table.Th>Tarjeta</Table.Th><Table.Th>Cierre</Table.Th><Table.Th>Pago</Table.Th><Table.Th ta="right">Consumos</Table.Th><Table.Th ta="right">Cargos + IVA</Table.Th><Table.Th ta="right">Total</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(lista.data ?? []).map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td>{r.tarjeta}</Table.Td><Table.Td>{formatoFecha(r.fechaCierre)}</Table.Td><Table.Td>{formatoFecha(r.fechaPago)}</Table.Td>
              <Table.Td ta="right">{formatoMoneda(r.totalConsumos)}</Table.Td><Table.Td ta="right">{formatoMoneda(Number(r.cargos) + Number(r.ivaCargos))}</Table.Td><Table.Td ta="right">{formatoMoneda(r.total)}</Table.Td>
              <Table.Td>{r.estado === 'ANULADO' ? <Badge color="gray" variant="light" title={r.motivoAnulacion ?? ''}>Anulado</Badge> : <Badge color="green" variant="light">Pagado</Badge>}</Table.Td>
              <Table.Td>{habilitado && r.estado !== 'ANULADO' && <Button size="compact-xs" variant="subtle" color="red" onClick={() => setAnular(r)}>Anular</Button>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Modal opened={nuevo} onClose={() => setNuevo(false)} title="Pago del resumen" size="lg">
        {nuevo && consumos.data && <Stack>{op.alerta}<FormResumen key={tarjetaId} consumos={consumos.data} fechaInicial={hoy()} onPagar={(d) => void pagar(d)} enviando={op.enviando}
          cuentas={opcionesCuentas(cuentas)} cuentaInicial={tarjetas.find((t) => t.id === tarjetaId)?.cuentaBancariaId ?? null} /></Stack>}
      </Modal>
      <Modal opened={!!anular} onClose={() => setAnular(null)} title="Anular resumen">
        <Stack>
          <Text size="sm">Se revierte el débito del banco y los consumos vuelven a quedar pendientes.</Text>
          <TextInput label="Motivo" value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} />
          {op.alerta}
          <Button color="red" disabled={!motivo.trim()} loading={op.enviando} onClick={() => void confirmarAnulacion()}>Anular resumen</Button>
        </Stack>
      </Modal>
    </Paper>
  );
}
