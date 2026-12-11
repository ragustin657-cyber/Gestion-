import { Button, Checkbox, Group, Paper, ScrollArea, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, descargar } from '../api/cliente';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta } from '../tesoreria/comun';

interface Fila { codigo: string; nombre: string; nivel: number; importe: string; importeAnterior?: string }
interface Bloque { total: string; filas: Fila[] }

function TablaBloque({ titulo, b, comparativo, anterior }: { titulo: string; b: Bloque; comparativo: boolean; anterior?: string }) {
  return (
    <Table withTableBorder mb="sm">
      <Table.Thead><Table.Tr><Table.Th>{titulo}</Table.Th><Table.Th ta="right" w={160}>Actual</Table.Th>{comparativo && <Table.Th ta="right" w={160}>Anterior</Table.Th>}</Table.Tr></Table.Thead>
      <Table.Tbody>
        {b.filas.map((f) => (
          <Table.Tr key={f.codigo}><Table.Td><Text size="sm" pl={(f.nivel - 1) * 12} fw={f.nivel <= 2 ? 700 : 400}>{f.codigo} {f.nombre}</Text></Table.Td>
            <Table.Td ta="right">{formatoMoneda(f.importe)}</Table.Td>{comparativo && <Table.Td ta="right">{formatoMoneda(f.importeAnterior ?? '0')}</Table.Td>}</Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot><Table.Tr><Table.Th>Total {titulo.toLowerCase()}</Table.Th><Table.Th ta="right">{formatoMoneda(b.total)}</Table.Th>{comparativo && <Table.Th ta="right">{formatoMoneda(anterior ?? '0')}</Table.Th>}</Table.Tr></Table.Tfoot>
    </Table>
  );
}

interface Situacion {
  fecha: string; activo: Bloque; pasivo: Bloque; patrimonioNeto: Bloque; resultadoEnCurso: string | null; control: string;
  comparativo: { fecha: string; activo: string; pasivo: string; patrimonioNeto: string; coeficiente?: string } | null;
}

export function SituacionPage() {
  const [fecha, setFecha] = useState(hoy());
  const [nivel, setNivel] = useState<string | null>('3');
  const [reexpresado, setReexpresado] = useState(false);
  const query = { fecha, nivel: nivel ?? undefined, comparativoReexpresado: reexpresado ? 'true' : undefined };
  const q = useQuery({ queryKey: ['/contabilidad/estados/situacion', query], queryFn: () => api<Situacion>('/contabilidad/estados/situacion', { query }), enabled: !!fecha });
  const s = q.data;
  const comp = !!s?.comparativo;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Estado de situación patrimonial</Title>
        <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/contabilidad/estados/situacion', { ...query, formato: 'pdf' }, 'estado-situacion.pdf')}>PDF</Button>
      </Group>
      <Group mb="md"><TextInput label="Al" type="date" value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} /><Select label="Nivel" w={100} value={nivel} onChange={setNivel} data={['1', '2', '3', '4', '5']} />
        <Checkbox label="Comparativo reexpresado" checked={reexpresado} onChange={(e) => setReexpresado(e.currentTarget.checked)} mb={8} /></Group>
      {errorConsulta(q.error)}
      {s && (
        <Stack gap={0}>
          {comp && <Text size="sm" c="dimmed" mb="xs">Comparativo al {formatoFecha(s.comparativo!.fecha)}{s.comparativo!.coeficiente && ` reexpresado (coeficiente ${s.comparativo!.coeficiente.replace('.', ',')})`}</Text>}
          <TablaBloque titulo="Activo" b={s.activo} comparativo={comp} anterior={s.comparativo?.activo} />
          <TablaBloque titulo="Pasivo" b={s.pasivo} comparativo={comp} anterior={s.comparativo?.pasivo} />
          <TablaBloque titulo="Patrimonio neto" b={s.patrimonioNeto} comparativo={comp} anterior={s.comparativo?.patrimonioNeto} />
          {s.resultadoEnCurso && <Text size="sm">Incluye el resultado del ejercicio en curso: <b>{formatoMoneda(s.resultadoEnCurso)}</b></Text>}
          <Text fw={700} mt="sm">Pasivo + patrimonio neto: {formatoMoneda(Number(s.pasivo.total) + Number(s.patrimonioNeto.total))}</Text>
          <Text size="sm" c={s.control === '0' ? 'green' : 'red'} data-testid="control-balance">Control (activo − pasivo − PN): {formatoMoneda(s.control)}</Text>
        </Stack>
      )}
    </Paper>
  );
}

interface Resultados { positivos: Bloque; negativos: Bloque; resultado: string; comparativo: { positivos: Bloque; negativos: Bloque; resultado: string; coeficiente?: string } | null }

export function ResultadosPage() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [nivel, setNivel] = useState<string | null>('3');
  const [reexpresado, setReexpresado] = useState(false);
  const query = { desde: desde || undefined, hasta: hasta || undefined, nivel: nivel ?? undefined, comparativoReexpresado: reexpresado ? 'true' : undefined };
  const q = useQuery({ queryKey: ['/contabilidad/estados/resultados', query], queryFn: () => api<Resultados>('/contabilidad/estados/resultados', { query }) });
  const r = q.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Estado de resultados</Title>
        <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/contabilidad/estados/resultados', { ...query, formato: 'pdf' }, 'estado-resultados.pdf')}>PDF</Button>
      </Group>
      <Group mb="md"><TextInput label="Desde" type="date" value={desde} onChange={(e) => setDesde(e.currentTarget.value)} /><TextInput label="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.currentTarget.value)} />
        <Select label="Nivel" w={100} value={nivel} onChange={setNivel} data={['1', '2', '3', '4', '5']} />
        <Checkbox label="Comparativo reexpresado" checked={reexpresado} onChange={(e) => setReexpresado(e.currentTarget.checked)} mb={8} /></Group>
      <Text size="xs" c="dimmed" mb="sm">Sin fechas: el ejercicio en curso. Los importes incluyen los ajustes por inflación registrados.</Text>
      {errorConsulta(q.error)}
      {r && (
        <Stack gap={0}>
          <TablaBloque titulo="Resultados positivos" b={r.positivos} comparativo={false} />
          <TablaBloque titulo="Resultados negativos" b={r.negativos} comparativo={false} />
          <Text fw={700} size="lg" data-testid="resultado-periodo">Resultado del período: {formatoMoneda(r.resultado)}</Text>
          {r.comparativo && <Text size="sm" c="dimmed">Ejercicio anterior, mismo período{r.comparativo.coeficiente ? ' (reexpresado)' : ''}: {formatoMoneda(r.comparativo.resultado)}</Text>}
        </Stack>
      )}
    </Paper>
  );
}

