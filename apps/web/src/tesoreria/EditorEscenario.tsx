import { ActionIcon, Button, Checkbox, Group, Modal, NumberInput, Select, Stack, Table, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useOperacion } from './comun';

export interface PartidaEscenario { descripcion: string; tipo: 'INGRESO' | 'EGRESO'; importe: number; dia: number; desde?: string | null; hasta?: string | null }
export interface Escenario { id: string; nombre: string; demoraClientes: boolean; ajusteCobranzas: string | number; ajustePagos: string | number; sueldos: boolean; impuestos: boolean; partidas: PartidaEscenario[] }

const vacia = (): PartidaEscenario => ({ descripcion: '', tipo: 'EGRESO', importe: 0, dia: 10, desde: null, hasta: null });

/** E82: alta y modificación de un escenario del flujo de fondos. */
export function EditorEscenario({ escenario, abierto, cerrar, guardado }: { escenario: Escenario | null; abierto: boolean; cerrar: () => void; guardado: (id: string | null) => void }) {
  const op = useOperacion();
  const [nombre, setNombre] = useState(escenario?.nombre ?? '');
  const [demoraClientes, setDemora] = useState(escenario?.demoraClientes ?? false);
  const [ajusteCobranzas, setAjusteCobranzas] = useState(Number(escenario?.ajusteCobranzas ?? 0));
  const [ajustePagos, setAjustePagos] = useState(Number(escenario?.ajustePagos ?? 0));
  const [sueldos, setSueldos] = useState(escenario?.sueldos ?? false);
  const [impuestos, setImpuestos] = useState(escenario?.impuestos ?? false);
  const [partidas, setPartidas] = useState<PartidaEscenario[]>(escenario?.partidas ?? []);
  const cambiar = (i: number, p: Partial<PartidaEscenario>) => setPartidas((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const guardar = async () => {
    const body = { nombre, demoraClientes, ajusteCobranzas, ajustePagos, sueldos, impuestos, partidas: partidas.map((p) => ({ ...p, desde: p.desde || null, hasta: p.hasta || null })) };
    const r = await op.ejecutar(() => api<Escenario>(escenario ? `/tesoreria/escenarios/${escenario.id}` : '/tesoreria/escenarios', { metodo: escenario ? 'PUT' : 'POST', body }), () => 'Escenario guardado');
    if (r) guardado(r.id);
  };
  const eliminar = async () => {
    if (!escenario || !window.confirm(`¿Eliminar el escenario "${escenario.nombre}"?`)) return;
    if (await op.ejecutar(() => api(`/tesoreria/escenarios/${escenario.id}`, { metodo: 'DELETE' }), () => 'Escenario eliminado')) guardado(null);
  };
  return (
    <Modal opened={abierto} onClose={cerrar} title={escenario ? 'Modificar escenario' : 'Nuevo escenario'} size="xl">
      <Stack>
        <TextInput label="Nombre" value={nombre} onChange={(e) => setNombre(e.currentTarget.value)} />
        <Checkbox label="Cobrar con la demora habitual de cada cliente" checked={demoraClientes} onChange={(e) => setDemora(e.currentTarget.checked)} />
        <Group>
          <NumberInput label="Ajuste de cobranzas %" w={180} min={-100} max={100} value={ajusteCobranzas} onChange={(v) => setAjusteCobranzas(Number(v) || 0)} />
          <NumberInput label="Ajuste de pagos a proveedores %" w={220} min={-100} max={100} value={ajustePagos} onChange={(v) => setAjustePagos(Number(v) || 0)} />
        </Group>
        <Checkbox label="Proyectar sueldos y cargas sociales (última liquidación mensual)" checked={sueldos} onChange={(e) => setSueldos(e.currentTarget.checked)} />
        <Checkbox label="Proyectar IVA e Ingresos Brutos (últimas posiciones)" checked={impuestos} onChange={(e) => setImpuestos(e.currentTarget.checked)} />
        <Text fw={600} size="sm">Partidas mensuales</Text>
        <Table>
          <Table.Thead><Table.Tr><Table.Th>Descripción</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Importe</Table.Th><Table.Th>Día</Table.Th><Table.Th>Desde</Table.Th><Table.Th>Hasta</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {partidas.map((p, i) => (
              <Table.Tr key={i}>
                <Table.Td><TextInput aria-label={`Descripción ${i + 1}`} value={p.descripcion} onChange={(e) => cambiar(i, { descripcion: e.currentTarget.value })} /></Table.Td>
                <Table.Td w={120}><Select aria-label={`Tipo ${i + 1}`} data={[{ value: 'INGRESO', label: 'Ingreso' }, { value: 'EGRESO', label: 'Egreso' }]} value={p.tipo} allowDeselect={false} onChange={(v) => cambiar(i, { tipo: (v ?? 'EGRESO') as PartidaEscenario['tipo'] })} /></Table.Td>
                <Table.Td w={140}><NumberInput aria-label={`Importe ${i + 1}`} min={0} decimalScale={2} value={p.importe} onChange={(v) => cambiar(i, { importe: Number(v) || 0 })} /></Table.Td>
                <Table.Td w={80}><NumberInput aria-label={`Día ${i + 1}`} min={1} max={28} value={p.dia} onChange={(v) => cambiar(i, { dia: Number(v) || 1 })} /></Table.Td>
                <Table.Td w={140}><TextInput aria-label={`Desde ${i + 1}`} type="month" value={p.desde ?? ''} onChange={(e) => cambiar(i, { desde: e.currentTarget.value })} /></Table.Td>
                <Table.Td w={140}><TextInput aria-label={`Hasta ${i + 1}`} type="month" value={p.hasta ?? ''} onChange={(e) => cambiar(i, { hasta: e.currentTarget.value })} /></Table.Td>
                <Table.Td w={40}><ActionIcon variant="subtle" color="red" aria-label={`Quitar partida ${i + 1}`} onClick={() => setPartidas((xs) => xs.filter((_, j) => j !== i))}>✕</ActionIcon></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group><Button variant="light" size="xs" disabled={partidas.length >= 30} onClick={() => setPartidas((xs) => [...xs, vacia()])}>Agregar partida</Button></Group>
        {op.alerta}
        <Group justify="space-between">
          <Button loading={op.enviando} disabled={!nombre.trim()} onClick={() => void guardar()}>Guardar</Button>
          {escenario && <Button variant="subtle" color="red" onClick={() => void eliminar()}>Eliminar escenario</Button>}
        </Group>
      </Stack>
    </Modal>
  );
}
