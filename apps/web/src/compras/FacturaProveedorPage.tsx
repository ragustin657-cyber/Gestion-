import { SelectorTercero, useTercerosPorId } from '../terceros/SelectorTercero';
import { lotesParaApi } from '../stock/lotes';
import { ActionIcon, Alert, Button, Checkbox, Divider, Group, Modal, NumberInput, Paper, Select, SimpleGrid, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { CondicionIva, discriminaIva, Letra, letrasValidas } from '@gestion/shared';
import { api } from '../api/cliente';
import { articulosPorId, type ArticuloElegido } from '../articulos/SelectorArticulo';
import { useAuth } from '../auth/AuthContext';
import { useCuentasImputables } from '../abm/opciones';
import { useMaestrosCompras } from './datos';
import { cotizacionIlegible, etiquetaConvertida, formatoMoneda, hoy, lecturaCotizacion, numeroAR, numeroInterno, precioEnMonedaFactura, reconvertir } from './formato';
import { bienParaApi, useRubros } from '../bienes-uso/comun';
import { GrillaRenglones, muestraLotes, RenglonEditable, renglonVacio, totalesGrilla } from './GrillaRenglones';
import { GuardarComprobante } from './GuardarComprobante';
import { MODOS_AUTORIZACION } from './VerificacionArca';
import { SelectorDestinoIva, useProrrateoActivo } from './destino-iva';
import { Seleccion, SelectorPendientes } from './SelectorPendientes';
import { avisosAltaComprobante, columnasPendienteDevolucion, renglonDeDevolucionProveedor, type PendienteDevolucion } from './devolucion-proveedor';
import { useCodigosMoneda } from '../monedas/useMonedas';

interface PendienteIR {
  informeRecepcionRenglonId: string; irNumero: number; remitoNumero: string; ocNumero: number; articuloId: string | null; descripcion: string;
  precioUnitario: string; bonificacionPct: string; alicuotaIva: string; centroCostoId: string | null; pendiente: string; movioStock?: boolean;
  monedaCodigo: string; cotizacion: string;
}
interface PendienteOC {
  ordenCompraRenglonId: string; ocNumero: number; articuloId: string | null; descripcion: string; precioUnitario: string; bonificacionPct: string;
  alicuotaIva: string; centroCostoId: string | null; pendiente: string; monedaCodigo: string; cotizacion: string;
}
type Origen = { origen: 'RECEPCION'; informeRecepcionRenglonId: string } | { origen: 'ORDEN_COMPRA'; ordenCompraRenglonId: string } | { origen: 'DEVOLUCION'; remitoRenglonId: string } | { origen: 'DIRECTO' };
const esDevolucion = (r: RenglonEditable) => (r.origen as Origen | undefined)?.origen === 'DEVOLUCION';

const TIPOS = [
  { value: 'FACTURA', label: 'Factura' }, { value: 'NOTA_DEBITO', label: 'Nota de débito' },
  { value: 'NOTA_CREDITO', label: 'Nota de crédito' }, { value: 'TICKET', label: 'Ticket' },
];

const inicial = () => ({
  terceroId: '', tipo: 'FACTURA', letra: '', puntoVenta: '', numero: '', fechaEmision: hoy(), fechaContable: '', fechaVencimiento: '',
  monedaCodigo: 'ARS', cotizacion: '', depositoId: '', destinoCreditoIva: '', percepcionIva: '', impuestosInternos: '', noGravado: '', exento: '', totalDeclarado: '',
  codigoAutorizacion: '', modoAutorizacion: 'CAE',
});
const n = (s: string) => numeroAR(s);

/** E69: código de autorización para la API (el ticket no lleva; vacío, sin código). */
export function autorizacionParaApi(tipo: string, codigo: string, modo: string) {
  const c = codigo.trim();
  return tipo === 'TICKET' || !c ? { codigoAutorizacion: null, modoAutorizacion: null } : { codigoAutorizacion: c, modoAutorizacion: modo };
}

/** E66: alícuota del artículo pedido por id; sin artículo, 21 %. */
export const alicuotaDeArticulo = (m: Record<string, Pick<ArticuloElegido, 'alicuotaIva'>>, articuloId: string | null) => String(Number((articuloId && m[articuloId]?.alicuotaIva) || 21));

export function FacturaProveedorPage() {
  const monedas = useCodigosMoneda();
  const { sesion } = useAuth();
  const qc = useQueryClient();
  const prorrateo = useProrrateoActivo();
  const m = useMaestrosCompras();
  const cuentas = useCuentasImputables();
  const [cab, setCab] = useState(inicial());
  // E50: factura de crédito MiPyME recibida
  const [fce, setFce] = useState(false);
  // E60: la nota de crédito saca del depósito la mercadería devuelta
  const [devuelve, setDevuelve] = useState(false);
  const [devPendientes, setDevPendientes] = useState<PendienteDevolucion[]>([]);
  const [iibb, setIibb] = useState<{ jurisdiccion: string; importe: string }[]>([]);
  const [renglones, setRenglones] = useState<RenglonEditable[]>([]);
  // E142: los precios traídos de una OC siguen a la moneda y la cotización de la factura
  // E159: el efecto lee solo la moneda y la cotización (sus dependencias), no la cabecera entera
  const { monedaCodigo: monedaCab, cotizacion: cotizacionCab } = cab;
  useEffect(() => setRenglones((rs) => reconvertir(rs, { monedaCodigo: monedaCab, cotizacion: cotizacionCab })), [monedaCab, cotizacionCab]);
  const rubros = useRubros().data ?? [];
  const [selector, setSelector] = useState<'RECEPCION' | 'ORDEN_COMPRA' | 'DEVOLUCION' | null>(null);
  const [pendientes, setPendientes] = useState<(PendienteIR | PendienteOC)[]>([]);
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const [errorSelector, setErrorSelector] = useState('');

  // E67: datos del proveedor elegido, pedidos por id
  const proveedor = useTercerosPorId([cab.terceroId])[cab.terceroId];
  const letras: Letra[] = useMemo(
    () => (proveedor && sesion?.empresa?.condicionIva ? letrasValidas(sesion.empresa.condicionIva as CondicionIva, proveedor.condicionIva as CondicionIva) : ['A', 'B', 'C', 'M']),
    [proveedor, sesion?.empresa?.condicionIva],
  );
  const esTicket = cab.tipo === 'TICKET';
  const esNotaCD = cab.tipo === 'NOTA_CREDITO' || cab.tipo === 'NOTA_DEBITO';
  const discrimina = !esTicket && discriminaIva((cab.letra || null) as Letra | null);
  const extras = {
    percepcionIva: String(n(cab.percepcionIva)), percepcionesIibb: iibb.map((x) => String(n(x.importe))),
    impuestosInternos: String(n(cab.impuestosInternos)), noGravado: String(n(cab.noGravado)), exento: String(n(cab.exento)),
  };
  const tot = totalesGrilla(renglones, discrimina, extras);
  const diferencia = cab.totalDeclarado === '' ? null : Number(cab.totalDeclarado) - Number(tot.total);

  async function abrirSelector(tipo: 'RECEPCION' | 'ORDEN_COMPRA' | 'DEVOLUCION') {
    setErrorSelector('');
    setSeleccion({});
    setSelector(tipo);
    if (tipo === 'DEVOLUCION') {
      setDevPendientes(await api<PendienteDevolucion[]>('/compras/devoluciones/pendientes-acreditar', { query: { terceroId: cab.terceroId } }));
      return;
    }
    const ruta = tipo === 'RECEPCION' ? '/compras/recepciones/pendientes-facturar' : '/compras/ordenes/pendientes-facturar';
    setPendientes(await api<(PendienteIR | PendienteOC)[]>(ruta, { query: { terceroId: cab.terceroId } }));
  }

  async function agregarSeleccion() {
    if (selector === 'DEVOLUCION') {
      const arts = await articulosPorId(qc, Object.keys(seleccion).map((c) => devPendientes.find((x) => x.remitoRenglonId === c)?.articuloId).filter((x): x is string => !!x));
      const alicuota = (articuloId: string | null) => alicuotaDeArticulo(arts, articuloId);
      const nuevos = Object.entries(seleccion).map(([clave, cantidad]) => {
        const p = devPendientes.find((x) => x.remitoRenglonId === clave)!;
        return renglonDeDevolucionProveedor(p, cantidad, alicuota(p.articuloId), cab.monedaCodigo, cab.cotizacion);
      });
      setRenglones([...renglones.filter((r) => r.descripcion || r.origen), ...nuevos]);
      setDevuelve(false);
      setSelector(null);
      return;
    }
    const elegidos = Object.entries(seleccion).map(([clave, cantidad]) => {
      const p = pendientes.find((x) => ('informeRecepcionRenglonId' in x ? x.informeRecepcionRenglonId : x.ordenCompraRenglonId) === clave)!;
      return { p, cantidad, precio: precioEnMonedaFactura(p.precioUnitario, p, cab) };
    });
    // E140: los precios de una OC en otra moneda se convierten a la de la factura
    const sinConvertir = elegidos.find((x) => x.precio === null);
    if (sinConvertir) { setErrorSelector(`Cargue la cotización de la factura para convertir los precios de la orden en ${sinConvertir.p.monedaCodigo}`); setSelector(null); return; }
    const nuevos: RenglonEditable[] = elegidos.map(({ p, cantidad, precio }) => {
      const origen: Origen = 'informeRecepcionRenglonId' in p
        ? { origen: 'RECEPCION', informeRecepcionRenglonId: p.informeRecepcionRenglonId }
        : { origen: 'ORDEN_COMPRA', ordenCompraRenglonId: p.ordenCompraRenglonId };
      const precioOrigen = {
        precio: String(p.precioUnitario), monedaCodigo: p.monedaCodigo, cotizacion: String(p.cotizacion), convertido: precio!,
        etiqueta: 'irNumero' in p ? `IR ${numeroInterno(p.irNumero)} · OC ${numeroInterno(p.ocNumero)}` : `OC ${numeroInterno(p.ocNumero)}`,
      };
      return {
        articuloId: p.articuloId, descripcion: p.descripcion, cantidad, precioUnitario: precio!,
        bonificacionPct: String(Number(p.bonificacionPct)), alicuotaIva: String(Number(p.alicuotaIva)), centroCostoId: p.centroCostoId,
        soloLectura: ['articuloId'], origen, ...('movioStock' in p ? { movioStock: p.movioStock } : {}),
        precioOrigen, etiqueta: etiquetaConvertida(precioOrigen, cab.monedaCodigo),
      };
    });
    setRenglones([...renglones.filter((r) => r.descripcion || r.origen), ...nuevos]);
    setSelector(null);
  }

  const cuerpo = () => ({
    terceroId: cab.terceroId, tipo: cab.tipo, letra: esTicket ? null : cab.letra || null, fce: !esTicket && cab.letra !== 'M' && fce, puntoVenta: n(cab.puntoVenta), numero: n(cab.numero),
    fechaEmision: cab.fechaEmision, fechaContable: cab.fechaContable || cab.fechaEmision, fechaVencimiento: cab.fechaVencimiento || null,
    monedaCodigo: cab.monedaCodigo, cotizacion: cab.monedaCodigo !== 'ARS' && cab.cotizacion ? n(cab.cotizacion) : null,
    totalDeclarado: Number(cab.totalDeclarado || 0), percepcionIva: n(cab.percepcionIva), impuestosInternos: n(cab.impuestosInternos),
    noGravado: n(cab.noGravado), exento: n(cab.exento), depositoId: cab.depositoId || null, devuelveMercaderia: cab.tipo === 'NOTA_CREDITO' && devuelve, // Sin elegir: gravadas, o el de la factura asociada en una NC/ND (revisión E40)
    destinoCreditoIva: prorrateo && cab.destinoCreditoIva ? cab.destinoCreditoIva : undefined,
    ...autorizacionParaApi(cab.tipo, cab.codigoAutorizacion, cab.modoAutorizacion),
    percepcionesIibb: iibb.filter((x) => n(x.importe) > 0).map((x) => ({ jurisdiccion: x.jurisdiccion, importe: n(x.importe) })),
    renglones: renglones.map((r) => ({
      ...((r.origen as Origen | undefined) ?? { origen: 'DIRECTO' }),
      articuloId: r.articuloId || null, descripcion: r.descripcion, cantidad: Number(r.cantidad), precioUnitario: Number(r.precioUnitario),
      bonificacionPct: Number(r.bonificacionPct || 0), alicuotaIva: Number(r.alicuotaIva), centroCostoId: r.centroCostoId || null,
      cuentaContableId: r.origen ? null : r.cuentaContableId || null,
      ...(muestraLotes(r) && r.lotesRenglon ? lotesParaApi(r.lotesRenglon, cab.tipo === 'NOTA_CREDITO' && devuelve ? 'salida' : 'entrada') : {}),
      ...(!r.origen && r.cuentaContableId && rubros.some((x) => x.cuentaOrigenId === r.cuentaContableId) ? { bien: bienParaApi(r.bien ?? { descripcion: r.descripcion, vidaUtilMeses: '', valorResidual: '' }) } : {}),
    })),
  });

  const campo = (k: keyof ReturnType<typeof inicial>) => ({ value: cab[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setCab({ ...cab, [k]: e.currentTarget.value }) });

  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Factura de proveedor</Title>
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }}>
          <SelectorTercero tipo="proveedor" soloActivos label="Proveedor" withAsterisk value={cab.terceroId || null}
            onChange={(t) => { setCab({ ...cab, terceroId: t?.id ?? '', letra: '' }); setRenglones([]); }} />
          <Select label="Tipo" data={TIPOS} value={cab.tipo} allowDeselect={false}
            onChange={(v) => {
              setCab({ ...cab, tipo: v ?? 'FACTURA' });
              // Las NC/ND solo llevan renglones directos (y la NC, los de devoluciones al proveedor)
              if (v === 'NOTA_CREDITO' || v === 'NOTA_DEBITO') setRenglones(renglones.filter((r) => !r.origen || (v === 'NOTA_CREDITO' && esDevolucion(r))));
              else setRenglones(renglones.filter((r) => !esDevolucion(r)));
            }} />
          {!esTicket && <Select label="Letra" withAsterisk data={letras} value={cab.letra || null} onChange={(v) => setCab({ ...cab, letra: v ?? '' })} />}
          {!esTicket && cab.letra !== 'M' && <Checkbox mt="lg" label="Factura de crédito MiPyME (FCE)" checked={fce} onChange={(e) => setFce(e.currentTarget.checked)} />}
          <Group grow gap="xs" align="flex-end">
            <TextInput label="Punto de venta" withAsterisk inputMode="numeric" {...campo('puntoVenta')} />
            <TextInput label="Número" withAsterisk inputMode="numeric" {...campo('numero')} />
          </Group>
          {!esTicket && (
            <Group grow gap="xs" align="flex-end">
              <Select label="Modo" data={MODOS_AUTORIZACION} value={cab.modoAutorizacion} allowDeselect={false} onChange={(v) => setCab({ ...cab, modoAutorizacion: v ?? 'CAE' })} />
              <TextInput label="CAE / CAI" inputMode="numeric" maxLength={14} description="Se verifica en ARCA al guardar" {...campo('codigoAutorizacion')} />
            </Group>
          )}
          <TextInput label="Fecha de emisión" type="date" {...campo('fechaEmision')} />
          <TextInput label="Fecha contable" type="date" placeholder="Igual a la emisión" {...campo('fechaContable')} />
          <TextInput label="Vencimiento" type="date" description="Vacío: según días de pago del proveedor" {...campo('fechaVencimiento')} />
          <Select label="Depósito" clearable description="Para artículos con stock comprados sin recepción" data={m.depositos} value={cab.depositoId || null} onChange={(v) => setCab({ ...cab, depositoId: v ?? '' })} />
          <Group grow gap="xs" align="flex-end">
            <Select label="Moneda" data={monedas} value={cab.monedaCodigo} allowDeselect={false} onChange={(v) => setCab({ ...cab, monedaCodigo: v ?? 'ARS' })} />
            {cab.monedaCodigo !== 'ARS' && <TextInput label="Cotización" placeholder="Del día" inputMode="decimal" {...(cotizacionIlegible(cab.monedaCodigo, cab.cotizacion) ? { error: lecturaCotizacion(cab.cotizacion) } : { description: lecturaCotizacion(cab.cotizacion) ?? undefined })} {...campo('cotizacion')} />}
          </Group>
        </SimpleGrid>

        <Group gap="xs">
          <Button variant="light" size="xs" disabled={!cab.terceroId || esNotaCD} onClick={() => abrirSelector('RECEPCION').catch((e) => setErrorSelector(e.mensaje))}>Agregar desde recepciones</Button>
          <Button variant="light" size="xs" disabled={!cab.terceroId || esNotaCD} onClick={() => abrirSelector('ORDEN_COMPRA').catch((e) => setErrorSelector(e.mensaje))}>Agregar desde OC</Button>
          {cab.tipo === 'NOTA_CREDITO' && <Button variant="light" size="xs" disabled={!cab.terceroId || devuelve} onClick={() => abrirSelector('DEVOLUCION').catch((e) => setErrorSelector(e.mensaje))}>Agregar desde devoluciones</Button>}
          <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} onClick={() => setRenglones([...renglones, renglonVacio()])}>Renglón directo</Button>
          {cab.tipo === 'NOTA_CREDITO' && (
            <Checkbox label="Devuelve mercadería" description="Sale del depósito al confirmar (sin remito de devolución)" disabled={renglones.some(esDevolucion)}
              checked={devuelve} onChange={(e) => setDevuelve(e.currentTarget.checked)} />
          )}
        </Group>
        {devuelve && !cab.depositoId && <Text size="sm" c="orange">Indique el depósito del que sale la mercadería.</Text>}
        {errorSelector && <Alert color="red">{errorSelector}</Alert>}
        {renglones.length > 0 && (
          <GrillaRenglones lotes={{ fecha: cab.fechaContable || cab.fechaEmision, ...(cab.tipo === 'NOTA_CREDITO' && devuelve ? { modo: 'salida' as const, depositoId: cab.depositoId || null } : {}) }} rubros={rubros} renglones={renglones} onChange={setRenglones} discriminaIva={discrimina} centrosCosto={m.centros}
            cuentas={cuentas} mostrarCuenta moneda={cab.monedaCodigo} permitirAgregar={false} extrasTotales={extras} />
        )}

        {prorrateo && <SelectorDestinoIva value={cab.destinoCreditoIva} onChange={(v) => setCab({ ...cab, destinoCreditoIva: v })} />}
        <Divider label="Percepciones e impuestos" labelPosition="left" />
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <TextInput label="Percepción IVA" inputMode="decimal" {...campo('percepcionIva')} />
          <TextInput label="Impuestos internos" inputMode="decimal" {...campo('impuestosInternos')} />
          <TextInput label="No gravado" inputMode="decimal" {...campo('noGravado')} />
          <TextInput label="Exento" inputMode="decimal" {...campo('exento')} />
        </SimpleGrid>
        <Stack gap={4}>
          {iibb.map((x, i) => (
            <Group key={i} gap="xs">
              <TextInput size="xs" aria-label="Jurisdicción" placeholder="Jurisdicción (901)" value={x.jurisdiccion} onChange={(e) => setIibb(iibb.map((y, j) => (j === i ? { ...y, jurisdiccion: e.currentTarget.value } : y)))} />
              <TextInput size="xs" aria-label="Importe percepción IIBB" placeholder="Importe" value={x.importe} onChange={(e) => setIibb(iibb.map((y, j) => (j === i ? { ...y, importe: e.currentTarget.value } : y)))} />
              <ActionIcon variant="subtle" color="red" aria-label="Quitar percepción" onClick={() => setIibb(iibb.filter((_, j) => j !== i))}><IconTrash size={16} /></ActionIcon>
            </Group>
          ))}
          <Button variant="subtle" size="xs" w="fit-content" leftSection={<IconPlus size={14} />} onClick={() => setIibb([...iibb, { jurisdiccion: '', importe: '' }])}>Agregar percepción de IIBB</Button>
        </Stack>

        <Divider />
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <NumberInput label="Total del comprobante (como figura en el papel)" withAsterisk decimalSeparator="," thousandSeparator="." w={300}
            value={cab.totalDeclarado === '' ? '' : Number(cab.totalDeclarado)} onChange={(v) => setCab({ ...cab, totalDeclarado: v === '' ? '' : String(v) })} />
          <Stack gap={2} align="flex-end">
            <Text fw={700}>Total calculado: {formatoMoneda(tot.total, cab.monedaCodigo)}</Text>
            {diferencia !== null && (
              <Text size="sm" c={Math.abs(diferencia) > 0.05 ? 'red' : 'green'}>Diferencia con el total calculado: {formatoMoneda(diferencia, cab.monedaCodigo)}</Text>
            )}
          </Stack>
        </Group>
        <GuardarComprobante<{ numeroInterno: number; advertencias?: string[]; verificacionArca?: string | null; verificacionDetalle?: string | null }>
          cuerpo={cuerpo}
          deshabilitado={!cab.terceroId || !renglones.length || cotizacionIlegible(cab.monedaCodigo, cab.cotizacion)}
          onExito={(r) => {
            for (const a of avisosAltaComprobante(r)) notifications.show({ ...a, autoClose: a.color === 'orange' ? false : undefined });
            setCab({ ...inicial(), terceroId: cab.terceroId, fechaEmision: cab.fechaEmision });
            setFce(false);
            setDevuelve(false);
            setRenglones([]);
            setIibb([]);
            void qc.invalidateQueries({ queryKey: ['/compras'] });
            void qc.invalidateQueries({ queryKey: ['/compras/comprobantes'] });
          }}
        />
      </Stack>

      <Modal opened={!!selector} onClose={() => setSelector(null)} title={selector === 'DEVOLUCION' ? 'Devoluciones pendientes de nota de crédito' : selector === 'RECEPCION' ? 'Recepciones pendientes de facturar' : 'Órdenes de compra pendientes de facturar'} size="xl">
        <Stack>
          {selector === 'DEVOLUCION' ? (
            <SelectorPendientes titulos={['Devolución', 'Descripción', 'Costo de salida']} seleccion={seleccion} onChange={setSeleccion}
              filas={devPendientes.map((p) => ({ clave: p.remitoRenglonId, pendiente: p.pendiente, columnas: columnasPendienteDevolucion(p) }))} />
          ) : (
          <SelectorPendientes
            titulos={selector === 'RECEPCION' ? ['Recepción', 'Remito', 'OC', 'Descripción', 'Precio'] : ['OC', 'Descripción', 'Precio']}
            seleccion={seleccion}
            onChange={setSeleccion}
            filas={pendientes.map((p) =>
              'informeRecepcionRenglonId' in p
                ? { clave: p.informeRecepcionRenglonId, pendiente: p.pendiente, columnas: [numeroInterno(p.irNumero), p.remitoNumero, numeroInterno(p.ocNumero), p.descripcion, formatoMoneda(p.precioUnitario, p.monedaCodigo)] }
                : { clave: p.ordenCompraRenglonId, pendiente: p.pendiente, columnas: [numeroInterno(p.ocNumero), p.descripcion, formatoMoneda(p.precioUnitario, p.monedaCodigo)] },
            )}
          />
          )}
          <Group justify="flex-end">
            <Button disabled={!Object.keys(seleccion).length} onClick={agregarSeleccion}>Agregar seleccionados</Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
