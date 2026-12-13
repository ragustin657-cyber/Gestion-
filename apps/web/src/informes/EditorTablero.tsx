import { ActionIcon, Button, Group, Modal, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { useTodasLasCuentas } from '../contabilidad/comun';
import { useOperacion } from '../tesoreria/comun';

export type TipoComponente = 'ventas' | 'margen' | 'cobranzasVencidas' | 'deudaVencida' | 'stock' | 'presupuesto' | 'ventasPorMes' | 'topClientes' | 'topArticulos' | 'disponibilidades' | 'saldoCuenta';
export interface Componente { tipo: TipoComponente; cuentaContableId?: string | null }
export interface TableroPersonal { id: string; nombre: string; predeterminado: boolean; componentes: Componente[] }

export const NOMBRES: Record<TipoComponente, string> = {
  ventas: 'Ventas', margen: 'Margen bruto', cobranzasVencidas: 'Cobranzas vencidas', deudaVencida: 'Deuda vencida', stock: 'Stock valorizado',
  presupuesto: 'Resultado contra presupuesto', ventasPorMes: 'Ventas por mes', topClientes: 'Principales clientes', topArticulos: 'Principales artículos',
  disponibilidades: 'Disponibilidades', saldoCuenta: 'Saldo de una cuenta',
};
/** El tablero de siempre (E14): no se modifica. */
export const ESTANDAR: Componente[] = (['ventas', 'margen', 'cobranzasVencidas', 'deudaVencida', 'stock', 'presupuesto', 'ventasPorMes', 'topClientes', 'topArticulos'] as TipoComponente[]).map((tipo) => ({ tipo }));

/** Mueve el componente i un lugar (−1 arriba, +1 abajo). */
export function mover<T>(xs: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const r = [...xs];
  [r[i], r[j]] = [r[j], r[i]];
  return r;
}

/** E81: editor de un tablero personal (nuevo o existente). */
export function EditorTablero({ tablero, abierto, cerrar, guardado }: { tablero: TableroPersonal | null; abierto: boolean; cerrar: () => void; guardado: (id: string | null) => void }) {
  const op = useOperacion();
  const { puede } = useAuth();
  const cuentas = useTodasLasCuentas();
  // Sin permiso no se ofrecen (el indicador volvería "Sin permiso")
  const disponibles = (Object.keys(NOMBRES) as TipoComponente[]).filter((t) => (t !== 'disponibilidades' || puede('tesoreria.ver')) && (t !== 'saldoCuenta' || puede('plancuentas.ver')));
  const [nombre, setNombre] = useState(tablero?.nombre ?? '');
  const [predeterminado, setPredeterminado] = useState(tablero?.predeterminado ?? false);
  const [comps, setComps] = useState<Componente[]>(tablero?.componentes ?? ESTANDAR);
  const [nuevo, setNuevo] = useState<TipoComponente | null>(null);
  const [cuenta, setCuenta] = useState<string | null>(null);
  const etiqueta = (c: Componente) => (c.tipo === 'saldoCuenta' ? `Saldo: ${cuentas.find((x) => x.value === c.cuentaContableId)?.label ?? ''}` : NOMBRES[c.tipo]);
  const agregar = () => {
    if (!nuevo || (nuevo === 'saldoCuenta' && !cuenta)) return;
    setComps((xs) => [...xs, nuevo === 'saldoCuenta' ? { tipo: nuevo, cuentaContableId: cuenta } : { tipo: nuevo }]);
    setNuevo(null); setCuenta(null);
  };
  const guardar = async () => {
    const r = await op.ejecutar(() => api<TableroPersonal>(tablero ? `/informes/tableros/${tablero.id}` : '/informes/tableros', { metodo: tablero ? 'PUT' : 'POST', body: { nombre, predeterminado, componentes: comps } }), () => 'Tablero guardado');
    if (r) guardado(r.id);
  };
  const eliminar = async () => {
    if (!tablero || !window.confirm(`¿Eliminar el tablero "${tablero.nombre}"?`)) return;
    if (await op.ejecutar(() => api(`/informes/tableros/${tablero.id}`, { metodo: 'DELETE' }), () => 'Tablero eliminado')) guardado(null);
  };
  return (
    <Modal opened={abierto} onClose={cerrar} title={tablero ? 'Personalizar tablero' : 'Nuevo tablero'} size="lg">
      <Stack>
        <TextInput label="Nombre" value={nombre} onChange={(e) => setNombre(e.currentTarget.value)} />
        <Switch label="Abrir este tablero al entrar" checked={predeterminado} onChange={(e) => setPredeterminado(e.currentTarget.checked)} />
        <Table>
          <Table.Tbody>
            {comps.map((c, i) => (
              <Table.Tr key={`${c.tipo}-${c.cuentaContableId ?? ''}-${i}`}>
                <Table.Td>{etiqueta(c)}</Table.Td>
                <Table.Td w={120}>
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon variant="subtle" aria-label={`Subir ${etiqueta(c)}`} onClick={() => setComps((xs) => mover(xs, i, -1))}>↑</ActionIcon>
                    <ActionIcon variant="subtle" aria-label={`Bajar ${etiqueta(c)}`} onClick={() => setComps((xs) => mover(xs, i, 1))}>↓</ActionIcon>
                    <ActionIcon variant="subtle" color="red" aria-label={`Quitar ${etiqueta(c)}`} onClick={() => setComps((xs) => xs.filter((_, j) => j !== i))}>✕</ActionIcon>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
            {!comps.length && <Table.Tr><Table.Td><Text c="dimmed" size="sm">Agregue al menos un componente</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
        </Table>
        <Group align="flex-end">
          <Select label="Agregar componente" w={240} data={disponibles.map((value) => ({ value, label: NOMBRES[value] }))} value={nuevo} onChange={(v) => setNuevo(v as TipoComponente | null)} />
          {nuevo === 'saldoCuenta' && <Select label="Cuenta" searchable w={280} data={cuentas} value={cuenta} onChange={setCuenta} />}
          <Button variant="light" disabled={!nuevo || (nuevo === 'saldoCuenta' && !cuenta) || comps.length >= 20} onClick={agregar}>Agregar</Button>
        </Group>
        {op.alerta}
        <Group justify="space-between">
          <Button loading={op.enviando} disabled={!nombre.trim() || !comps.length} onClick={() => void guardar()}>Guardar</Button>
          {tablero && <Button variant="subtle" color="red" onClick={() => void eliminar()}>Eliminar tablero</Button>}
        </Group>
      </Stack>
    </Modal>
  );
}
