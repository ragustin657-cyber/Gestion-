import { Alert, Button, Checkbox, Group, Modal, Paper, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta, numero, useOperacion } from '../tesoreria/comun';
import { useEjercicios } from './comun';

type Destino = 'ABSORCION_PERDIDAS' | 'RESERVA_LEGAL' | 'RESERVA_FACULTATIVA' | 'DIVIDENDO_EFECTIVO' | 'DIVIDENDO_ACCIONES' | 'HONORARIOS_DIRECTORES';
const DESTINOS: [Destino, string][] = [
  ['ABSORCION_PERDIDAS', 'Absorción de pérdidas acumuladas'],
  ['RESERVA_LEGAL', 'Reserva legal'],
  ['RESERVA_FACULTATIVA', 'Reservas facultativas'],
  ['DIVIDENDO_EFECTIVO', 'Dividendos en efectivo'],
  ['DIVIDENDO_ACCIONES', 'Dividendos en acciones'],
  ['HONORARIOS_DIRECTORES', 'Honorarios de directores'],
];
const TITULO = Object.fromEntries(DESTINOS) as Record<Destino, string>;
interface Previa {
  ejercicio: { id: string; numero: number }; resultado: string; perdidasAcumuladas: string; absorcionSugerida: string; reservaLegalSugerida: string;
  capital: string; reservaLegalActual: string; avisos: string[];
}
interface Distribucion {
  id: string; numero: number; ejercicio: number | null; fecha: string; acta: string | null; resultado: string;
  detalle: { destino: Destino; importe: string }[]; anuladoEn: string | null; motivoAnulacion: string | null;
}
const RUTA = '/contabilidad/distribucion-resultados';
const vacios = (): Record<Destino, string> => Object.fromEntries(DESTINOS.map(([d]) => [d, ''])) as Record<Destino, string>;
const valor = (s: string) => (s.trim() === '' ? 0 : numero(s));

