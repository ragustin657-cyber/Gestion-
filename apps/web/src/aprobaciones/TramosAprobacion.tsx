import { ActionIcon, Alert, Button, Group, Loader, MultiSelect, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowDown, IconArrowUp, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ErrorApi } from '../api/cliente';
import { useOpciones } from '../abm/opciones';
import { formatoMoneda } from '../compras/formato';

interface Nivel { nombre: string; rolIds: string[] }
interface Tramo { desde: string; niveles: Nivel[] }

const nivelVacio = (): Nivel => ({ nombre: '', rolIds: [] });

/** Monto escrito como en Argentina (puntos de miles, coma decimal) → número; null si está vacío o no es un monto. */
export function leerMonto(texto: string): number | null {
  const t = texto.trim().replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}
/** El monto del servidor ("1000000.5") en el formato en que se edita ("1000000,5"). */
const aTexto = (desde: string) => desde.replace('.', ',');

/** Ayuda según el primer tramo: qué se aprueba solo y qué pide firmas. */
function ayuda(tramos: Tramo[]): string {
  const desdes = tramos.map((t) => leerMonto(t.desde)).filter((d): d is number => d !== null);
  if (!tramos.length) return 'Sin tramos, todas las órdenes requieren una firma.';
  const primero = desdes.length ? Math.min(...desdes) : 0;
  const firman = 'firman los niveles del tramo que corresponda, en orden.';
  return primero > 0
    ? `Las órdenes de hasta ${formatoMoneda(primero)} se aprueban solas. Arriba, ${firman}`
    : `Todas las órdenes requieren firma: ${firman}`;
}

/** E68: tramos de aprobación por monto, cada uno con sus niveles de firma en orden. */
export function TramosAprobacion({ ruta }: { ruta: string }) {
  const qc = useQueryClient();
  const roles = useOpciones<{ id: string; nombre: string }>('/roles', (r) => ({ value: r.id, label: r.nombre }));
  const q = useQuery({ queryKey: [ruta], queryFn: () => api<{ tramos: Tramo[] }>(ruta) });
  const [tramos, setTramos] = useState<Tramo[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (q.data) setTramos(q.data.tramos.map((t) => ({ ...t, desde: aTexto(t.desde) })));
  }, [q.data]);

  const cambiarTramo = (i: number, t: Partial<Tramo>) => setTramos(tramos.map((x, j) => (j === i ? { ...x, ...t } : x)));
  const cambiarNivel = (i: number, k: number, n: Partial<Nivel>) =>
    cambiarTramo(i, { niveles: tramos[i].niveles.map((x, j) => (j === k ? { ...x, ...n } : x)) });
  const mover = (i: number, k: number, d: -1 | 1) => {
    const n = [...tramos[i].niveles];
    [n[k], n[k + d]] = [n[k + d], n[k]];
    cambiarTramo(i, { niveles: n });
  };

  async function guardar() {
    setError('');
    const desdes = tramos.map((t) => leerMonto(t.desde));
    const mal = desdes.findIndex((d) => d === null);
    if (mal >= 0) return setError(`El monto desde del tramo ${mal + 1} no es válido`);
    try {
      await api(ruta, { metodo: 'PUT', body: { tramos: tramos.map((t, i) => ({ desde: desdes[i], niveles: t.niveles })) } });
      notifications.show({ color: 'green', message: 'Tramos guardados' });
      void qc.invalidateQueries({ queryKey: [ruta] });
    } catch (e) {
      setError(e instanceof ErrorApi ? e.mensaje : 'Error inesperado');
    }
  }

  if (!q.data) return <Loader size="sm" />;
  return (
    <Stack gap="sm">
      <Title order={5}>Aprobación por tramos</Title>
      <Text size="sm" c="dimmed">{ayuda(tramos)}</Text>
      {tramos.map((t, i) => (
        <Paper key={i} withBorder p="sm">
          <Group align="flex-end" mb="xs">
            <TextInput label="Desde $" inputMode="decimal" w={180} value={t.desde} onChange={(e) => cambiarTramo(i, { desde: e.currentTarget.value })} />
            <Button variant="subtle" color="red" size="xs" onClick={() => setTramos(tramos.filter((_, j) => j !== i))}>Quitar tramo</Button>
          </Group>
          <Stack gap={6}>
            {t.niveles.map((n, k) => (
              <Group key={k} align="flex-end" wrap="nowrap">
                <Text size="sm" w={20}>{k + 1}.</Text>
                <TextInput label="Nombre del nivel" w={180} value={n.nombre} onChange={(e) => cambiarNivel(i, k, { nombre: e.currentTarget.value })} />
                <MultiSelect label="Roles" w={320} data={roles} value={n.rolIds} placeholder={n.rolIds.length ? undefined : 'Cualquiera con permiso de aprobar'}
                  onChange={(v) => cambiarNivel(i, k, { rolIds: v })} />
                <ActionIcon variant="subtle" aria-label="Subir nivel" disabled={k === 0} onClick={() => mover(i, k, -1)}><IconArrowUp size={16} /></ActionIcon>
                <ActionIcon variant="subtle" aria-label="Bajar nivel" disabled={k === t.niveles.length - 1} onClick={() => mover(i, k, 1)}><IconArrowDown size={16} /></ActionIcon>
                <ActionIcon variant="subtle" color="red" aria-label="Quitar nivel" onClick={() => cambiarTramo(i, { niveles: t.niveles.filter((_, j) => j !== k) })}><IconTrash size={16} /></ActionIcon>
              </Group>
            ))}
            <Group><Button variant="light" size="xs" onClick={() => cambiarTramo(i, { niveles: [...t.niveles, nivelVacio()] })}>Agregar nivel</Button></Group>
          </Stack>
        </Paper>
      ))}
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between">
        <Button variant="light" size="xs" onClick={() => setTramos([...tramos, { desde: '', niveles: [nivelVacio()] }])}>Agregar tramo</Button>
        <Button size="xs" onClick={guardar}>Guardar tramos</Button>
      </Group>
    </Stack>
  );
}
