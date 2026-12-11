import { ActionIcon, Badge, Button, Group, Modal, Paper, ScrollArea, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useCuentasImputables } from '../abm/opciones';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha, formatoMoneda, hoy } from '../compras/formato';
import { errorConsulta, numero, opcionesCajas, opcionesCuentas, useCajas, useCuentasBancarias, useOperacion } from './comun';

interface Fondo { cajaId: string; nombre: string; monedaCodigo: string; montoFondo: string; saldo: string; pendienteReponer: string; diferencia: string; presentadas: number }
interface Rendicion { id: string; numero: number; cajaId: string; fecha: string; estado: 'BORRADOR' | 'PRESENTADA' | 'APROBADA' | 'ANULADA'; total: string; motivoRechazo: string | null; transferenciaId: string | null }
interface RenglonDetalle { fecha: string; cuentaContableId: string; concepto: string; proveedor: string | null; comprobante: string | null; importe: string }
export interface RenglonForm { fecha: string; cuentaContableId: string; concepto: string; proveedor: string; comprobante: string; importe: string }

const ETIQUETA: Record<Rendicion['estado'], { texto: string; color: string }> = {
  BORRADOR: { texto: 'Borrador', color: 'gray' }, PRESENTADA: { texto: 'Presentada', color: 'blue' }, APROBADA: { texto: 'Aprobada', color: 'green' }, ANULADA: { texto: 'Anulada', color: 'red' },
};
const vacio = (): RenglonForm => ({ fecha: hoy(), cuentaContableId: '', concepto: '', proveedor: '', comprobante: '', importe: '' });
const completo = (r: RenglonForm) => !!r.fecha && !!r.cuentaContableId && !!r.concepto.trim() && numero(r.importe) > 0;

/** Cuerpo del POST/PUT de una rendición (ignora renglones incompletos). */
export function cuerpoRendicion(cajaId: string, fecha: string, renglones: RenglonForm[]) {
  return {
    cajaId, fecha,
    renglones: renglones.filter(completo).map((r) => ({
      fecha: r.fecha, cuentaContableId: r.cuentaContableId, concepto: r.concepto.trim(), proveedor: r.proveedor.trim() || null, comprobante: r.comprobante.trim() || null, importe: numero(r.importe),
    })),
  };
}

interface Inicial { cajaId: string | null; fecha: string; renglones: RenglonForm[] }

function FormRendicion({ editando, onClose }: { editando: Rendicion | 'nueva' | null; onClose: () => void }) {
  const id = editando && editando !== 'nueva' ? editando.id : null;
  // Al editar se espera la versión recién leída (no la del caché) antes de montar el formulario.
  const detalle = useQuery({
    queryKey: ['/tesoreria/fondos-fijos/rendiciones', id], enabled: !!id, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: () => api<Rendicion & { renglones: RenglonDetalle[] }>(`/tesoreria/fondos-fijos/rendiciones/${id}`),
  });
  const listo = !id || (!!detalle.data && !detalle.isFetching);
  const inicial: Inicial = id && detalle.data
    ? {
      cajaId: detalle.data.cajaId, fecha: detalle.data.fecha.slice(0, 10),
      renglones: detalle.data.renglones.map((r) => ({ fecha: r.fecha.slice(0, 10), cuentaContableId: r.cuentaContableId, concepto: r.concepto, proveedor: r.proveedor ?? '', comprobante: r.comprobante ?? '', importe: String(Number(r.importe)) })),
    }
    : { cajaId: null, fecha: hoy(), renglones: [vacio()] };
  return (
    <Modal opened={!!editando} onClose={onClose} title={id ? 'Modificar rendición' : 'Nueva rendición de fondo fijo'} size="100%">
      {errorConsulta(detalle.error)}
      {editando && listo && <CuerpoRendicion key={id ?? 'nueva'} id={id} inicial={inicial} onClose={onClose} />}
      {editando && !listo && <Text c="dimmed">Cargando…</Text>}
    </Modal>
  );
}

