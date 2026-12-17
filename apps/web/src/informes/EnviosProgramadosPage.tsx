import { Badge, Button, Group, Modal, NumberInput, Paper, Select, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { formatoFecha } from '../compras/formato';
import { errorConsulta, useOperacion } from '../tesoreria/comun';

type Informe = 'VENTAS' | 'MARGENES' | 'ANTIGUEDAD_CLIENTES' | 'ANTIGUEDAD_PROVEEDORES' | 'ROTACION' | 'RESUMENES_CUENTA';
type Frecuencia = 'DIARIA' | 'SEMANAL' | 'MENSUAL';
export interface EnvioProgramado {
  id: string; nombre: string; informe: Informe; agrupar: string | null; moneda: 'ARS' | 'HOY' | 'USD'; periodo: string; formato: 'xlsx' | 'pdf';
  frecuencia: Frecuencia; dia: number | null; destinatarios: string[]; activo: boolean; proximoEnvio: string; ultimoEnvio: string | null; ultimoError: string | null;
}

export const INFORMES: { value: Informe; label: string }[] = [
  { value: 'VENTAS', label: 'Ventas' }, { value: 'MARGENES', label: 'Márgenes' }, { value: 'ANTIGUEDAD_CLIENTES', label: 'Antigüedad de clientes' },
  { value: 'ANTIGUEDAD_PROVEEDORES', label: 'Antigüedad de proveedores' }, { value: 'ROTACION', label: 'Rotación de stock' },
  { value: 'RESUMENES_CUENTA', label: 'Resúmenes de cuenta a clientes' },
];
const PERIODOS = [{ value: 'MES_ANTERIOR', label: 'Mes anterior' }, { value: 'MES_ACTUAL', label: 'Mes en curso hasta ayer' }, { value: 'ULTIMOS_7', label: 'Últimos 7 días completos' }, { value: 'ULTIMOS_30', label: 'Últimos 30 días completos' }];
const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/** "Mensual, día 1" / "Semanal, los lunes" / "Diaria". */
export function frecuenciaTexto(e: { frecuencia: Frecuencia; dia: number | null }) {
  if (e.frecuencia === 'DIARIA') return 'Diaria';
  if (e.frecuencia === 'SEMANAL') return `Semanal, los ${DIAS_SEMANA[(e.dia ?? 1) - 1]}`;
  return `Mensual, día ${e.dia}`;
}

const vacio = { nombre: '', informe: 'VENTAS' as Informe, agrupar: 'cliente' as string | null, moneda: 'ARS', periodo: 'MES_ANTERIOR', formato: 'xlsx', frecuencia: 'MENSUAL' as Frecuencia, dia: 1 as number | null, destinatarios: '', activo: true };

/** E80: envíos programados de informes por mail. */
export function EnviosProgramadosPage() {
  const qc = useQueryClient();
  const op = useOperacion();
  const lista = useQuery({ queryKey: ['/informes/envios'], queryFn: () => api<EnvioProgramado[]>('/informes/envios') });
  const [editando, setEditando] = useState<string | null | undefined>(undefined);
  const [f, setF] = useState(vacio);
  const refrescar = () => void qc.invalidateQueries({ queryKey: ['/informes/envios'] });
  const abrir = (e?: EnvioProgramado) => {
    op.setError('');
    setF(e ? { ...e, destinatarios: e.destinatarios.join(', ') } : vacio);
    setEditando(e ? e.id : null);
  };
  const cuerpo = (x: typeof f) => ({
    ...x, dia: x.frecuencia === 'DIARIA' ? null : Number(x.dia), destinatarios: x.destinatarios.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean),
    agrupar: ['VENTAS', 'MARGENES'].includes(x.informe) ? x.agrupar : null, moneda: (x.moneda === 'HOY' && !['VENTAS', 'MARGENES'].includes(x.informe)) || x.informe === 'RESUMENES_CUENTA' ? 'ARS' : x.moneda,
  });
  const guardar = async () => {
    const r = await op.ejecutar(() => api(editando ? `/informes/envios/${editando}` : '/informes/envios', { metodo: editando ? 'PUT' : 'POST', body: cuerpo(f) }), () => 'Envío guardado');
    if (r) { setEditando(undefined); refrescar(); }
  };
  const activar = async (e: EnvioProgramado) => {
    if (await op.ejecutar(() => api(`/informes/envios/${e.id}`, { metodo: 'PUT', body: cuerpo({ ...e, destinatarios: e.destinatarios.join(', '), activo: !e.activo }) }), () => (e.activo ? 'Envío pausado' : 'Envío activado'))) refrescar();
  };
  const enviar = async (e: EnvioProgramado) => {
    await op.ejecutar(() => api<{ enviado: boolean; enCurso?: boolean }>(`/informes/envios/${e.id}/enviar`, { metodo: 'POST' }), (r) => (r.enCurso ? 'Envío en curso: los destinatarios reciben el aviso al terminar' : 'Informe enviado'));
    refrescar();
  };
  const eliminar = async (e: EnvioProgramado) => {
    if (!window.confirm(`¿Eliminar el envío "${e.nombre}"?`)) return;
    if (await op.ejecutar(() => api(`/informes/envios/${e.id}`, { metodo: 'DELETE' }), () => 'Envío eliminado')) refrescar();
  };
  const agrupaciones = f.informe === 'VENTAS' ? [{ value: 'cliente', label: 'Cliente' }, { value: 'articulo', label: 'Artículo' }, { value: 'mes', label: 'Mes' }] : [{ value: 'articulo', label: 'Artículo' }, { value: 'cliente', label: 'Cliente' }];
  const conVentas = f.informe === 'VENTAS' || f.informe === 'MARGENES';
  // E117: los resúmenes no tienen moneda, período ni formato (salen en PDF a cada cliente)
  const resumenes = f.informe === 'RESUMENES_CUENTA';
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Envíos programados</Title>
        <Button size="xs" onClick={() => abrir()}>Nuevo envío</Button>
      </Group>
      {editando === undefined && op.alerta}
      {errorConsulta(lista.error)}
      <Table withTableBorder striped>
        <Table.Thead><Table.Tr><Table.Th>Nombre</Table.Th><Table.Th>Informe</Table.Th><Table.Th>Frecuencia</Table.Th><Table.Th>Próximo envío</Table.Th><Table.Th>Último envío</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(lista.data ?? []).map((e) => (
            <Table.Tr key={e.id}>
              <Table.Td>{e.nombre} {!e.activo && <Badge color="gray" size="sm">Pausado</Badge>}</Table.Td>
              <Table.Td>{INFORMES.find((i) => i.value === e.informe)?.label}</Table.Td>
              <Table.Td>{frecuenciaTexto(e)}</Table.Td>
              <Table.Td>{e.activo ? formatoFecha(e.proximoEnvio) : '—'}</Table.Td>
              <Table.Td>
                {e.ultimoEnvio ? formatoFecha(e.ultimoEnvio) : '—'}
                {e.ultimoError && <Text size="xs" c="red">{e.ultimoError}</Text>}
              </Table.Td>
              <Table.Td>
                <Group gap={4} wrap="nowrap">
                  <Button size="compact-xs" variant="light" onClick={() => void enviar(e)}>Enviar ahora</Button>
                  <Button size="compact-xs" variant="subtle" onClick={() => abrir(e)}>Editar</Button>
                  <Button size="compact-xs" variant="subtle" onClick={() => void activar(e)}>{e.activo ? 'Pausar' : 'Activar'}</Button>
                  <Button size="compact-xs" variant="subtle" color="red" onClick={() => void eliminar(e)}>Eliminar</Button>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
          {lista.data && !lista.data.length && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" size="sm">No hay envíos programados</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      <Modal opened={editando !== undefined} onClose={() => setEditando(undefined)} title={editando ? 'Modificar envío' : 'Nuevo envío'}>
        <Stack>
          <TextInput label="Nombre" value={f.nombre} onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, nombre: v })); }} />
          <Select label="Informe" allowDeselect={false} data={INFORMES} value={f.informe} onChange={(v) => setF((x) => ({ ...x, informe: v as Informe, agrupar: v === 'VENTAS' ? 'cliente' : v === 'MARGENES' ? 'articulo' : null }))} />
          {conVentas && <Select label="Agrupar por" allowDeselect={false} data={agrupaciones} value={f.agrupar} onChange={(v) => setF((x) => ({ ...x, agrupar: v }))} />}
          {resumenes ? (
            <Text size="xs" c="dimmed">Manda el resumen de cuenta en PDF a cada cliente con saldo vencido y email (requiere gestionar cobranzas). Los destinatarios reciben un aviso con lo enviado y omitido.</Text>
          ) : (
            <>
              <Select label="Moneda" allowDeselect={false} value={f.moneda} onChange={(v) => setF((x) => ({ ...x, moneda: v! }))}
                data={[{ value: 'ARS', label: 'Pesos' }, ...(conVentas ? [{ value: 'HOY', label: 'Pesos de hoy' }] : []), { value: 'USD', label: 'Dólares' }]} />
              <Select label="Período" allowDeselect={false} data={PERIODOS} value={f.periodo} onChange={(v) => setF((x) => ({ ...x, periodo: v! }))} />
              <Select label="Formato" allowDeselect={false} data={[{ value: 'xlsx', label: 'Excel' }, { value: 'pdf', label: 'PDF' }]} value={f.formato} onChange={(v) => setF((x) => ({ ...x, formato: v! }))} />
            </>
          )}
          <Select label="Frecuencia" allowDeselect={false} data={[{ value: 'DIARIA', label: 'Diaria' }, { value: 'SEMANAL', label: 'Semanal' }, { value: 'MENSUAL', label: 'Mensual' }]} value={f.frecuencia}
            onChange={(v) => setF((x) => ({ ...x, frecuencia: v as Frecuencia, dia: v === 'DIARIA' ? null : 1 }))} />
          {f.frecuencia === 'SEMANAL' && <Select label="Día de la semana" allowDeselect={false} data={DIAS_SEMANA.map((d, i) => ({ value: String(i + 1), label: d }))} value={String(f.dia ?? 1)} onChange={(v) => setF((x) => ({ ...x, dia: Number(v) }))} />}
          {f.frecuencia === 'MENSUAL' && <NumberInput label="Día del mes" min={1} max={28} value={f.dia ?? 1} onChange={(v) => setF((x) => ({ ...x, dia: Number(v) }))} />}
          <TextInput label="Destinatarios" description="Separados por coma (hasta 10)" value={f.destinatarios} onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, destinatarios: v })); }} />
          <Switch label="Activo" checked={f.activo} onChange={(e) => { const v = e.currentTarget.checked; setF((x) => ({ ...x, activo: v })); }} />
          {op.alerta}
          <Group><Button loading={op.enviando} disabled={!f.nombre.trim() || !f.destinatarios.trim()} onClick={() => void guardar()}>Guardar</Button></Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
