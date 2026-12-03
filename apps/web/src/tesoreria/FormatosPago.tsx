import { ActionIcon, Alert, Button, Code, Group, NativeSelect, NumberInput, SegmentedControl, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ErrorApi } from '../api/cliente';
import { opcionesCuentas, useCuentasBancarias } from './comun';

type TipoCampo = 'NUM' | 'TXT' | 'IMPORTE' | 'FECHA' | 'FIJO';
export interface CampoFormato {
  dato: string; tipo: TipoCampo; largo?: number; formato?: 'AAAAMMDD' | 'DD/MM/AAAA' | 'DDMMAAAA'; decimales?: number; separadorDecimal?: '' | ',' | '.'; valor?: string;
}
export interface FormatoPago { tipo: 'ANCHO_FIJO' | 'SEPARADO'; separador: string | null; extension: 'txt' | 'csv'; cabecera: CampoFormato[]; detalle: CampoFormato[]; pie: CampoFormato[] }
type Seccion = 'cabecera' | 'detalle' | 'pie';

const DATOS_GENERALES: Record<string, [string, TipoCampo]> = {
  CUIT_EMPRESA: ['CUIT de la empresa', 'NUM'], RAZON_SOCIAL_EMPRESA: ['Razón social de la empresa', 'TXT'], CBU_ORIGEN: ['CBU de la cuenta de origen', 'NUM'],
  CUENTA_ORIGEN: ['Número de la cuenta de origen', 'TXT'], FECHA_PAGO: ['Fecha de pago', 'FECHA'], NUMERO_LOTE: ['Número de lote', 'NUM'],
  CANTIDAD: ['Cantidad de registros', 'NUM'], IMPORTE_TOTAL: ['Importe total', 'IMPORTE'], FECHA_GENERACION: ['Fecha de generación', 'FECHA'], FIJO: ['Texto fijo', 'FIJO'],
};
const DATOS_DETALLE: Record<string, [string, TipoCampo]> = {
  NUMERO_REGISTRO: ['Número de registro', 'NUM'], CUIT_PROVEEDOR: ['CUIT del proveedor', 'NUM'], RAZON_SOCIAL_PROVEEDOR: ['Razón social del proveedor', 'TXT'],
  CBU_PROVEEDOR: ['CBU del proveedor', 'NUM'], ALIAS_PROVEEDOR: ['Alias del proveedor', 'TXT'], IMPORTE: ['Importe', 'IMPORTE'], NUMERO_OP: ['Número de orden de pago', 'NUM'],
  REFERENCIA: ['Referencia (0001-00000123)', 'TXT'], FECHA_PAGO: ['Fecha de pago', 'FECHA'], EMAIL_PROVEEDOR: ['Email del proveedor', 'TXT'], FIJO: ['Texto fijo', 'FIJO'],
};
const DATOS: Record<Seccion, Record<string, [string, TipoCampo]>> = { cabecera: DATOS_GENERALES, detalle: DATOS_DETALLE, pie: DATOS_GENERALES };
const DE_SECCION: Record<Seccion, string> = { cabecera: 'de la cabecera', detalle: 'del detalle', pie: 'del pie' };
const A_SECCION: Record<Seccion, string> = { cabecera: 'a la cabecera', detalle: 'al detalle', pie: 'al pie' };
const TITULO_SECCION: Record<Seccion, string> = { cabecera: 'Cabecera (una línea, opcional)', detalle: 'Detalle (una línea por orden)', pie: 'Pie (una línea, opcional)' };
const TIPOS: { value: TipoCampo; label: string }[] = [
  { value: 'NUM', label: 'Número' }, { value: 'TXT', label: 'Texto' }, { value: 'IMPORTE', label: 'Importe' }, { value: 'FECHA', label: 'Fecha' }, { value: 'FIJO', label: 'Fijo' },
];
const VACIO: FormatoPago = { tipo: 'ANCHO_FIJO', separador: null, extension: 'txt', cabecera: [], detalle: [{ dato: 'CBU_PROVEEDOR', tipo: 'NUM', largo: 22 }], pie: [] };

