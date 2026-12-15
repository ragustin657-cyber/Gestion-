import { Alert, Autocomplete, Badge, Button, Checkbox, Group, Modal, NumberInput, Paper, Select, SimpleGrid, Stack, Table, Textarea, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, descargar } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { errorConsulta, useOperacion } from '../tesoreria/comun';
import { useCuentasImputables } from '../abm/opciones';
import { Clase, CLASES, CODIGOS_ARCA, Concepto, DESTINOS_DESCUENTO, TIPOS_CONCEPTO, useConceptos } from './comun';

export type Form = { id?: string; codigo: string; nombre: string; clase: Clase; tipo: string; parametros: string; orden: number; soloAfiliados: boolean; activo: boolean; destino: string; cuentaContableId: string | null; codigoArca: string; exentoGanancias: boolean; rubroExentoGanancias: string | null; noHabitualGanancias: boolean };
const vacio: Form = { codigo: '', nombre: '', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: '{ "importe": 0 }', orden: 300, soloAfiliados: false, activo: true, destino: 'OTRO', cuentaContableId: null, codigoArca: '', exentoGanancias: false, rubroExentoGanancias: null, noHabitualGanancias: false };

/** Rubros del registro 04 del F.1359 para los conceptos exentos (spec E32 §4). */
export const RUBROS_EXENTOS = [
  { value: 'ASIGNACIONES_FAMILIARES', label: 'Asignaciones familiares' }, { value: 'INTERESES_PRESTAMOS', label: 'Intereses de préstamos al empleador' },
  { value: 'INDEMNIZACIONES', label: 'Indemnizaciones' }, { value: 'CURSOS_SEMINARIOS', label: 'Cursos y seminarios' }, { value: 'INDUMENTARIA', label: 'Indumentaria y equipamiento' },
  { value: 'TIERRA_DEL_FUEGO', label: 'Tierra del Fuego (Ley 19.640)' }, { value: 'PETROLEROS_POZO', label: 'Petroleros – personal de pozo (Ley 26.176)' },
  { value: 'PODER_JUDICIAL', label: 'Poder Judicial no alcanzado (art. 82 inc. a)' },
];
export const faltaRubroExento = (f: { exentoGanancias: boolean; rubroExentoGanancias: string | null }) => f.exentoGanancias && !f.rubroExentoGanancias;

/** Cambia la clase; un descuento no puede ser exento de Ganancias (E33) ni no habitual (E102): se desmarcan y se borra el rubro. */
export const cambiarClase = (f: Form, clase: Clase): Form => (clase === 'DESCUENTO' ? { ...f, clase, exentoGanancias: false, rubroExentoGanancias: null, noHabitualGanancias: false } : { ...f, clase });

/** Retribución no habitual de Ganancias (RG 4003: se prorratea si supera el 20 % de la habitual; F.1359 aparte, E102). */
export function CampoNoHabitual({ valor, onChange }: { valor: boolean; onChange: (v: boolean) => void }) {
  return <Checkbox label="No habitual (Ganancias: se prorratea)" checked={valor} onChange={(e) => onChange(e.currentTarget.checked)} />;
}

/** Exento de Ganancias y, si lo es, el rubro del F.1359 (obligatorio). */
export function CamposExentoGanancias({ exento, rubro, onChange }: { exento: boolean; rubro: string | null; onChange: (c: { exentoGanancias: boolean; rubroExentoGanancias: string | null }) => void }) {
  return (
    <>
      <Checkbox label="Exento de Ganancias" checked={exento} onChange={(e) => onChange({ exentoGanancias: e.currentTarget.checked, rubroExentoGanancias: e.currentTarget.checked ? rubro : null })} />
      {exento && <Select label="Rubro exento (F.1359)" required data={RUBROS_EXENTOS} value={rubro} error={rubro ? undefined : 'Elija el rubro exento de Ganancias'} onChange={(x) => onChange({ exentoGanancias: true, rubroExentoGanancias: x })} />}
    </>
  );
}

/** Parámetros en una línea: "porcentaje: 11 · base: REMUNERATIVO". */
const resumenParametros = (p: Record<string, unknown>) => Object.entries(p).map(([k, v]) => `${k}: ${String(v)}`).join(' · ');

/** Código de concepto ARCA: sugerencias del Anexo I o cualquier código de 6 dígitos (vacío = el de defecto). */
export function CampoCodigoArca({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Autocomplete label="Código ARCA" placeholder="Vacío = según el tipo" value={value} data={CODIGOS_ARCA.map((c) => `${c.value} - ${c.label}`)}
      onChange={(v) => onChange(/^\d{6} - /.test(v) ? v.slice(0, 6) : v.trim())} />
  );
}

