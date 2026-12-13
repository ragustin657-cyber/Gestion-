import { Alert, Group, Paper, Select, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/cliente';
import { formatoMoneda } from '../compras/formato';
import { ejercicioPorDefecto, useEjercicios } from '../contabilidad/comun';
import { errorConsulta } from '../tesoreria/comun';
import { mmaaaa, PresupuestoLista } from './comun';

type Total = { presupuestado: string; real: string; desvio: string };
interface FilaBalance { cuentaId: string; codigo: string; nombre: string; inicial: string; variacion: string; presupuestado: string; real: string; desvio: string }
interface Balance {
  presupuesto: { id: string; nombre: string }; mes: string; resultado: string; control: string; avisos: string[];
  activo: { filas: FilaBalance[]; total: Total }; pasivo: { filas: FilaBalance[]; total: Total }; patrimonioNeto: { filas: FilaBalance[]; total: Total };
}
interface Financiero {
  presupuesto: { id: string; nombre: string }; rubroEfectivo: string; avisos: string[];
  meses: { mes: string; inicial: string; variacion: string; final: string; real: string | null; desvio: string | null }[];
}

/** Selector de ejercicio y presupuesto (por defecto el vigente). */
function useSelector() {
  const ejercicios = useEjercicios();
  const [ejercicioId, setEjercicioId] = useState<string | null>(null);
  useEffect(() => { if (!ejercicioId && ejercicios.data?.length) setEjercicioId(ejercicioPorDefecto(ejercicios.data)!.id); }, [ejercicios.data, ejercicioId]);
  const lista = useQuery({ queryKey: ['/presupuestos', ejercicioId], queryFn: () => api<PresupuestoLista[]>('/presupuestos', { query: { ejercicioId: ejercicioId! } }), enabled: !!ejercicioId });
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (lista.data && !lista.data.some((p) => p.id === id)) setId((lista.data.find((p) => p.vigente) ?? lista.data[0])?.id ?? null);
  }, [lista.data, id]);
  const controles = (
    <>
      <Select label="Ejercicio" w={200} allowDeselect={false} value={ejercicioId} onChange={(v) => { setEjercicioId(v); setId(null); }}
        data={(ejercicios.data ?? []).map((e) => ({ value: e.id, label: `Ejercicio ${e.numero} (${e.desde.slice(0, 4)})` }))} />
      <Select label="Presupuesto" w={240} allowDeselect={false} value={id} onChange={setId} data={(lista.data ?? []).map((p) => ({ value: p.id, label: `${p.nombre}${p.vigente ? ' (vigente)' : ''}` }))} />
    </>
  );
  return { id, controles, vacio: !!lista.data && !lista.data.length, error: lista.error };
}

