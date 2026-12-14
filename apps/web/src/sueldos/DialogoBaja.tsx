import { Badge, Button, Card, Checkbox, Group, NumberInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { formatoFecha, formatoMoneda } from '../compras/formato';
import { Agravante, CAUSAS_EGRESO, CausaEgreso, Egreso } from './comun';

/** Fecha más n días ('AAAA-MM-DD'). */
const sumarDias = (f: string, n: number) => { const d = new Date(`${f}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export interface DatosBaja { empleadoId: string; causa: CausaEgreso; fechaEgreso: string; preavisoOtorgado: boolean; descontarPreaviso?: boolean; agravantes?: Agravante[]; fechaPago: string; gratificacion?: number; mejorRemuneracion?: number }

/** Datos del egreso: causa, fechas, preaviso (despido sin causa) y gratificación (mutuo acuerdo). */
export function DialogoBaja({ empleado, onConfirmar, causaInicial = 'DESPIDO_SIN_CAUSA', inicial, textoBoton = 'Dar de baja', enviando }: {
  empleado: { id: string; legajo: number; apellido: string; nombre: string }; onConfirmar: (d: DatosBaja) => void; causaInicial?: CausaEgreso;
  inicial?: Partial<DatosBaja>; textoBoton?: string; enviando?: boolean;
}) {
  const [d, setD] = useState<DatosBaja>({ empleadoId: empleado.id, causa: causaInicial, fechaEgreso: '', preavisoOtorgado: false, fechaPago: '', ...inicial });
  const agravantes = d.agravantes ?? [];
  const tiene = (t: Agravante['tipo']) => agravantes.find((a) => a.tipo === t);
  const alternar = (a: Agravante, on: boolean) => setD({ ...d, agravantes: on ? [...agravantes.filter((x) => x.tipo !== a.tipo), a] : agravantes.filter((x) => x.tipo !== a.tipo) });
  const otros = agravantes.map((a, i) => [a, i] as const).filter(([a]) => a.tipo === 'OTRO') as (readonly [Extract<Agravante, { tipo: 'OTRO' }>, number])[];
  const cambiarOtro = (i: number, o: Partial<{ descripcion: string; importe: number }>) => setD({ ...d, agravantes: agravantes.map((a, j) => (j === i && a.tipo === 'OTRO' ? { ...a, ...o } : a)) });
  const enviar = () => {
    const { gratificacion, mejorRemuneracion, ...resto } = d;
    // Agravadas solo con despido sin causa; los otros importes con cualquier causa. Orden: agravadas y después otros
    const enviados = [...agravantes.filter((a) => a.tipo !== 'OTRO' && d.causa === 'DESPIDO_SIN_CAUSA'), ...agravantes.filter((a) => a.tipo === 'OTRO')];
    onConfirmar({ ...resto, agravantes: enviados, preavisoOtorgado: d.causa === 'DESPIDO_SIN_CAUSA' && d.preavisoOtorgado, descontarPreaviso: d.causa === 'RENUNCIA' && !!d.descontarPreaviso, ...(d.causa === 'MUTUO_ACUERDO' && gratificacion ? { gratificacion } : {}), ...(mejorRemuneracion ? { mejorRemuneracion } : {}) });
  };
  return (
    <Stack>
      <Text size="sm">Legajo {empleado.legajo} · {empleado.apellido}, {empleado.nombre}</Text>
      <Select label="Causa" data={Object.entries(CAUSAS_EGRESO).map(([value, label]) => ({ value, label }))} value={d.causa} onChange={(v) => setD({ ...d, causa: (v ?? 'RENUNCIA') as CausaEgreso })} />
      <SimpleGrid cols={2}>
        <TextInput type="date" label="Fecha de egreso" value={d.fechaEgreso} onChange={(e) => { const f = e.currentTarget.value; setD({ ...d, fechaEgreso: f, fechaPago: f ? sumarDias(f, 4) : d.fechaPago }); }} />
        <TextInput type="date" label="Fecha de pago" value={d.fechaPago} onChange={(e) => setD({ ...d, fechaPago: e.currentTarget.value })} />
      </SimpleGrid>
      {d.causa === 'DESPIDO_SIN_CAUSA' && <Checkbox label="Preaviso otorgado" checked={d.preavisoOtorgado} onChange={(e) => setD({ ...d, preavisoOtorgado: e.currentTarget.checked })} />}
      {d.causa === 'RENUNCIA' && <Checkbox label="Descontar preaviso no otorgado (15 días)" checked={!!d.descontarPreaviso} onChange={(e) => setD({ ...d, descontarPreaviso: e.currentTarget.checked })} />}
      {d.causa === 'MUTUO_ACUERDO' && <NumberInput label="Gratificación" min={0} decimalSeparator="," thousandSeparator="." decimalScale={2} value={d.gratificacion ?? ''} onChange={(v) => setD({ ...d, gratificacion: Number(v) || 0 })} />}
      <Text size="sm" fw={600}>Indemnizaciones agravadas y otros importes</Text>
      {d.causa === 'DESPIDO_SIN_CAUSA' && (
        <Stack gap={6}>
          <Checkbox label="Maternidad o matrimonio (art. 182)" description="Un año de remuneraciones (13 meses)" checked={!!tiene('MATERNIDAD_MATRIMONIO')} onChange={(e) => alternar({ tipo: 'MATERNIDAD_MATRIMONIO' }, e.currentTarget.checked)} />
          <Checkbox label="Despido discriminatorio (art. 245 bis)" checked={!!tiene('DISCRIMINATORIO')} onChange={(e) => alternar({ tipo: 'DISCRIMINATORIO', porcentaje: 50 }, e.currentTarget.checked)} />
          {tiene('DISCRIMINATORIO') && <NumberInput label="Agravamiento" description="Del 50 % al 100 % de la indemnización por antigüedad" min={50} max={100} suffix=" %" w={220}
            value={(tiene('DISCRIMINATORIO') as Extract<Agravante, { tipo: 'DISCRIMINATORIO' }>).porcentaje} onChange={(v) => alternar({ tipo: 'DISCRIMINATORIO', porcentaje: Number(v) || 0 }, true)} />}
        </Stack>
      )}
      {otros.map(([a, i]) => (
        <Group key={i} align="flex-end" grow>
          <TextInput label="Descripción" placeholder="Multa, acuerdo, sentencia…" value={a.descripcion} onChange={(e) => cambiarOtro(i, { descripcion: e.currentTarget.value })} />
          <NumberInput label="Importe" min={0} decimalSeparator="," thousandSeparator="." decimalScale={2} value={a.importe || ''} onChange={(v) => cambiarOtro(i, { importe: Number(v) || 0 })} />
          <Button variant="subtle" color="red" style={{ flexGrow: 0 }} onClick={() => setD({ ...d, agravantes: agravantes.filter((_, j) => j !== i) })}>Quitar</Button>
        </Group>
      ))}
      <Group><Button size="compact-xs" variant="light" onClick={() => setD({ ...d, agravantes: [...agravantes, { tipo: 'OTRO', descripcion: '', importe: 0 }] })}>Agregar otro importe</Button>{otros.length > 0 && <Text size="xs" c="dimmed">No remunerativos, gravados en Ganancias</Text>}</Group>
      <NumberInput label="Mejor remuneración (opcional, reemplaza la calculada)" min={0} decimalSeparator="," thousandSeparator="." decimalScale={2} value={d.mejorRemuneracion ?? ''} onChange={(v) => setD({ ...d, mejorRemuneracion: Number(v) || undefined })} />
      <Group justify="flex-end"><Button color="red" onClick={enviar} disabled={!d.fechaEgreso || !d.fechaPago} loading={enviando}>{textoBoton}</Button></Group>
    </Stack>
  );
}

/** Resumen del egreso en la liquidación final. */
export function TarjetaEgreso({ egreso, onEditar, onCertificado }: { egreso: Egreso; onEditar?: () => void; onCertificado?: () => void }) {
  return (
    <Card withBorder padding="sm" mb="md">
      <Group justify="space-between">
        <Group gap="lg">
          <div><Text size="xs" c="dimmed">Causa</Text><Text fw={600}>{CAUSAS_EGRESO[egreso.causa]}</Text></div>
          <div><Text size="xs" c="dimmed">Egreso</Text><Text fw={600}>{formatoFecha(egreso.fechaEgreso)}</Text></div>
          {egreso.causa === 'DESPIDO_SIN_CAUSA' && <Badge variant="light" color={egreso.preavisoOtorgado ? 'green' : 'orange'}>{egreso.preavisoOtorgado ? 'Con preaviso' : 'Sin preaviso'}</Badge>}
          {(egreso.agravantes ?? []).map((a, i) => (
            <Badge key={i} variant="light" color="grape">{a.tipo === 'MATERNIDAD_MATRIMONIO' ? 'Art. 182' : a.tipo === 'DISCRIMINATORIO' ? `Discriminatorio ${a.porcentaje} %` : a.descripcion}</Badge>
          ))}
          {egreso.causa === 'RENUNCIA' && egreso.descontarPreaviso && <Badge variant="light" color="orange">Descuenta preaviso</Badge>}
          {Number(egreso.gratificacion) > 0 && <div><Text size="xs" c="dimmed">Gratificación</Text><Text fw={600}>{formatoMoneda(egreso.gratificacion)}</Text></div>}
          {egreso.mejorRemuneracion && <div><Text size="xs" c="dimmed">Mejor remuneración (manual)</Text><Text fw={600}>{formatoMoneda(egreso.mejorRemuneracion)}</Text></div>}
        </Group>
        <Group gap="xs">
          {onCertificado && <Button size="xs" variant="light" onClick={onCertificado}>Certificado de trabajo</Button>}
          {onEditar && <Button size="xs" variant="light" onClick={onEditar}>Editar egreso</Button>}
        </Group>
      </Group>
    </Card>
  );
}