interface EvolucionPn {
  desde: string; hasta: string; control: string;
  columnas: { clave: string; codigo: string | null; nombre: string }[];
  filas: { concepto: string; importes: Record<string, string>; total: string }[];
}

/** Estado de evolución del patrimonio neto: una columna por cuenta de PN más el resultado del ejercicio. */
export function EvolucionPnPage() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const query = { desde: desde || undefined, hasta: hasta || undefined };
  const q = useQuery({ queryKey: ['/contabilidad/estados/evolucion-pn', query], queryFn: () => api<EvolucionPn>('/contabilidad/estados/evolucion-pn', { query }) });
  const e = q.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Estado de evolución del patrimonio neto</Title>
        <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/contabilidad/estados/evolucion-pn', { ...query, formato: 'pdf' }, 'evolucion-patrimonio-neto.pdf')}>PDF</Button>
      </Group>
      <Group mb="md"><TextInput label="Desde" type="date" value={desde} onChange={(ev) => setDesde(ev.currentTarget.value)} /><TextInput label="Hasta" type="date" value={hasta} onChange={(ev) => setHasta(ev.currentTarget.value)} /></Group>
      <Text size="xs" c="dimmed" mb="sm">Sin fechas: el ejercicio en curso. Cada asiento que mueve el patrimonio neto se muestra en su propio renglón.</Text>
      {errorConsulta(q.error)}
      {e && (
        <Stack gap="xs">
          <ScrollArea>
            <Table withTableBorder miw={300 + 160 * (e.columnas.length + 1)}>
              <Table.Thead><Table.Tr><Table.Th>Concepto</Table.Th>{e.columnas.map((c) => <Table.Th key={c.clave} ta="right">{c.codigo ? `${c.codigo} ${c.nombre}` : c.nombre}</Table.Th>)}<Table.Th ta="right">Total</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {e.filas.map((f, i) => {
                  const ultima = i === e.filas.length - 1;
                  return (
                    <Table.Tr key={i} fw={i === 0 || ultima ? 700 : undefined}>
                      <Table.Td>{f.concepto}</Table.Td>
                      {e.columnas.map((c) => <Table.Td key={c.clave} ta="right">{formatoMoneda(f.importes[c.clave] ?? '0')}</Table.Td>)}
                      <Table.Td ta="right" data-testid={ultima ? 'pn-total-cierre' : undefined}>{formatoMoneda(f.total)}</Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </ScrollArea>
          <Text size="sm" c={e.control === '0' ? 'green' : 'red'} data-testid="control-pn">Control contra la situación patrimonial: {formatoMoneda(e.control)}</Text>
        </Stack>
      )}
    </Paper>
  );
}

interface Actividad { total: string; filas: { codigo: string; nombre: string; importe: string }[] }
interface Flujo { efectivoInicio: string; operativas: Actividad; inversion: Actividad; financiacion: Actividad; variacion: string; efectivoCierre: string; control: string }

function TablaActividad({ titulo, a }: { titulo: string; a: Actividad }) {
  return (
    <Table withTableBorder mb="sm">
      <Table.Thead><Table.Tr><Table.Th>{titulo}</Table.Th><Table.Th ta="right" w={180}>Importe</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {a.filas.map((f) => <Table.Tr key={f.codigo}><Table.Td>{f.codigo} {f.nombre}</Table.Td><Table.Td ta="right">{formatoMoneda(f.importe)}</Table.Td></Table.Tr>)}
        {!a.filas.length && <Table.Tr><Table.Td colSpan={2}><Text size="sm" c="dimmed">Sin movimientos</Text></Table.Td></Table.Tr>}
      </Table.Tbody>
      <Table.Tfoot><Table.Tr><Table.Th>Flujo neto de {titulo.toLowerCase()}</Table.Th><Table.Th ta="right">{formatoMoneda(a.total)}</Table.Th></Table.Tr></Table.Tfoot>
    </Table>
  );
}

/** Estado de flujo de efectivo (método directo por contrapartida). */
export function FlujoEfectivoPage() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [rubro, setRubro] = useState('1.1.01');
  const query = { desde: desde || undefined, hasta: hasta || undefined, rubroEfectivo: rubro.trim() || undefined };
  const q = useQuery({ queryKey: ['/contabilidad/estados/flujo-efectivo', query], queryFn: () => api<Flujo>('/contabilidad/estados/flujo-efectivo', { query }) });
  const f = q.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Estado de flujo de efectivo</Title>
        <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/contabilidad/estados/flujo-efectivo', { ...query, formato: 'pdf' }, 'flujo-de-efectivo.pdf')}>PDF</Button>
      </Group>
      <Group mb="md"><TextInput label="Desde" type="date" value={desde} onChange={(e) => setDesde(e.currentTarget.value)} /><TextInput label="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.currentTarget.value)} />
        <TextInput label="Rubro de efectivo" w={140} value={rubro} onChange={(e) => setRubro(e.currentTarget.value)} /></Group>
      <Text size="xs" c="dimmed" mb="sm">Método directo: cada movimiento de efectivo se asigna a sus cuentas de contrapartida. Inversión: activo no corriente (1.2); financiación: patrimonio neto y pasivo no corriente (2.2).</Text>
      {errorConsulta(q.error)}
      {f && (
        <Stack gap={0}>
          <Text fw={700} mb="xs">Efectivo al inicio: {formatoMoneda(f.efectivoInicio)}</Text>
          <TablaActividad titulo="Actividades operativas" a={f.operativas} />
          <TablaActividad titulo="Actividades de inversión" a={f.inversion} />
          <TablaActividad titulo="Actividades de financiación" a={f.financiacion} />
          <Text>Variación neta del efectivo: <b>{formatoMoneda(f.variacion)}</b></Text>
          <Text fw={700} size="lg" data-testid="efectivo-cierre">Efectivo al cierre: {formatoMoneda(f.efectivoCierre)}</Text>
          <Text size="sm" c={f.control === '0' ? 'green' : 'red'}>Control (inicio + variación − cierre): {formatoMoneda(f.control)}</Text>
        </Stack>
      )}
    </Paper>
  );
}