function Bloque({ titulo, b }: { titulo: string; b: Balance['activo'] }) {
  return (
    <Table withTableBorder mb="sm">
      <Table.Thead><Table.Tr><Table.Th>{titulo}</Table.Th><Table.Th ta="right">Saldo inicial</Table.Th><Table.Th ta="right">Variación presupuestada</Table.Th><Table.Th ta="right">Presupuestado</Table.Th><Table.Th ta="right">Real</Table.Th><Table.Th ta="right">Desvío</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {b.filas.map((f) => (
          <Table.Tr key={f.cuentaId}>
            <Table.Td>{f.codigo} {f.nombre}</Table.Td>
            <Table.Td ta="right">{formatoMoneda(f.inicial)}</Table.Td><Table.Td ta="right">{formatoMoneda(f.variacion)}</Table.Td>
            <Table.Td ta="right" fw={600}>{formatoMoneda(f.presupuestado)}</Table.Td><Table.Td ta="right">{formatoMoneda(f.real)}</Table.Td>
            <Table.Td ta="right" c={Number(f.desvio) < 0 ? 'red' : undefined}>{formatoMoneda(f.desvio)}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot><Table.Tr><Table.Th>Total {titulo.toLowerCase()}</Table.Th><Table.Th /><Table.Th /><Table.Th ta="right">{formatoMoneda(b.total.presupuestado)}</Table.Th><Table.Th ta="right">{formatoMoneda(b.total.real)}</Table.Th><Table.Th ta="right">{formatoMoneda(b.total.desvio)}</Table.Th></Table.Tr></Table.Tfoot>
    </Table>
  );
}

/** Balance presupuestado al cierre de un mes, contra el real (E77). */
export function BalancePresupuestadoPage() {
  const s = useSelector();
  const [mes, setMes] = useState('');
  const q = useQuery({ queryKey: ['/presupuestos/balance', s.id, mes], queryFn: () => api<Balance>(`/presupuestos/${s.id}/balance`, { query: mes ? { mes } : {} }), enabled: !!s.id });
  const b = q.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Balance presupuestado</Title>
      <Group mb="md" align="flex-end">{s.controles}<TextInput label="Al cierre de" type="month" value={mes || b?.mes || ''} onChange={(e) => setMes(e.currentTarget.value)} /></Group>
      {errorConsulta(s.error)}
      {errorConsulta(q.error)}
      {s.vacio && <Text c="dimmed" size="sm">No hay presupuestos en el ejercicio.</Text>}
      {b && <>
        {b.avisos.map((a) => <Alert key={a} color="orange" mb="sm">{a}</Alert>)}
        <Bloque titulo="Activo" b={b.activo} />
        <Bloque titulo="Pasivo" b={b.pasivo} />
        <Bloque titulo="Patrimonio neto" b={b.patrimonioNeto} />
        <Text size="sm">Resultado presupuestado acumulado: <b>{formatoMoneda(b.resultado)}</b></Text>
        <Text size="sm" c={Number(b.control) ? 'red' : 'green'} data-testid="control-balance">Control (activo − pasivo − PN − resultado): {formatoMoneda(b.control)}</Text>
      </>}
    </Paper>
  );
}

/** Presupuesto financiero: saldo de disponibilidades mes a mes, presupuestado contra real (E77). */
export function FinancieroPresupuestoPage() {
  const s = useSelector();
  const [rubro, setRubro] = useState('1.1.01');
  const q = useQuery({ queryKey: ['/presupuestos/financiero', s.id, rubro], queryFn: () => api<Financiero>(`/presupuestos/${s.id}/financiero`, { query: { rubroEfectivo: rubro } }), enabled: !!s.id && !!rubro.trim() });
  const f = q.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Presupuesto financiero</Title>
      <Group mb="md" align="flex-end">{s.controles}<TextInput label="Rubro de disponibilidades" w={160} value={rubro} onChange={(e) => setRubro(e.currentTarget.value)} /></Group>
      {errorConsulta(s.error)}
      {errorConsulta(q.error)}
      {s.vacio && <Text c="dimmed" size="sm">No hay presupuestos en el ejercicio.</Text>}
      {f && <>
        {f.avisos.map((a) => <Alert key={a} color="orange" mb="xs">{a}</Alert>)}
        <Table withTableBorder striped>
          <Table.Thead><Table.Tr><Table.Th>Mes</Table.Th><Table.Th ta="right">Saldo inicial</Table.Th><Table.Th ta="right">Variación</Table.Th><Table.Th ta="right">Saldo final presupuestado</Table.Th><Table.Th ta="right">Saldo real</Table.Th><Table.Th ta="right">Desvío</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {f.meses.map((m) => (
              <Table.Tr key={m.mes}>
                <Table.Td>{mmaaaa(m.mes)}</Table.Td>
                <Table.Td ta="right">{formatoMoneda(m.inicial)}</Table.Td><Table.Td ta="right">{formatoMoneda(m.variacion)}</Table.Td>
                <Table.Td ta="right" fw={600} c={Number(m.final) < 0 ? 'red' : undefined}>{formatoMoneda(m.final)}</Table.Td>
                <Table.Td ta="right">{m.real === null ? '—' : formatoMoneda(m.real)}</Table.Td>
                <Table.Td ta="right">{m.desvio === null ? '—' : formatoMoneda(m.desvio)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </>}
    </Paper>
  );
}