/** Editor del formato de una cuenta: tipo, separador, extensión y las tres secciones de campos (E65). */
export function EditorFormatoPago({ cuentaId, inicial, alGuardar }: { cuentaId: string; inicial: FormatoPago | null; alGuardar?: () => void }) {
  const [f, setF] = useState<FormatoPago>(inicial ?? VACIO);
  const [previa, setPrevia] = useState<{ texto: string; advertencias: string[] } | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const fijo = f.tipo === 'ANCHO_FIJO';

  const cambiar = (s: Seccion, i: number, c: Partial<CampoFormato>) => setF((x) => ({ ...x, [s]: x[s].map((v, j) => (j === i ? { ...v, ...c } : v)) }));
  const mover = (s: Seccion, i: number, d: -1 | 1) =>
    setF((x) => {
      const l = [...x[s]];
      [l[i], l[i + d]] = [l[i + d], l[i]];
      return { ...x, [s]: l };
    });
  const quitar = (s: Seccion, i: number) => setF((x) => ({ ...x, [s]: x[s].filter((_, j) => j !== i) }));
  const agregar = (s: Seccion) => setF((x) => ({ ...x, [s]: [...x[s], s === 'detalle' ? { dato: 'NUMERO_REGISTRO', tipo: 'NUM', largo: 6 } : { dato: 'CANTIDAD', tipo: 'NUM', largo: 6 }] }));
  const cuerpo = (): FormatoPago => ({ ...f, separador: fijo ? null : (f.separador ?? ';') });
  const ejecutar = async (accion: () => Promise<void>) => {
    setError('');
    try {
      await accion();
    } catch (e) {
      setError(e instanceof ErrorApi ? e.mensaje : 'Error');
    }
  };

  const tabla = (s: Seccion) => (
    <Stack gap={4}>
      <Title order={6}>{TITULO_SECCION[s]}</Title>
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Dato</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Largo</Table.Th><Table.Th>Opciones</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {f[s].map((c, i) => (
            <Table.Tr key={i}>
              <Table.Td>
                <NativeSelect aria-label={`Dato ${DE_SECCION[s]} ${i + 1}`} value={c.dato}
                  data={Object.entries(DATOS[s]).map(([value, [label]]) => ({ value, label }))}
                  onChange={(e) => cambiar(s, i, { dato: e.currentTarget.value, tipo: DATOS[s][e.currentTarget.value][1] })} />
              </Table.Td>
              <Table.Td>
                <NativeSelect aria-label={`Tipo ${i + 1}`} value={c.tipo} data={TIPOS} onChange={(e) => cambiar(s, i, { tipo: e.currentTarget.value as TipoCampo })} />
              </Table.Td>
              <Table.Td>
                <NumberInput aria-label={`Largo ${i + 1}`} w={80} min={1} allowDecimal={false} value={c.largo ?? ''} placeholder={fijo ? '' : 'libre'}
                  onChange={(v) => cambiar(s, i, { largo: typeof v === 'number' ? v : undefined })} />
              </Table.Td>
              <Table.Td>
                {c.tipo === 'FECHA' && (
                  <NativeSelect aria-label={`Formato de fecha ${i + 1}`} value={c.formato ?? 'AAAAMMDD'} data={['AAAAMMDD', 'DDMMAAAA', 'DD/MM/AAAA']}
                    onChange={(e) => cambiar(s, i, { formato: e.currentTarget.value as CampoFormato['formato'] })} />
                )}
                {c.tipo === 'IMPORTE' && (
                  <Group gap={4} wrap="nowrap">
                    <NumberInput aria-label={`Decimales ${i + 1}`} w={70} min={0} max={4} value={c.decimales ?? 2} onChange={(v) => cambiar(s, i, { decimales: typeof v === 'number' ? v : 2 })} />
                    <NativeSelect aria-label={`Separador decimal ${i + 1}`} value={c.separadorDecimal ?? (fijo ? '' : ',')}
                      data={[{ value: '', label: 'Sin separador' }, { value: ',', label: 'Coma' }, { value: '.', label: 'Punto' }]}
                      onChange={(e) => cambiar(s, i, { separadorDecimal: e.currentTarget.value as CampoFormato['separadorDecimal'] })} />
                  </Group>
                )}
                {c.tipo === 'FIJO' && <TextInput aria-label={`Valor fijo ${i + 1}`} value={c.valor ?? ''} onChange={(e) => cambiar(s, i, { valor: e.currentTarget.value })} />}
              </Table.Td>
              <Table.Td>
                <Group gap={2} wrap="nowrap">
                  <ActionIcon variant="subtle" aria-label={`Subir campo ${i + 1} ${DE_SECCION[s]}`} disabled={i === 0} onClick={() => mover(s, i, -1)}>↑</ActionIcon>
                  <ActionIcon variant="subtle" aria-label={`Bajar campo ${i + 1} ${DE_SECCION[s]}`} disabled={i === f[s].length - 1} onClick={() => mover(s, i, 1)}>↓</ActionIcon>
                  <ActionIcon variant="subtle" color="red" aria-label={`Quitar campo ${i + 1} ${DE_SECCION[s]}`} onClick={() => quitar(s, i)}>✕</ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Group><Button size="xs" variant="light" onClick={() => agregar(s)} aria-label={`Agregar campo ${A_SECCION[s]}`}>Agregar campo</Button></Group>
    </Stack>
  );

  return (
    <Stack>
      <Group align="flex-end">
        <SegmentedControl value={f.tipo} onChange={(v) => setF((x) => ({ ...x, tipo: v as FormatoPago['tipo'], separador: v === 'SEPARADO' ? (x.separador ?? ';') : null }))}
          data={[{ value: 'ANCHO_FIJO', label: 'Ancho fijo' }, { value: 'SEPARADO', label: 'Separado' }]} />
        {!fijo && (
          <NativeSelect label="Separador" value={f.separador ?? ';'} onChange={(e) => setF((x) => ({ ...x, separador: e.currentTarget.value }))}
            data={[{ value: ';', label: 'Punto y coma (;)' }, { value: ',', label: 'Coma (,)' }, { value: '|', label: 'Barra (|)' }, { value: '\t', label: 'Tabulador' }]} />
        )}
        <NativeSelect label="Extensión" value={f.extension} onChange={(e) => setF((x) => ({ ...x, extension: e.currentTarget.value as FormatoPago['extension'] }))} data={['txt', 'csv']} />
        <Button variant="default" onClick={() => ejecutar(async () => setF(await api<FormatoPago>('/tesoreria/formatos-pago/ejemplo')))}>Cargar ejemplo genérico</Button>
      </Group>
      {tabla('cabecera')}
      {tabla('detalle')}
      {tabla('pie')}
      {error && <Alert color="red">{error}</Alert>}
      <Group>
        <Button variant="default" onClick={() => ejecutar(async () => setPrevia(await api('/tesoreria/formatos-pago/vista-previa', { metodo: 'POST', body: cuerpo() })))}>Vista previa</Button>
        <Button loading={guardando} onClick={() => ejecutar(async () => {
          setGuardando(true);
          try {
            await api(`/tesoreria/formatos-pago/${cuentaId}`, { metodo: 'PUT', body: cuerpo() });
            notifications.show({ color: 'green', message: 'Formato guardado' });
            alGuardar?.();
          } finally {
            setGuardando(false);
          }
        })}>Guardar formato</Button>
      </Group>
      {previa && (
        <Stack gap={4}>
          <Text size="sm" c="dimmed">Vista previa con dos órdenes de ejemplo:</Text>
          <Code block>{previa.texto.replace(/\r\n/g, '\n')}</Code>
          {previa.advertencias.map((a) => <Alert key={a} color="yellow">{a}</Alert>)}
        </Stack>
      )}
    </Stack>
  );
}

/** Pestaña de Maestros › Bancos y cajas: formato del archivo de pagos de cada cuenta bancaria (E65). */
export function FormatosPago() {
  const qc = useQueryClient();
  const cuentas = useCuentasBancarias();
  const formatos = useQuery({ queryKey: ['/tesoreria/formatos-pago'], queryFn: () => api<{ cuentaBancariaId: string; formato: FormatoPago }[]>('/tesoreria/formatos-pago') });
  const [cuentaId, setCuentaId] = useState<string | null>(null);
  const actual = formatos.data?.find((f) => f.cuentaBancariaId === cuentaId)?.formato ?? null;
  return (
    <Stack>
      <Alert color="yellow">El ejemplo genérico no es el formato de ningún banco: ajústelo al diseño de registro que entrega su banco antes de usarlo.</Alert>
      <Select label="Cuenta bancaria" w={340} data={opcionesCuentas(cuentas)} value={cuentaId} onChange={setCuentaId} />
      {cuentaId && <Text size="sm" c="dimmed">{actual ? 'La cuenta ya tiene formato: al guardar se reemplaza.' : 'La cuenta todavía no tiene formato.'}</Text>}
      {cuentaId && formatos.isSuccess && (
        <EditorFormatoPago key={cuentaId} cuentaId={cuentaId} inicial={actual} alGuardar={() => void qc.invalidateQueries({ queryKey: ['/tesoreria/formatos-pago'] })} />
      )}
    </Stack>
  );
}