function CuerpoRendicion({ id, inicial, onClose }: { id: string | null; inicial: Inicial; onClose: () => void }) {
  const cajas = useCajas().filter((c) => c.fondoFijo);
  const cuentas = useCuentasImputables();
  const op = useOperacion();
  const [cajaId, setCajaId] = useState<string | null>(inicial.cajaId);
  const [fecha, setFecha] = useState(inicial.fecha);
  const [renglones, setRenglones] = useState<RenglonForm[]>(inicial.renglones);
  const cambiar = (i: number, campo: keyof RenglonForm, v: string) => setRenglones(renglones.map((r, j) => (j === i ? { ...r, [campo]: v } : r)));
  const total = renglones.filter(completo).reduce((t, r) => t + numero(r.importe), 0);
  return (
      <Stack>
        <Group>
          <Select label="Fondo fijo" w={300} data={opcionesCajas(cajas)} value={cajaId} onChange={setCajaId} />
          <TextInput label="Fecha de la rendición" type="date" value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} />
        </Group>
        <ScrollArea>
          <Table miw={1000}>
            <Table.Thead><Table.Tr><Table.Th>Fecha</Table.Th><Table.Th>Cuenta de gasto</Table.Th><Table.Th>Concepto</Table.Th><Table.Th>Proveedor</Table.Th><Table.Th>Comprobante</Table.Th><Table.Th>Importe</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {renglones.map((r, i) => (
                <Table.Tr key={i}>
                  <Table.Td><TextInput aria-label={`Fecha ${i + 1}`} type="date" value={r.fecha} onChange={(e) => cambiar(i, 'fecha', e.currentTarget.value)} /></Table.Td>
                  <Table.Td><Select aria-label={`Cuenta ${i + 1}`} searchable data={cuentas} value={r.cuentaContableId || null} onChange={(v) => cambiar(i, 'cuentaContableId', v ?? '')} w={260} /></Table.Td>
                  <Table.Td><TextInput aria-label={`Concepto ${i + 1}`} value={r.concepto} onChange={(e) => cambiar(i, 'concepto', e.currentTarget.value)} /></Table.Td>
                  <Table.Td><TextInput aria-label={`Proveedor ${i + 1}`} value={r.proveedor} onChange={(e) => cambiar(i, 'proveedor', e.currentTarget.value)} /></Table.Td>
                  <Table.Td><TextInput aria-label={`Comprobante ${i + 1}`} value={r.comprobante} onChange={(e) => cambiar(i, 'comprobante', e.currentTarget.value)} /></Table.Td>
                  <Table.Td><TextInput aria-label={`Importe ${i + 1}`} inputMode="decimal" w={120} value={r.importe} onChange={(e) => cambiar(i, 'importe', e.currentTarget.value)} /></Table.Td>
                  <Table.Td><ActionIcon variant="subtle" color="red" aria-label={`Quitar ${i + 1}`} onClick={() => setRenglones(renglones.filter((_, j) => j !== i))}>×</ActionIcon></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
        <Group justify="space-between">
          <Button variant="light" size="xs" onClick={() => setRenglones([...renglones, vacio()])}>Agregar gasto</Button>
          <Text>Total: <b>{formatoMoneda(total)}</b></Text>
        </Group>
        {op.alerta}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button loading={op.enviando} disabled={!cajaId || !renglones.some(completo)} onClick={async () => {
            const body = cuerpoRendicion(cajaId!, fecha, renglones);
            const r = await op.ejecutar(
              () => api<Rendicion>(id ? `/tesoreria/fondos-fijos/rendiciones/${id}` : '/tesoreria/fondos-fijos/rendiciones', { metodo: id ? 'PUT' : 'POST', body }),
              (x) => `Rendición ${x.numero} guardada`,
            );
            if (r) onClose();
          }}>Guardar borrador</Button>
        </Group>
      </Stack>
  );
}

/** Fondos fijos: resumen por fondo y circuito de rendición (borrador, presentada, aprobada, repuesta). */
export function FondosFijosPage() {
  const { puede: tienePermiso } = useAuth();
  const op = useOperacion();
  const cuentas = useCuentasBancarias();
  const cajas = useCajas();
  const fondos = useQuery({ queryKey: ['/tesoreria/fondos-fijos'], queryFn: () => api<Fondo[]>('/tesoreria/fondos-fijos') });
  const rendiciones = useQuery({ queryKey: ['/tesoreria/fondos-fijos/rendiciones'], queryFn: () => api<{ items: Rendicion[] }>('/tesoreria/fondos-fijos/rendiciones', { query: { porPagina: 100 } }) });
  const [editando, setEditando] = useState<Rendicion | 'nueva' | null>(null);
  const [motivo, setMotivo] = useState<{ r: Rendicion; accion: 'rechazar' | 'anular' } | null>(null);
  const [texto, setTexto] = useState('');
  const [reponiendo, setReponiendo] = useState<Rendicion | null>(null);
  const [origen, setOrigen] = useState<string | null>(null);
  const [fechaRep, setFechaRep] = useState(hoy());
  const nombreCaja = (id: string) => fondos.data?.find((f) => f.cajaId === id)?.nombre ?? '';
  const accion = (r: Rendicion, ruta: string, body: object, mensaje: string) =>
    op.ejecutar(() => api(`/tesoreria/fondos-fijos/rendiciones/${r.id}/${ruta}`, { metodo: 'POST', body }), () => mensaje);
  const origenes = [
    ...opcionesCuentas(cuentas).map((o) => ({ ...o, value: `b:${o.value}` })),
    ...opcionesCajas(cajas.filter((c) => !c.fondoFijo)).map((o) => ({ ...o, value: `c:${o.value}` })),
  ];
  return (
    <Stack>
      <Paper withBorder p="md" radius="md">
        <Group justify="space-between" mb="sm">
          <Title order={3}>Fondos fijos</Title>
          {tienePermiso('tesoreria.operar') && <Button onClick={() => setEditando('nueva')}>Nueva rendición</Button>}
        </Group>
        {errorConsulta(fondos.error)}
        <ScrollArea>
          <Table withTableBorder striped miw={700}>
            <Table.Thead><Table.Tr><Table.Th>Fondo</Table.Th><Table.Th ta="right">Monto asignado</Table.Th><Table.Th ta="right">Efectivo</Table.Th><Table.Th ta="right">Rendido a reponer</Table.Th><Table.Th ta="right">Sin rendir / faltante</Table.Th><Table.Th>Por aprobar</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {(fondos.data ?? []).map((f) => (
                <Table.Tr key={f.cajaId}>
                  <Table.Td>{f.nombre}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(f.montoFondo, f.monedaCodigo)}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(f.saldo, f.monedaCodigo)}</Table.Td>
                  <Table.Td ta="right" data-testid={`pendiente-${f.cajaId}`}>{formatoMoneda(f.pendienteReponer, f.monedaCodigo)}</Table.Td>
                  <Table.Td ta="right" c={Number(f.diferencia) !== 0 ? 'orange' : undefined}>{formatoMoneda(f.diferencia, f.monedaCodigo)}</Table.Td>
                  <Table.Td>{f.presentadas || ''}</Table.Td>
                </Table.Tr>
              ))}
              {!fondos.data?.length && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" size="sm" ta="center">No hay cajas marcadas como fondo fijo (Maestros › Tesorería › Cajas)</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Paper>
      <Paper withBorder p="md" radius="md">
        <Title order={4} mb="sm">Rendiciones</Title>
        {errorConsulta(rendiciones.error)}
        {op.alerta}
        <ScrollArea>
          <Table withTableBorder striped miw={800}>
            <Table.Thead><Table.Tr><Table.Th>Número</Table.Th><Table.Th>Fecha</Table.Th><Table.Th>Fondo</Table.Th><Table.Th ta="right">Total</Table.Th><Table.Th>Estado</Table.Th><Table.Th>Acciones</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {(rendiciones.data?.items ?? []).map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td>{r.numero}</Table.Td>
                  <Table.Td>{formatoFecha(r.fecha)}</Table.Td>
                  <Table.Td>{nombreCaja(r.cajaId)}</Table.Td>
                  <Table.Td ta="right">{formatoMoneda(r.total)}</Table.Td>
                  <Table.Td>
                    <Badge color={ETIQUETA[r.estado].color} variant="light">{ETIQUETA[r.estado].texto}</Badge>
                    {r.estado === 'APROBADA' && r.transferenciaId && <Text size="xs" c="dimmed">Repuesta</Text>}
                    {r.estado === 'BORRADOR' && r.motivoRechazo && <Text size="xs" c="orange">Rechazada: {r.motivoRechazo}</Text>}
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      {r.estado === 'BORRADOR' && tienePermiso('tesoreria.operar') && <>
                        <Button size="compact-xs" variant="subtle" onClick={() => setEditando(r)}>Modificar</Button>
                        <Button size="compact-xs" variant="subtle" onClick={() => accion(r, 'presentar', {}, `Rendición ${r.numero} presentada`)}>Presentar</Button>
                      </>}
                      {r.estado === 'PRESENTADA' && tienePermiso('tesoreria.aceptar') && <>
                        <Button size="compact-xs" variant="subtle" color="green" onClick={() => accion(r, 'aprobar', {}, `Rendición ${r.numero} aprobada`)}>Aprobar</Button>
                        <Button size="compact-xs" variant="subtle" color="orange" onClick={() => { setMotivo({ r, accion: 'rechazar' }); setTexto(''); }}>Rechazar</Button>
                      </>}
                      {r.estado === 'APROBADA' && !r.transferenciaId && tienePermiso('tesoreria.aceptar') && <Button size="compact-xs" variant="subtle" onClick={() => { setReponiendo(r); setOrigen(null); }}>Reponer</Button>}
                      {r.estado !== 'ANULADA' && !r.transferenciaId && tienePermiso('tesoreria.anular') && <Button size="compact-xs" variant="subtle" color="red" onClick={() => { setMotivo({ r, accion: 'anular' }); setTexto(''); }}>Anular</Button>}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
              {!rendiciones.data?.items.length && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" size="sm" ta="center">Sin rendiciones</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Paper>
      <FormRendicion editando={editando} onClose={() => setEditando(null)} />
      <Modal opened={!!motivo} onClose={() => setMotivo(null)} title={motivo?.accion === 'anular' ? `Anular la rendición ${motivo.r.numero}` : `Rechazar la rendición ${motivo?.r.numero ?? ''}`}>
        <TextInput label="Motivo" value={texto} onChange={(e) => setTexto(e.currentTarget.value)} />
        <Group justify="flex-end" mt="md">
          <Button color={motivo?.accion === 'anular' ? 'red' : 'orange'} disabled={!texto.trim()} loading={op.enviando} onClick={async () => {
            if (motivo && (await accion(motivo.r, motivo.accion, { motivo: texto.trim() }, motivo.accion === 'anular' ? 'Rendición anulada' : 'Rendición rechazada'))) setMotivo(null);
          }}>Confirmar</Button>
        </Group>
      </Modal>
      <Modal opened={!!reponiendo} onClose={() => setReponiendo(null)} title={`Reponer el fondo: rendición ${reponiendo?.numero ?? ''} por ${formatoMoneda(reponiendo?.total)}`}>
        <Stack>
          <TextInput label="Fecha" type="date" value={fechaRep} onChange={(e) => setFechaRep(e.currentTarget.value)} />
          <Select label="Sale de" data={origenes} value={origen} onChange={setOrigen} />
          <Group justify="flex-end">
            <Button disabled={!origen} loading={op.enviando} onClick={async () => {
              const [tipo, id] = origen!.split(':');
              const body = { fecha: fechaRep, origen: tipo === 'b' ? { cuentaBancariaId: id } : { cajaId: id } };
              if (reponiendo && (await accion(reponiendo, 'reponer', body, 'Fondo repuesto'))) setReponiendo(null);
            }}>Reponer</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