const FUNCIONES: { clave: string; titulo: string }[] = [
  { clave: 'COSTO', titulo: 'Costo' }, { clave: 'ADMINISTRACION', titulo: 'Administración' }, { clave: 'COMERCIALIZACION', titulo: 'Comercialización' },
  { clave: 'FINANCIACION', titulo: 'Financiación' }, { clave: 'SIN_CLASIFICAR', titulo: 'Sin clasificar' },
];
interface AnexoGastos {
  filas: { codigo: string; nombre: string; importes: Record<string, string>; total: string }[];
  totales: Record<string, string>; total: string; control: string; aviso: string | null;
}

/** Anexo de gastos: cada cuenta de resultado negativo en la columna de su función (se asigna en el plan de cuentas). */
export function AnexoGastosPage() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const query = { desde: desde || undefined, hasta: hasta || undefined };
  const q = useQuery({ queryKey: ['/contabilidad/estados/anexo-gastos', query], queryFn: () => api<AnexoGastos>('/contabilidad/estados/anexo-gastos', { query }) });
  const a = q.data;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Anexo de gastos</Title>
        <Button variant="light" size="xs" leftSection={<IconDownload size={14} />} onClick={() => void descargar('/contabilidad/estados/anexo-gastos', { ...query, formato: 'pdf' }, 'anexo-de-gastos.pdf')}>PDF</Button>
      </Group>
      <Group mb="md"><TextInput label="Desde" type="date" value={desde} onChange={(e) => setDesde(e.currentTarget.value)} /><TextInput label="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.currentTarget.value)} /></Group>
      <Text size="xs" c="dimmed" mb="sm">Sin fechas: el ejercicio en curso. La función de cada cuenta se asigna en el plan de cuentas.</Text>
      {errorConsulta(q.error)}
      {a?.aviso && <Text c="orange" size="sm" mb="sm">{a.aviso}</Text>}
      {a && (
        <Stack gap="xs">
          <ScrollArea>
            <Table withTableBorder miw={900}>
              <Table.Thead><Table.Tr><Table.Th>Cuenta</Table.Th>{FUNCIONES.map((f) => <Table.Th key={f.clave} ta="right">{f.titulo}</Table.Th>)}<Table.Th ta="right">Total</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {a.filas.map((f) => (
                  <Table.Tr key={f.codigo}><Table.Td>{f.codigo} {f.nombre}</Table.Td>{FUNCIONES.map((c) => <Table.Td key={c.clave} ta="right">{f.importes[c.clave] ? formatoMoneda(f.importes[c.clave]) : ''}</Table.Td>)}<Table.Td ta="right">{formatoMoneda(f.total)}</Table.Td></Table.Tr>
                ))}
              </Table.Tbody>
              <Table.Tfoot><Table.Tr><Table.Th>Total</Table.Th>{FUNCIONES.map((c) => <Table.Th key={c.clave} ta="right">{formatoMoneda(a.totales[c.clave] ?? '0')}</Table.Th>)}<Table.Th ta="right">{formatoMoneda(a.total)}</Table.Th></Table.Tr></Table.Tfoot>
            </Table>
          </ScrollArea>
          <Text size="sm" c={a.control === '0' ? 'green' : 'red'}>Control contra el estado de resultados: {formatoMoneda(a.control)}</Text>
        </Stack>
      )}
    </Paper>
  );
}
