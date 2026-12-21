import { ActionIcon, Badge, Box, Button, Group, Loader, Modal, Paper, Text, Title, Tooltip, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconChevronDown, IconChevronRight, IconPencil, IconPlus } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { FormAbm } from '../abm/FormAbm';
import type { CampoAbm } from '../abm/tipos';

interface NodoCuenta { id: string; codigo: string; nombre: string; imputable: boolean; tipo: string; activa: boolean; monetaria: boolean; cuentaAjusteId: string | null; ajusteImpositivo?: 'COMPUTABLE' | 'EXCLUIDO'; funcionGasto?: string | null; hijos: NodoCuenta[] }
type Edicion = { modo: 'alta'; padre: NodoCuenta | null } | { modo: 'editar'; cuenta: NodoCuenta } | null;

function Fila({ n, nivel, editable, abiertos, alternar, editar }: {
  n: NodoCuenta; nivel: number; editable: boolean; abiertos: Set<string>; alternar: (id: string) => void; editar: (e: Edicion) => void;
}) {
  const abierto = abiertos.has(n.id);
  return (
    <>
      <Group gap={4} wrap="nowrap" py={3} pl={nivel * 18} style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
        <Box w={22}>
          {n.hijos.length > 0 && (
            <UnstyledButton onClick={() => alternar(n.id)} aria-label={abierto ? 'Contraer' : 'Expandir'}>
              {abierto ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
            </UnstyledButton>
          )}
        </Box>
        <Text size="sm" ff="monospace" w={110} style={{ flexShrink: 0 }}>{n.codigo}</Text>
        <Text size="sm" fw={n.imputable ? 400 : 600} c={n.activa ? undefined : 'dimmed'} style={{ flex: 1 }} truncate>{n.nombre}</Text>
        {n.imputable && <Badge size="xs" variant="light" visibleFrom="xs">Imputable</Badge>}
        <Text size="xs" c="dimmed" w={90} ta="center" visibleFrom="sm" title="Clasificación para el ajuste por inflación">{n.monetaria ? 'Monetaria' : 'No monetaria'}</Text>
        {editable && (
          <Group gap={2} wrap="nowrap">
            {!n.imputable && (
              <Tooltip label="Agregar subcuenta"><ActionIcon variant="subtle" size="sm" onClick={() => editar({ modo: 'alta', padre: n })} aria-label="Agregar subcuenta"><IconPlus size={14} /></ActionIcon></Tooltip>
            )}
            <Tooltip label="Modificar"><ActionIcon variant="subtle" size="sm" onClick={() => editar({ modo: 'editar', cuenta: n })} aria-label="Modificar"><IconPencil size={14} /></ActionIcon></Tooltip>
          </Group>
        )}
      </Group>
      {abierto && n.hijos.map((h) => <Fila key={h.id} n={h} nivel={nivel + 1} editable={editable} abiertos={abiertos} alternar={alternar} editar={editar} />)}
    </>
  );
}

const TIPOS_CUENTA = [
  { value: 'ACTIVO', label: 'Activo' },
  { value: 'PASIVO', label: 'Pasivo' },
  { value: 'PATRIMONIO_NETO', label: 'Patrimonio neto' },
  { value: 'RESULTADO_POSITIVO', label: 'Resultado positivo' },
  { value: 'RESULTADO_NEGATIVO', label: 'Resultado negativo' },
];

/** E123: campos del alta; una cuenta raíz (sin padre) elige su tipo, una subcuenta lo hereda. */
export const camposAlta = (padre: NodoCuenta | null): CampoAbm[] => [
  { nombre: 'codigo', etiqueta: 'Código', tipo: 'texto', requerido: true },
  { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
  ...(padre ? [] : [{ nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select' as const, requerido: true, opciones: TIPOS_CUENTA }]),
  { nombre: 'imputable', etiqueta: 'Imputable (recibe movimientos)', tipo: 'booleano' },
];

export const valoresAlta = (padre: NodoCuenta | null) =>
  padre ? { codigo: sugerirCodigo(padre), nombre: '', imputable: true } : { codigo: '', nombre: '', tipo: '', imputable: false };

const sugerirCodigo = (p: NodoCuenta) => {
  const nivel = p.codigo.split('.').length;
  const largo = nivel >= 3 ? 3 : 2;
  const usados = p.hijos.map((h) => Number(h.codigo.split('.').pop()));
  return `${p.codigo}.${String((usados.length ? Math.max(...usados) : 0) + 1).padStart(largo, '0')}`;
};

/** Campos de la edición de una cuenta; el ajuste impositivo (E45) solo para activo y pasivo. */
export const camposCuenta = (tipo: string, opcionesAjuste: { value: string; label: string }[]): CampoAbm[] => [
  { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
  { nombre: 'imputable', etiqueta: 'Imputable', tipo: 'booleano' },
  { nombre: 'activa', etiqueta: 'Activa', tipo: 'booleano' },
  { nombre: 'monetaria', etiqueta: 'Monetaria (no se reexpresa en el ajuste por inflación)', tipo: 'booleano' },
  { nombre: 'cuentaAjusteId', etiqueta: 'Cuenta de ajuste por inflación (opcional)', tipo: 'select', opciones: opcionesAjuste },
  ...(tipo === 'ACTIVO' || tipo === 'PASIVO'
    ? [{ nombre: 'ajusteImpositivo', etiqueta: 'Ajuste por inflación impositivo', tipo: 'select' as const, requerido: true, opciones: [{ value: 'COMPUTABLE', label: 'Computable' }, { value: 'EXCLUIDO', label: 'Excluida (bienes de uso, intangibles, participaciones...)' }] }]
    : []),
  ...(tipo === 'RESULTADO_NEGATIVO'
    ? [{ nombre: 'funcionGasto', etiqueta: 'Función del gasto (anexo de gastos)', tipo: 'select' as const, opciones: [{ value: 'COSTO', label: 'Costo' }, { value: 'ADMINISTRACION', label: 'Administración' }, { value: 'COMERCIALIZACION', label: 'Comercialización' }, { value: 'FINANCIACION', label: 'Financiación' }] }]
    : []),
];

export function PlanCuentasPage() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const arbol = useQuery({ queryKey: ['/plan-cuentas'], queryFn: () => api<NodoCuenta[]>('/plan-cuentas') });
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const [edicion, setEdicion] = useState<Edicion>(null);
  const alternar = (id: string) => setAbiertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todos = (ns: NodoCuenta[]): string[] => ns.flatMap((n) => [n.id, ...todos(n.hijos)]);
  const plano = (ns: NodoCuenta[]): NodoCuenta[] => ns.flatMap((n) => [n, ...plano(n.hijos)]);
  const opcionesAjuste = plano(arbol.data ?? []).filter((c) => c.imputable && !c.monetaria).map((c) => ({ value: c.id, label: `${c.codigo} ${c.nombre}` }));

  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md">
        <Title order={3}>Plan de cuentas</Title>
        <Group gap="xs">
          <Button variant="default" size="xs" onClick={() => setAbiertos(new Set(todos(arbol.data ?? [])))}>Expandir todo</Button>
          <Button variant="default" size="xs" onClick={() => setAbiertos(new Set())}>Contraer</Button>
          {puede('plancuentas.editar') && <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setEdicion({ modo: 'alta', padre: null })}>Nueva cuenta raíz</Button>}
        </Group>
      </Group>
      {arbol.isLoading ? <Loader size="sm" /> : (arbol.data ?? []).map((n) => (
        <Fila key={n.id} n={n} nivel={0} editable={puede('plancuentas.editar')} abiertos={abiertos} alternar={alternar} editar={setEdicion} />
      ))}
      <Modal opened={!!edicion} onClose={() => setEdicion(null)} title={edicion?.modo === 'alta' ? (edicion.padre ? `Nueva subcuenta de ${edicion.padre.codigo} ${edicion.padre.nombre}` : 'Nueva cuenta raíz') : 'Modificar cuenta'}>
        {edicion && (
          <FormAbm
            campos={edicion.modo === 'alta'
              ? camposAlta(edicion.padre)
              : camposCuenta(edicion.cuenta.tipo, opcionesAjuste.filter((o) => o.value !== edicion.cuenta.id))}
            valoresIniciales={edicion.modo === 'alta'
              ? valoresAlta(edicion.padre)
              : { nombre: edicion.cuenta.nombre, imputable: edicion.cuenta.imputable, activa: edicion.cuenta.activa, monetaria: edicion.cuenta.monetaria, cuentaAjusteId: edicion.cuenta.cuentaAjusteId ?? '', ajusteImpositivo: edicion.cuenta.ajusteImpositivo ?? 'COMPUTABLE', funcionGasto: edicion.cuenta.funcionGasto ?? '' }}
            onEnviar={(v) => edicion.modo === 'alta'
              ? api('/plan-cuentas', { metodo: 'POST', body: edicion.padre ? { ...v, padreId: edicion.padre.id } : v })
              : api(`/plan-cuentas/${edicion.cuenta.id}`, { metodo: 'PATCH', body: { ...v, cuentaAjusteId: v.cuentaAjusteId || null, ajusteImpositivo: edicion.cuenta.tipo === 'ACTIVO' || edicion.cuenta.tipo === 'PASIVO' ? v.ajusteImpositivo || 'COMPUTABLE' : undefined, funcionGasto: edicion.cuenta.tipo === 'RESULTADO_NEGATIVO' ? v.funcionGasto || null : undefined } })}
            onExito={() => {
              if (edicion.modo === 'alta' && edicion.padre) { const id = edicion.padre.id; setAbiertos((s) => new Set(s).add(id)); }
              setEdicion(null);
              notifications.show({ color: 'green', message: 'Guardado correctamente' });
              void qc.invalidateQueries({ queryKey: ['/plan-cuentas'] });
            }}
          />
        )}
      </Modal>
    </Paper>
  );
}