/** Distribución del resultado de un ejercicio cerrado según lo aprobado por la asamblea (E76). */
export function DistribucionResultadosPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const ejercicios = useEjercicios();
  const cerrados = (ejercicios.data ?? []).filter((e) => e.estado === 'CERRADO').sort((a, b) => b.numero - a.numero);
  const [ejercicioId, setEjercicioId] = useState<string | null>(null);
  useEffect(() => {
    if (!ejercicioId && cerrados.length) setEjercicioId(cerrados[0].id);
  }, [cerrados, ejercicioId]);
  const [fecha, setFecha] = useState(hoy());
  const [acta, setActa] = useState('');
  const [importes, setImportes] = useState(vacios);
  const [confirmar, setConfirmar] = useState(false);
  const previa = useQuery({
    queryKey: [`${RUTA}/previa`, ejercicioId, fecha],
    queryFn: () => api<Previa>(`${RUTA}/previa`, { query: { ejercicioId: ejercicioId!, fecha } }),
    enabled: !!ejercicioId && /^\d{4}-\d{2}-\d{2}$/.test(fecha), retry: false,
  });
  const lista = useQuery({ queryKey: [RUTA], queryFn: () => api<Distribucion[]>(RUTA) });
  const p = previa.data;
  useEffect(() => {
    if (!p) return;
    setImportes({ ...vacios(), RESERVA_LEGAL: Number(p.reservaLegalSugerida) ? p.reservaLegalSugerida : '', ABSORCION_PERDIDAS: Number(p.absorcionSugerida) ? p.absorcionSugerida : '' });
    setConfirmar(false);
  }, [p]);
  const resultado = p ? Number(p.resultado) : 0;
  const perdida = resultado < 0;
  const total = DESTINOS.reduce((s, [d]) => s + valor(importes[d]), 0);
  const invalido = DESTINOS.some(([d]) => Number.isNaN(valor(importes[d])) || valor(importes[d]) < 0);
  const remanente = resultado - total;
  const reservaMenor = !!p && valor(importes.RESERVA_LEGAL) < Number(p.reservaLegalSugerida);
  const editar = puede('contabilidad.cerrar');
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(RUTA) });
  const [anulando, setAnulando] = useState<Distribucion | null>(null);
  const [motivo, setMotivo] = useState('');
  const registrar = async () => {
    const destinos = perdida ? [] : DESTINOS.filter(([d]) => valor(importes[d]) > 0).map(([destino]) => ({ destino, importe: valor(importes[destino]) }));
    const r = await op.ejecutar(() => api<Distribucion>(RUTA, { metodo: 'POST', body: { ejercicioId, fecha, acta: acta || null, confirmarReservaMenor: confirmar, destinos } }), (d) => `Distribución ${d.numero} registrada`);
    if (r) { setActa(''); void refrescar(); }
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Distribución de resultados</Title>
      <Group mb="md" align="flex-end">
        <Select label="Ejercicio cerrado" w={200} allowDeselect={false} value={ejercicioId} onChange={setEjercicioId}
          data={cerrados.map((e) => ({ value: e.id, label: `Ejercicio ${e.numero}` }))} />
        <TextInput label="Fecha de la asamblea" type="date" value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} />
        <TextInput label="Acta" w={240} value={acta} onChange={(e) => setActa(e.currentTarget.value)} />
      </Group>
      {errorConsulta(ejercicios.error)}
      {!ejercicios.isLoading && !cerrados.length && <Text c="dimmed" size="sm">No hay ejercicios cerrados.</Text>}
      {errorConsulta(previa.error)}
      {p && (
        <Stack gap="sm" mb="lg">
          {p.avisos.map((a) => <Alert key={a} color="orange">{a}</Alert>)}
          <SimpleGrid cols={{ base: 2, sm: 3 }}>
            <Text size="sm">Resultado del ejercicio {p.ejercicio.numero}: <b>{formatoMoneda(p.resultado)}</b></Text>
            <Text size="sm">Pérdidas acumuladas: <b>{formatoMoneda(p.perdidasAcumuladas)}</b></Text>
            <Text size="sm">Capital (con ajuste): <b>{formatoMoneda(p.capital)}</b></Text>
            <Text size="sm">Reserva legal actual: <b>{formatoMoneda(p.reservaLegalActual)}</b></Text>
            <Text size="sm">Reserva legal mínima (art. 70, ley 19.550): <b>{formatoMoneda(p.reservaLegalSugerida)}</b></Text>
          </SimpleGrid>
          {perdida ? (
            <Text size="sm">La pérdida pasa entera a resultados no asignados.</Text>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              {DESTINOS.map(([d, t]) => (
                <TextInput key={d} label={t} inputMode="decimal" value={importes[d]} onChange={(e) => { const v = e.currentTarget.value; setImportes((x) => ({ ...x, [d]: v })); }} />
              ))}
            </SimpleGrid>
          )}
          {!perdida && <Text size="sm" c={remanente < 0 ? 'red' : undefined}>A resultados no asignados: <b data-testid="remanente">{formatoMoneda(remanente.toFixed(2))}</b></Text>}
          {!perdida && reservaMenor && <Checkbox label="Confirmo una reserva legal menor que la de ley" checked={confirmar} onChange={(e) => setConfirmar(e.currentTarget.checked)} />}
          {op.alerta}
          {editar && (
            <Group>
              <Button loading={op.enviando} disabled={resultado === 0 || invalido || remanente < 0 || (!perdida && reservaMenor && !confirmar)} onClick={() => void registrar()}>Registrar distribución</Button>
            </Group>
          )}
        </Stack>
      )}
      <Title order={5} mb="xs">Distribuciones registradas</Title>
      {errorConsulta(lista.error)}
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>N.º</Table.Th><Table.Th>Ejercicio</Table.Th><Table.Th>Asamblea</Table.Th><Table.Th>Acta</Table.Th><Table.Th ta="right">Resultado</Table.Th><Table.Th>Destinos</Table.Th><Table.Th>Estado</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(lista.data ?? []).map((d) => (
            <Table.Tr key={d.id}>
              <Table.Td>{d.numero}</Table.Td>
              <Table.Td>{d.ejercicio}</Table.Td>
              <Table.Td>{d.fecha}</Table.Td>
              <Table.Td>{d.acta}</Table.Td>
              <Table.Td ta="right">{formatoMoneda(d.resultado)}</Table.Td>
              <Table.Td>{d.detalle.map((x) => `${TITULO[x.destino] ?? x.destino}: ${formatoMoneda(x.importe)}`).join(' · ')}</Table.Td>
              <Table.Td>{d.anuladoEn ? `Anulada: ${d.motivoAnulacion ?? ''}` : 'Vigente'}</Table.Td>
              <Table.Td>{editar && !d.anuladoEn && <Button size="xs" color="red" variant="subtle" onClick={() => { op.setError(''); setMotivo(''); setAnulando(d); }}>Anular</Button>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!lista.isLoading && !lista.data?.length && <Text c="dimmed" size="sm" mt="xs">No hay distribuciones registradas.</Text>}
      <Modal opened={!!anulando} onClose={() => setAnulando(null)} title={`Anular la distribución ${anulando?.numero ?? ''}`}>
        <Stack>
          <Textarea label="Motivo" value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} />
          {op.alerta}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setAnulando(null)}>Cancelar</Button>
            <Button color="red" loading={op.enviando} disabled={!motivo.trim()} onClick={async () => {
              if (await op.ejecutar(() => api(`${RUTA}/${anulando!.id}/anular`, { metodo: 'POST', body: { motivo } }), () => 'Distribución anulada')) {
                setAnulando(null);
                void refrescar();
              }
            }}>Anular</Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