export function TablaConceptos({ conceptos, onEditar }: { conceptos: Concepto[]; onEditar?: (c: Concepto) => void }) {
  return (
    <Table withTableBorder striped highlightOnHover>
      <Table.Thead><Table.Tr><Table.Th>Código</Table.Th><Table.Th>Concepto</Table.Th><Table.Th>Clase</Table.Th><Table.Th>Código ARCA</Table.Th><Table.Th>Cálculo</Table.Th><Table.Th>Parámetros</Table.Th><Table.Th>Estado</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {conceptos.map((c) => (
          <Table.Tr key={c.id} style={{ cursor: onEditar ? 'pointer' : undefined }} onClick={() => onEditar?.(c)}>
            <Table.Td>{c.codigo}</Table.Td><Table.Td>{c.nombre}{c.soloAfiliados ? ' (solo afiliados)' : ''}</Table.Td><Table.Td>{CLASES[c.clase]}</Table.Td><Table.Td>{c.codigoArca}</Table.Td>
            <Table.Td>{TIPOS_CONCEPTO[c.tipo] ?? c.tipo}</Table.Td><Table.Td>{resumenParametros(c.parametros)}</Table.Td>
            <Table.Td>{c.activo ? <Badge color="green" variant="light">Activo</Badge> : <Badge color="gray" variant="light">Inactivo</Badge>}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

export function ConceptosPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const op = useOperacion();
  const conceptos = useConceptos();
  const avisos = useQuery({ queryKey: ['/sueldos/conceptos/avisos'], queryFn: () => api<string[]>('/sueldos/conceptos/avisos') });
  const cuentas = useCuentasImputables();
  const editable = puede('sueldos.liquidar');
  const [form, setForm] = useState<Form | null>(null);
  const editar = (c: Concepto) => setForm({ ...c, parametros: JSON.stringify(c.parametros, null, 2), destino: c.destino ?? 'OTRO', cuentaContableId: c.cuentaContableId ?? null, exentoGanancias: c.exentoGanancias ?? false, rubroExentoGanancias: c.rubroExentoGanancias ?? null, noHabitualGanancias: c.noHabitualGanancias ?? false });
  const guardar = async () => {
    if (!form) return;
    let parametros: unknown;
    try { parametros = JSON.parse(form.parametros || '{}'); } catch { op.setError('Parámetros inválidos: deben estar en formato JSON'); return; }
    const { id, codigoArca, ...resto } = form;
    const d = { ...resto, ...(codigoArca ? { codigoArca } : {}) };
    const r = await op.ejecutar(() => api(id ? `/sueldos/conceptos/${id}` : '/sueldos/conceptos', { metodo: id ? 'PUT' : 'POST', body: { ...d, parametros } }), () => 'Concepto guardado');
    if (r) { setForm(null); void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/sueldos/conceptos') }); }
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Conceptos de liquidación</Title>
        <Group gap="xs">
          <Button size="xs" variant="light" onClick={() => void op.ejecutar(() => descargar('/sueldos/lsd/conceptos', {}, 'LSD-conceptos.txt'), () => 'Archivo descargado')}>Archivo de conceptos para ARCA</Button>
          {editable && <Button size="xs" onClick={() => setForm({ ...vacio })}>Nuevo concepto</Button>}
        </Group>
      </Group>
      {(avisos.data ?? []).map((a) => <Alert key={a} color="yellow" mb="sm">{a}</Alert>)}
      {errorConsulta(conceptos.error)}
      <TablaConceptos conceptos={conceptos.data ?? []} onEditar={editable ? editar : undefined} />
      <Modal opened={!!form} onClose={() => setForm(null)} size="lg" title={form?.id ? 'Editar concepto' : 'Nuevo concepto'}>
        {form && (
          <Stack>
            <SimpleGrid cols={2}>
              <TextInput label="Código" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.currentTarget.value })} />
              <TextInput label="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.currentTarget.value })} />
              <Select label="Clase" data={Object.entries(CLASES).map(([value, label]) => ({ value, label }))} value={form.clase} onChange={(v) => setForm(cambiarClase(form, (v ?? 'REMUNERATIVO') as Clase))} />
              <Select label="Cálculo" data={Object.entries(TIPOS_CONCEPTO).map(([value, label]) => ({ value, label }))} value={form.tipo} onChange={(v) => setForm({ ...form, tipo: v ?? 'FIJO' })} />
              <CampoCodigoArca value={form.codigoArca} onChange={(v) => setForm({ ...form, codigoArca: v })} />
              <NumberInput label="Orden" value={form.orden} onChange={(v) => setForm({ ...form, orden: Number(v) || 0 })} />
              {form.clase === 'DESCUENTO' && <Select label="Destino del descuento" data={Object.entries(DESTINOS_DESCUENTO).map(([value, label]) => ({ value, label }))} value={form.destino} onChange={(v) => setForm({ ...form, destino: v ?? 'OTRO' })} />}
              {form.clase === 'DESCUENTO' && <Select label="Cuenta (vacío = según el destino)" clearable searchable data={cuentas} value={form.cuentaContableId} onChange={(v) => setForm({ ...form, cuentaContableId: v })} />}
            </SimpleGrid>
            <Textarea label="Parámetros (JSON)" autosize minRows={3} value={form.parametros} onChange={(e) => setForm({ ...form, parametros: e.currentTarget.value })} />
            {form.clase !== 'DESCUENTO' && <CamposExentoGanancias exento={form.exentoGanancias} rubro={form.rubroExentoGanancias} onChange={(c) => setForm({ ...form, ...c })} />}
            {form.clase !== 'DESCUENTO' && <CampoNoHabitual valor={form.noHabitualGanancias} onChange={(v) => setForm({ ...form, noHabitualGanancias: v })} />}
            <Checkbox label="Solo afiliados al sindicato" checked={form.soloAfiliados} onChange={(e) => setForm({ ...form, soloAfiliados: e.currentTarget.checked })} />
            <Checkbox label="Activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.currentTarget.checked })} />
            {op.alerta}
            <Group justify="flex-end"><Button onClick={guardar} loading={op.enviando} disabled={faltaRubroExento(form)}>Guardar</Button></Group>
          </Stack>
        )}
      </Modal>
    </Paper>
  );
}
