import { Alert, Badge, Button, Checkbox, FileInput, Group, Modal, NumberInput, Paper, Select, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useState } from 'react';
import { api, consultaOpcional, ErrorApi, subirArchivo } from '../api/cliente';
import { formatoFecha, formatoMoneda } from '../compras/formato';
import { errorConsulta, useOperacion } from './comun';
import { useTarjetas } from './tarjetas-datos';

export interface FilaImportada { fila: number; lote: string | null; cupon: string; bruto: string; estado: string; cuponId: string | null }
export interface GrupoImportado { clave: string; fecha: string; referencia: string; liquidable: boolean; motivo: string | null; bruto: string; arancel: string; ivaArancel: string; neto: string; filas: FilaImportada[] }

const ESTADOS: Record<string, { texto: string; color: string }> = {
  ENCONTRADO: { texto: 'Encontrado', color: 'green' }, NO_ENCONTRADO: { texto: 'No encontrado', color: 'red' }, IMPORTE_DISTINTO: { texto: 'Importe distinto', color: 'orange' },
  YA_LIQUIDADO: { texto: 'Ya liquidado', color: 'gray' }, REPETIDO: { texto: 'Repetido', color: 'orange' },
};

/** Vista previa de la importación: una cabecera por liquidación (fecha de pago + número) y sus cupones con el resultado de la búsqueda. */
export function TablaImportacion({ grupos, elegidas, onCambiar }: { grupos: GrupoImportado[]; elegidas: string[]; onCambiar: (x: string[]) => void }) {
  return (
    <Table withTableBorder>
      <Table.Thead><Table.Tr><Table.Th w={40} /><Table.Th>Cupón</Table.Th><Table.Th>Lote</Table.Th><Table.Th ta="right">Importe</Table.Th><Table.Th>Conciliación</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {grupos.map((g) => (
          <Fragment key={g.clave}>
            <Table.Tr bg="var(--mantine-color-gray-0)">
              <Table.Td><Checkbox aria-label={`Liquidación ${g.referencia || 's/n'} del ${formatoFecha(g.fecha)}`} disabled={!g.liquidable} checked={g.liquidable && elegidas.includes(g.clave)}
                onChange={(e) => onCambiar(e.currentTarget.checked ? [...elegidas, g.clave] : elegidas.filter((x) => x !== g.clave))} /></Table.Td>
              <Table.Td colSpan={2}><Text fw={600}>{`Liquidación ${g.referencia || 's/n'} del ${formatoFecha(g.fecha)}`}</Text></Table.Td>
              <Table.Td ta="right"><Text size="sm">{`Bruto ${formatoMoneda(g.bruto)} · Neto ${formatoMoneda(g.neto)}`}</Text></Table.Td>
              <Table.Td>{g.motivo ? <Text c="red" size="sm">{g.motivo}</Text> : <Badge color="green" variant="light">Lista para liquidar</Badge>}</Table.Td>
            </Table.Tr>
            {g.filas.map((f) => (
              <Table.Tr key={f.fila}>
                <Table.Td /><Table.Td>{f.cupon}</Table.Td><Table.Td>{f.lote ?? ''}</Table.Td><Table.Td ta="right">{formatoMoneda(f.bruto)}</Table.Td>
                <Table.Td><Badge color={ESTADOS[f.estado]?.color ?? 'gray'} variant="light">{ESTADOS[f.estado]?.texto ?? f.estado}</Badge></Table.Td>
              </Table.Tr>
            ))}
          </Fragment>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** Importar el archivo de liquidación de la procesadora (E114). */
export function ImportarLiquidacionTarjetaPage() {
  const qc = useQueryClient();
  const tarjetas = useTarjetas().filter((t) => t.activa);
  const [tarjetaId, setTarjetaId] = useState<string | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [grupos, setGrupos] = useState<GrupoImportado[] | null>(null);
  const [errores, setErrores] = useState<{ fila: number; mensaje: string }[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [resultado, setResultado] = useState<{ creadas: { referencia: string; fecha: string; numero: number }[]; errores: { referencia: string; fecha: string; mensaje: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setGrupos(null); setResultado(null); }, [tarjetaId, archivo]);
  const ejecutar = async (f: () => Promise<void>) => {
    setError(''); setEnviando(true);
    try { await f(); } catch (e) { setError(e instanceof ErrorApi ? e.mensaje : 'Error inesperado'); } finally { setEnviando(false); }
  };
  const previsualizar = () => ejecutar(async () => {
    const r = await subirArchivo<{ grupos: GrupoImportado[]; errores: { fila: number; mensaje: string }[] }>('/tesoreria/liquidaciones-tarjeta/importar', { tarjetaId: tarjetaId! }, archivo!);
    setGrupos(r.grupos); setErrores(r.errores); setElegidas(r.grupos.filter((g) => g.liquidable).map((g) => g.clave)); setResultado(null);
  });
  const confirmar = () => ejecutar(async () => {
    const r = await subirArchivo<NonNullable<typeof resultado>>('/tesoreria/liquidaciones-tarjeta/importar/confirmar', { tarjetaId: tarjetaId!, grupos: JSON.stringify(elegidas) }, archivo!);
    setResultado(r); setGrupos(null);
    void qc.invalidateQueries({ queryKey: ['/tesoreria/liquidaciones-tarjeta'] });
    void qc.invalidateQueries({ queryKey: ['/tesoreria/cupones'] });
  });
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Importar liquidación de tarjeta</Title>
      <Group align="flex-end" mb="md">
        <Select label="Tarjeta" w={240} data={tarjetas.map((t) => ({ value: t.id, label: t.nombre }))} value={tarjetaId} onChange={setTarjetaId} />
        <FileInput label="Archivo de la procesadora" placeholder="CSV o Excel" w={280} accept=".csv,.txt,.xlsx" value={archivo} onChange={setArchivo} clearable />
        <Button variant="light" disabled={!tarjetaId || !archivo} loading={enviando} onClick={() => void previsualizar()}>Ver liquidaciones</Button>
      </Group>
      <Text size="xs" c="dimmed" mb="sm">El formato del archivo se configura en Maestros › Tarjetas. Cada cupón del archivo se busca entre los pendientes de la tarjeta por número, lote e importe.</Text>
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      {!!errores.length && grupos && <Alert color="yellow" mb="sm">{errores.map((e) => `Fila ${e.fila}: ${e.mensaje}`).join(' · ')}</Alert>}
      {grupos && !grupos.length && <Text c="dimmed">El archivo no tiene cupones.</Text>}
      {grupos && !!grupos.length && (
        <Stack>
          <TablaImportacion grupos={grupos} elegidas={elegidas} onCambiar={setElegidas} />
          <Group justify="flex-end"><Button disabled={!elegidas.length} loading={enviando} onClick={() => void confirmar()}>{`Crear ${elegidas.length} liquidación(es)`}</Button></Group>
        </Stack>
      )}
      {resultado && (
        <Stack mt="sm">
          {resultado.creadas.map((c) => <Alert key={`${c.fecha}|${c.referencia}`} color="green">{`Liquidación ${c.referencia || 's/n'} del ${formatoFecha(c.fecha)}: creada con el N° ${c.numero}`}</Alert>)}
          {resultado.errores.map((e) => <Alert key={`${e.fecha}|${e.referencia}`} color="red">{`Liquidación ${e.referencia || 's/n'} del ${formatoFecha(e.fecha)}: ${e.mensaje}`}</Alert>)}
        </Stack>
      )}
    </Paper>
  );
}

type Formato = Record<string, string | number | null>;
const COLUMNAS: [string, string][] = [
  ['columnaFechaPago', 'Fecha de pago *'], ['columnaReferencia', 'N° de liquidación'], ['columnaCupon', 'N° de cupón *'], ['columnaLote', 'Lote'], ['columnaBruto', 'Importe del cupón *'],
  ['columnaArancel', 'Arancel'], ['columnaIvaArancel', 'IVA del arancel'], ['columnaCostoFinanciero', 'Costo financiero'], ['columnaIvaCostoFinanciero', 'IVA del costo financiero'],
  ['columnaRetIva', 'Retención de IVA'], ['columnaRetIibb', 'Retención de IIBB'], ['columnaRetGanancias', 'Retención de Ganancias'], ['columnaPercIva', 'Percepción de IVA'],
  ['columnaPercIibb', 'Percepción de IIBB'], ['columnaNeto', 'Neto'],
];

/** Un modelo de procesadora como valores del formulario: sin el nombre y con vacío en las columnas que no usa. */
export function formatoDesdeModelo(m: Formato & { nombre?: unknown }): Formato {
  const { nombre: _nombre, ...resto } = m;
  return Object.fromEntries(Object.entries(resto).map(([k, v]) => [k, v === null ? '' : v]));
}

/** Formato del archivo de liquidación de una tarjeta, con modelos por procesadora. */
export function FormatoLiquidacionModal({ tarjetaId, onCerrar }: { tarjetaId: string | null; onCerrar: () => void }) {
  const op = useOperacion();
  const consultaModelos = useQuery({ queryKey: ['/tesoreria/tarjetas/modelos-liquidacion'], queryFn: () => api<Record<string, Formato & { nombre: string }>>('/tesoreria/tarjetas/modelos-liquidacion') });
  const modelos = consultaModelos.data ?? {};
  const actual = useQuery({ queryKey: ['/tesoreria/tarjetas/formato', tarjetaId], enabled: !!tarjetaId, queryFn: () => consultaOpcional<Formato>(`/tesoreria/tarjetas/${tarjetaId}/formato-liquidacion`) });
  const [f, setF] = useState<Formato>({});
  // E158: el formulario se inicializa una sola vez por tarjeta; si los modelos llegan después no pisan lo editado
  const [iniciada, setIniciada] = useState<string | null>(null);
  useEffect(() => {
    if (!tarjetaId) { if (iniciada) setIniciada(null); return; }
    // revisión E158: se espera la consulta en curso, así un formato del caché no le gana al recién leído
    if (!actual.isSuccess || actual.isFetching || iniciada === tarjetaId) return;
    if (actual.data && Object.keys(actual.data).length) setF(formatoDesdeModelo(actual.data));
    else if (consultaModelos.isFetched) setF(formatoDesdeModelo({ ...(consultaModelos.data?.PRISMA ?? {}) }));
    else return;
    setIniciada(tarjetaId);
  }, [actual.isSuccess, actual.isFetching, actual.data, consultaModelos.isFetched, consultaModelos.data, iniciada, tarjetaId]);
  const campo = (k: string) => String(f[k] ?? '');
  const guardar = async () => {
    const body = { ...f, filaInicio: Number(f.filaInicio ?? 2), separador: f.tipoArchivo === 'CSV' ? f.separador : null };
    if (await op.ejecutar(() => api(`/tesoreria/tarjetas/${tarjetaId}/formato-liquidacion`, { metodo: 'PUT', body }), () => 'Formato guardado')) onCerrar();
  };
  return (
    <Modal opened={!!tarjetaId} onClose={onCerrar} title="Formato del archivo de liquidación" size="lg">
      <Stack>
        <Select label="Partir de un modelo" placeholder="Elegir procesadora" data={Object.entries(modelos).map(([value, m]) => ({ value, label: m.nombre }))} value={null}
          onChange={(v) => v && setF(formatoDesdeModelo(modelos[v]))} />
        <Text size="xs" c="dimmed">Los modelos son una estimación: verifíquelos con un archivo real. Columnas por número (1, 2…) o letra (A, B…).</Text>
        <SimpleGrid cols={3}>
          <Select label="Tipo de archivo" data={['CSV', 'XLSX']} value={campo('tipoArchivo')} onChange={(v) => setF({ ...f, tipoArchivo: v })} allowDeselect={false} />
          {f.tipoArchivo === 'CSV'
            ? <Select label="Separador" data={[';', ',']} value={campo('separador')} onChange={(v) => setF({ ...f, separador: v })} />
            : <TextInput label="Hoja" value={campo('hoja')} onChange={(e) => setF({ ...f, hoja: e.currentTarget.value })} />}
          <NumberInput label="Primera fila de datos" min={1} max={100} value={Number(f.filaInicio ?? 2)} onChange={(v) => setF({ ...f, filaInicio: Number(v) })} />
          <Select label="Formato de fecha" data={['DD/MM/AAAA', 'DD-MM-AAAA', 'AAAA-MM-DD']} value={campo('formatoFecha')} onChange={(v) => setF({ ...f, formatoFecha: v })} allowDeselect={false} />
          <Select label="Separador decimal" data={[',', '.']} value={campo('separadorDecimal')} onChange={(v) => setF({ ...f, separadorDecimal: v })} allowDeselect={false} />
          <TextInput label="Jurisdicción IIBB (9xx)" value={campo('jurisdiccionIibb')} onChange={(e) => setF({ ...f, jurisdiccionIibb: e.currentTarget.value })} />
          {COLUMNAS.map(([k, etiqueta]) => <TextInput key={k} label={etiqueta} w={150} value={campo(k)} onChange={(e) => setF({ ...f, [k]: e.currentTarget.value })} />)}
        </SimpleGrid>
        {errorConsulta(actual.error)}
        {op.alerta}
        {/* E127: si no se pudo leer el formato guardado no se deja guardar (pisaría el real con el modelo) */}
        <Button onClick={() => void guardar()} loading={op.enviando} disabled={actual.isError}>Guardar formato</Button>
      </Stack>
    </Modal>
  );
}
