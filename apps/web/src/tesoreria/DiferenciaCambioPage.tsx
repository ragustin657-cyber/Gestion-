import { Alert, Button, Group, Paper, ScrollArea, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta, useOperacion } from './comun';

export interface GrupoCambio {
  cuentaContableId: string; cuenta: string; monedaCodigo: string | null; saldoMoneda: string | null; cotizacion: string | null;
  valorPesos: string | null; saldoContable: string; ajuste: string | null; aviso: string | null;
}
interface Ajuste { id: string; numero: number; fecha: string; detalle: GrupoCambio[]; anuladoEn: string | null }

/** Valuación en pesos de las cuentas y cajas en moneda extranjera, con el asiento de diferencia de cambio. */
export function DiferenciaCambioPage() {
  const [fecha, setFecha] = useState(hoy());
  const op = useOperacion();
  const vista = useQuery({ queryKey: ['/tesoreria/diferencia-cambio', fecha], queryFn: () => api<{ grupos: GrupoCambio[] }>('/tesoreria/diferencia-cambio', { query: { fecha } }), enabled: !!fecha });
  const ajustes = useQuery({ queryKey: ['/tesoreria/diferencia-cambio/ajustes'], queryFn: () => api<{ items: Ajuste[] }>('/tesoreria/diferencia-cambio/ajustes', { query: { porPagina: 50 } }) });
  const grupos = vista.data?.grupos ?? [];
  const hayAjuste = grupos.some((g) => g.ajuste !== null && Number(g.ajuste) !== 0);
  return (
    <Stack>
      <Paper withBorder p="md" radius="md">
        <Title order={3} mb="md">Diferencia de cambio de tesorería</Title>
        <Text size="sm" c="dimmed" mb="sm">Valúa las cuentas bancarias y cajas en moneda extranjera a la cotización del día y ajusta su saldo contable.</Text>
        <Group align="flex-end">
          <TextInput label="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} />
        </Group>
        {errorConsulta(vista.error)}
        <ScrollArea mt="md">
          <Table withTableBorder striped miw={800}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Cuenta contable</Table.Th><Table.Th>Moneda</Table.Th><Table.Th ta="right">Saldo en moneda</Table.Th><Table.Th ta="right">Cotización</Table.Th>
                <Table.Th ta="right">Valor en pesos</Table.Th><Table.Th ta="right">Saldo contable</Table.Th><Table.Th ta="right">Ajuste</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {grupos.map((g) => (
                <Table.Tr key={g.cuentaContableId}>
                  <Table.Td>{g.cuenta}{g.aviso && <Text size="xs" c="orange">{g.aviso}</Text>}</Table.Td>
                  <Table.Td>{g.monedaCodigo ?? '—'}</Table.Td>
                  <Table.Td ta="right">{g.saldoMoneda === null ? '—' : formatoMoneda(g.saldoMoneda, g.monedaCodigo ?? undefined)}</Table.Td>
                  <Table.Td ta="right">{g.cotizacion ?? '—'}</Table.Td>
                  <Table.Td ta="right">{g.valorPesos === null ? '—' : formatoMoneda(g.valorPesos)}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(g.saldoContable)}</Table.Td>
                  <Table.Td ta="right" c={g.ajuste && Number(g.ajuste) < 0 ? 'red' : undefined}>{g.ajuste === null ? '—' : formatoMoneda(g.ajuste)}</Table.Td>
                </Table.Tr>
              ))}
              {!grupos.length && <Table.Tr><Table.Td colSpan={7}><Text c="dimmed" size="sm" ta="center">No hay cuentas ni cajas en moneda extranjera</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table>
        </ScrollArea>
        <Group justify="flex-end" mt="md">
          <Button loading={op.enviando} disabled={!hayAjuste} onClick={() => op.ejecutar(
            () => api<{ numero: number }>('/tesoreria/diferencia-cambio', { metodo: 'POST', body: { fecha } }), (a) => `Diferencia de cambio ${a.numero} registrada`,
          )}>Generar asiento</Button>
        </Group>
        {op.alerta}
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Title order={4} mb="sm">Ajustes registrados</Title>
        {errorConsulta(ajustes.error)}
        <Table withTableBorder striped>
          <Table.Thead><Table.Tr><Table.Th>Número</Table.Th><Table.Th>Fecha</Table.Th><Table.Th ta="right">Ajuste total</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {(ajustes.data?.items ?? []).map((a) => (
              <Table.Tr key={a.id}>
                <Table.Td>{a.numero}</Table.Td><Table.Td>{formatoFecha(a.fecha)}</Table.Td>
                <Table.Td ta="right">{formatoMoneda(a.detalle.reduce((t, g) => t + Number(g.ajuste ?? 0), 0))}</Table.Td>
                <Table.Td>{a.anuladoEn ? 'Anulado' : 'Vigente'}</Table.Td>
                <Table.Td>{!a.anuladoEn && <Button size="compact-xs" variant="subtle" color="red" onClick={() => op.ejecutar(() => api(`/tesoreria/diferencia-cambio/ajustes/${a.id}/anular`, { metodo: 'POST', body: {} }), () => `Ajuste ${a.numero} anulado`)}>Anular</Button>}</Table.Td>
              </Table.Tr>
            ))}
            {!ajustes.data?.items.length && <Table.Tr><Table.Td colSpan={5}><Text c="dimmed" size="sm" ta="center">Sin ajustes</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
        </Table>
      </Paper>
      {!hayAjuste && grupos.length > 0 && <Alert color="gray">No hay diferencias de cambio para registrar a la fecha.</Alert>}
    </Stack>
  );
}
