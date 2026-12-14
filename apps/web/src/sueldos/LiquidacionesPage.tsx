import { Badge, Button, Checkbox, Group, Modal, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, descargar } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { LiquidacionLista, periodoLiquidacion, useEmpleados } from './comun';

/** Último día del mes 'AAAA-MM'. */
const finDeMes = (m: string) => { const [a, n] = m.split('-').map(Number); return new Date(Date.UTC(a, n, 0)).toISOString().slice(0, 10); };
type TipoNueva = 'MENSUAL' | 'SAC' | 'QUINCENA';
export const TIPOS_NUEVA_LIQUIDACION: { value: TipoNueva; label: string }[] = [{ value: 'MENSUAL', label: 'Mensual' }, { value: 'QUINCENA', label: 'Primera quincena' }, { value: 'SAC', label: 'SAC (aguinaldo)' }];
/** Fecha de pago sugerida: el 16 para la primera quincena (E98), fin de mes para el resto. */
export const fechaPagoSugerida = (tipo: TipoNueva, mes: string) => (tipo === 'QUINCENA' ? `${mes}-16` : finDeMes(mes));

/** Rectificativa del Libro sin impacto en las liquidaciones (envío RE, E99): mes y empleados a rectificar. */
export function FormRectificativa({ mesInicial, empleados, onDescargar, enviando }: { mesInicial: string; empleados: { value: string; label: string }[]; onDescargar: (d: { anio: string; mes: string; empleados: string }) => void; enviando?: boolean }) {
  const [mes, setMes] = useState(mesInicial);
  const [elegidos, setElegidos] = useState<string[]>([]);
  return (
    <Stack>
      <TextInput type="month" label="Mes" value={mes} onChange={(e) => setMes(e.currentTarget.value)} />
      <Text size="sm" c="dimmed">Se informan los datos actuales de los empleados elegidos con las bases de las liquidaciones cerradas del mes.</Text>
      <Checkbox.Group label="Empleados" value={elegidos} onChange={setElegidos}>
        <Stack gap={4} mt={4}>{empleados.map((e) => <Checkbox key={e.value} value={e.value} label={e.label} />)}</Stack>
      </Checkbox.Group>
      <Button loading={enviando} disabled={!elegidos.length || !/^\d{4}-\d{2}$/.test(mes)} onClick={() => onDescargar({ anio: mes.slice(0, 4), mes: String(Number(mes.slice(5, 7))), empleados: elegidos.join(',') })}>Descargar rectificativa</Button>
    </Stack>
  );
}

export function LiquidacionesPage() {
  const { puede } = useAuth();
  const navegar = useNavigate();
  const op = useOperacion();
  const q = useQuery({ queryKey: ['/sueldos/liquidaciones'], queryFn: () => api<LiquidacionLista[]>('/sueldos/liquidaciones') });
  const [nueva, setNueva] = useState<{ tipo: TipoNueva; mes: string; fechaPago: string } | null>(null);
  const crear = async () => {
    if (!nueva) return;
    const [anio, mes] = nueva.mes.split('-').map(Number);
    const r = await op.ejecutar(() => api<{ id: string }>('/sueldos/liquidaciones', { metodo: 'POST', body: { tipo: nueva.tipo, anio, mes, fechaPago: nueva.fechaPago } }), () => 'Liquidación creada');
    if (r) navegar(`/sueldos/liquidaciones/${r.id}`);
  };
  const mesActual = hoy().slice(0, 7);
  const [rectificar, setRectificar] = useState(false);
  const empleados = useEmpleados();
  return (
    <Paper withBorder p="md" radius="md">
      <Modal opened={rectificar} onClose={() => setRectificar(false)} title="Rectificativa del Libro (envío RE)">
        {op.alerta}
        <FormRectificativa mesInicial={mesActual} enviando={op.enviando} empleados={(empleados.data ?? []).map((e) => ({ value: e.id, label: `${e.legajo} · ${e.apellido}, ${e.nombre}` }))}
          onDescargar={async (d) => { if (await op.ejecutar(() => descargar('/sueldos/lsd/rectificativa', d, `LSD-RE-${d.anio}${d.mes.padStart(2, '0')}.txt`), () => 'Archivo descargado')) setRectificar(false); }} />
      </Modal>
      <Group justify="space-between" mb="md">
        <Title order={3}>Liquidaciones de sueldos</Title>
        <Group gap="xs">
        <Button size="xs" variant="light" onClick={() => setRectificar(true)}>Rectificativa del Libro</Button>
        {puede('sueldos.liquidar') && <Button size="xs" onClick={() => setNueva({ tipo: 'MENSUAL', mes: mesActual, fechaPago: finDeMes(mesActual) })}>Nueva liquidación</Button>}
        </Group>
      </Group>
      {errorConsulta(q.error)}
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>N°</Table.Th><Table.Th>Período</Table.Th><Table.Th>Fecha de pago</Table.Th><Table.Th ta="right">Empleados</Table.Th><Table.Th ta="right">Neto total</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(q.data ?? []).map((l) => (
            <Table.Tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => navegar(`/sueldos/liquidaciones/${l.id}`)}>
              <Table.Td>{l.numero}</Table.Td><Table.Td>{periodoLiquidacion(l)}</Table.Td><Table.Td>{formatoFecha(l.fechaPago)}</Table.Td>
              <Table.Td ta="right">{l.empleados}</Table.Td><Table.Td ta="right">{formatoMoneda(l.totalNeto)}</Table.Td>
              <Table.Td><Badge color={l.estado === 'CERRADA' ? 'green' : 'yellow'} variant="light">{l.estado === 'CERRADA' ? 'Cerrada' : 'Borrador'}</Badge></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Modal opened={!!nueva} onClose={() => setNueva(null)} title="Nueva liquidación">
        {nueva && (
          <Stack>
            <Select label="Tipo" data={TIPOS_NUEVA_LIQUIDACION} value={nueva.tipo} onChange={(v) => { const tipo = (v ?? 'MENSUAL') as TipoNueva; setNueva({ ...nueva, tipo, fechaPago: nueva.mes ? fechaPagoSugerida(tipo, nueva.mes) : nueva.fechaPago }); }} />
            <TextInput type="month" label={nueva.tipo === 'SAC' ? 'Mes (junio o diciembre)' : 'Mes'} value={nueva.mes} onChange={(e) => setNueva({ ...nueva, mes: e.currentTarget.value, fechaPago: e.currentTarget.value ? fechaPagoSugerida(nueva.tipo, e.currentTarget.value) : nueva.fechaPago })} />
            <TextInput type="date" label="Fecha de pago" value={nueva.fechaPago} onChange={(e) => setNueva({ ...nueva, fechaPago: e.currentTarget.value })} />
            {op.alerta}
            <Button onClick={crear} loading={op.enviando}>Crear y calcular</Button>
          </Stack>
        )}
      </Modal>
    </Paper>
  );
}
