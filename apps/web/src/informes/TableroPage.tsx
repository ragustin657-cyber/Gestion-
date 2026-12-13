import { BarChart, CompositeChart } from '@mantine/charts';
import { Alert, Button, Checkbox, Group, Paper, Select, SimpleGrid, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactNode, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/cliente';
import { formatoMoneda } from '../compras/formato';
import { errorConsulta } from '../tesoreria/comun';
import { mesActual, mesCorto, pctTexto, rangoMes, seriesVentas, Tablero } from './comun';
import { Componente, EditorTablero, ESTANDAR, TableroPersonal } from './EditorTablero';

interface Indicadores { moneda: string; hasta: string; disponibilidades: string | null; cuentas: { id: string; codigo: string; nombre: string; saldo: string | null }[] | null }

const num = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Indicador con su variación contra el período anterior (verde si sube, rojo si baja). */
export function TarjetaIndicador({ titulo, valor, anterior, formato, destino, moneda }: { titulo: string; valor: string | null; anterior?: string | null; formato: 'moneda' | 'pct'; destino: string; moneda?: string }) {
  const navegar = useNavigate();
  let variacion: { texto: string; sube: boolean } | null = null;
  if (valor !== null && anterior !== undefined && anterior !== null) {
    const v = Number(valor), a = Number(anterior);
    if (formato === 'pct') variacion = { texto: `${v - a >= 0 ? '+' : ''}${num(v - a)} pp`, sube: v >= a };
    else if (a !== 0) { const p = ((v - a) / Math.abs(a)) * 100; variacion = { texto: `${p >= 0 ? '+' : ''}${num(p)} %`, sube: p >= 0 }; }
  }
  return (
    <UnstyledButton onClick={() => navegar(destino)}>
      <Paper withBorder p="md" radius="md" h="100%">
        <Text size="xs" c="dimmed" tt="uppercase" fw={600}>{titulo}</Text>
        <Text size="xl" fw={700} mt={4}>{formato === 'pct' ? pctTexto(valor) : formatoMoneda(valor, moneda)}</Text>
        {variacion && <Text size="sm" c={variacion.sube ? 'teal' : 'red'} data-variacion={variacion.sube ? 'sube' : 'baja'}>{variacion.texto}</Text>}
      </Paper>
    </UnstyledButton>
  );
}

/** Enlace de una tarjeta: lleva "en moneda de hoy" o "en dólares" al informe. */
export const destinoTarjeta = (base: string, reexpresar: boolean, dolares = false) => {
  const extra = dolares ? 'moneda=USD' : reexpresar ? 'reexpresar=true' : '';
  return extra ? `${base}${base.includes('?') ? '&' : '?'}${extra}` : base;
};
/** Enlace de la tarjeta de presupuesto con el período que muestra. */
export const destinoPresupuesto = (d: { id?: string; desde?: string; hasta?: string }) =>
  `/informes/presupuesto-real${d.id || d.desde ? '?' : ''}${[d.id ? `id=${d.id}` : '', d.desde && d.hasta ? `desde=${d.desde}&hasta=${d.hasta}` : ''].filter(Boolean).join('&')}`;

/** Tarjeta "Resultado contra presupuesto" (spec E16 §5). */
export function TarjetaPresupuesto({ datos, destino }: { datos: { nombre: string; resultadoPresupuestado: string; resultadoReal: string; desvioPct: string | null }; destino: string }) {
  const navegar = useNavigate();
  const sube = datos.desvioPct !== null && Number(datos.desvioPct) >= 0;
  return (
    <UnstyledButton onClick={() => navegar(destino)}>
      <Paper withBorder p="md" radius="md" h="100%">
        <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Resultado contra presupuesto</Text>
        <Text size="xl" fw={700} mt={4}>{formatoMoneda(datos.resultadoReal)}</Text>
        <Text size="sm" c="dimmed">{`de ${formatoMoneda(datos.resultadoPresupuestado)}`}</Text>
        {datos.desvioPct !== null && <Text size="sm" c={sube ? 'teal' : 'red'} data-variacion={sube ? 'sube' : 'baja'}>{pctTexto(datos.desvioPct)}</Text>}
      </Paper>
    </UnstyledButton>
  );
}

/** E81: tarjeta de un indicador sin variación (disponibilidades, saldo de cuenta). */
export function TarjetaSimple({ titulo, valor, cargando, moneda, destino, sinEjercicio }: { titulo: string; valor: string | null | undefined; cargando?: boolean; moneda?: string; destino: string; sinEjercicio?: boolean }) {
  const navegar = useNavigate();
  // undefined sin cargar = la consulta falló (el error se muestra arriba): no se muestra $ 0,00
  const texto = cargando ? '…' : sinEjercicio ? 'Sin ejercicio' : valor === null ? 'Sin permiso' : valor === undefined ? '—' : formatoMoneda(valor, moneda);
  return (
    <UnstyledButton onClick={() => navegar(destino)}>
      <Paper withBorder p="md" radius="md" h="100%">
        <Text size="xs" c="dimmed" tt="uppercase" fw={600}>{titulo}</Text>
        <Text size="xl" fw={700} mt={4}>{texto}</Text>
      </Paper>
    </UnstyledButton>
  );
}

export function TableroPage() {
  const [mes, setMes] = useState(mesActual());
  const [rango, setRango] = useState(rangoMes(mesActual()));
  const [reexpresar, setReexpresar] = useState(false);
  const [dolares, setDolares] = useState(false);
  const qc = useQueryClient();
  const tableros = useQuery({ queryKey: ['/informes/tableros'], queryFn: () => api<TableroPersonal[]>('/informes/tableros') });
  const [tableroId, setTableroId] = useState<string | null>(null);
  const [elegido, setElegido] = useState(false);
  useEffect(() => {
    if (!elegido && tableros.data) { setTableroId(tableros.data.find((t) => t.predeterminado)?.id ?? null); setElegido(true); }
  }, [tableros.data, elegido]);
  const personal = tableros.data?.find((t) => t.id === tableroId) ?? null;
  const comps = personal?.componentes ?? ESTANDAR;
  const [editor, setEditor] = useState<{ tablero: TableroPersonal | null } | null>(null);
  const q = useQuery({
    queryKey: ['/informes/tablero', rango, reexpresar, dolares],
    queryFn: () => api<Tablero>('/informes/tablero', { query: { ...rango, reexpresar: String(reexpresar && !dolares), ...(dolares ? { moneda: 'USD' } : {}) } }),
    enabled: !!rango.desde && !!rango.hasta,
  });
  const t = q.data;
  const cuentas = comps.filter((c) => c.tipo === 'saldoCuenta').map((c) => c.cuentaContableId!).filter(Boolean);
  const conDisp = comps.some((c) => c.tipo === 'disponibilidades');
  const hastaReal = t?.periodo.hasta ?? rango.hasta;
  const extra = useQuery({
    queryKey: ['/informes/indicadores', hastaReal, dolares, conDisp, cuentas.join(',')],
    queryFn: () => api<Indicadores>('/informes/indicadores', { query: { hasta: hastaReal, disponibilidades: String(conDisp), cuentas: cuentas.join(','), ...(dolares ? { moneda: 'USD' } : {}) } }),
    enabled: !!t && (conDisp || cuentas.length > 0),
  });
  const p = `desde=${rango.desde}&hasta=${rango.hasta}`;
  const elegirMes = (m: string) => { setMes(m); if (m) setRango(rangoMes(m)); };
  const guardado = (id: string | null) => { setEditor(null); setTableroId(id); void qc.invalidateQueries({ queryKey: ['/informes/tableros'] }); };
  const tarjeta = (c: Componente, i: number): ReactNode => {
    if (!t) return null;
    const k = `${c.tipo}-${i}`;
    switch (c.tipo) {
      case 'ventas': return <TarjetaIndicador key={k} titulo="Ventas" valor={t.indicadores.ventas.valor} anterior={t.indicadores.ventas.anterior} formato="moneda" moneda={t.moneda} destino={destinoTarjeta(`/informes/ventas?${p}&agrupar=mes`, reexpresar, dolares)} />;
      case 'margen': return <TarjetaIndicador key={k} titulo="Margen bruto" valor={t.indicadores.margenPct.valor} anterior={t.indicadores.margenPct.anterior} formato="pct" destino={destinoTarjeta(`/informes/margenes?${p}`, reexpresar, dolares)} />;
      case 'cobranzasVencidas': return <TarjetaIndicador key={k} titulo="Cobranzas vencidas" valor={t.indicadores.cobranzasVencidas.valor} formato="moneda" moneda={t.moneda} destino={destinoTarjeta(`/informes/antiguedad?tipo=clientes&fecha=${rango.hasta}`, false, dolares)} />;
      case 'deudaVencida': return <TarjetaIndicador key={k} titulo="Deuda vencida" valor={t.indicadores.deudaVencida.valor} formato="moneda" moneda={t.moneda} destino={destinoTarjeta(`/informes/antiguedad?tipo=proveedores&fecha=${rango.hasta}`, false, dolares)} />;
      case 'stock': return <TarjetaIndicador key={k} titulo="Stock valorizado" valor={t.indicadores.stock.valor} formato="moneda" moneda={t.moneda} destino={destinoTarjeta(`/informes/rotacion?${p}`, false, dolares)} />;
      case 'presupuesto': return t.indicadores.presupuesto ? <TarjetaPresupuesto key={k} datos={t.indicadores.presupuesto} destino={destinoPresupuesto(t.indicadores.presupuesto)} /> : null;
      case 'disponibilidades': return <TarjetaSimple key={k} titulo="Disponibilidades" valor={extra.data?.disponibilidades} cargando={extra.isLoading} moneda={t.moneda} destino="/tesoreria/saldos" />;
      case 'saldoCuenta': {
        const s = extra.data?.cuentas?.find((x) => x.id === c.cuentaContableId);
        return <TarjetaSimple key={k} titulo={s ? `${s.codigo} ${s.nombre}` : 'Saldo de cuenta'} valor={extra.data && extra.data.cuentas === null ? null : s?.saldo} sinEjercicio={!!s && s.saldo === null} cargando={extra.isLoading} moneda={t.moneda} destino="/contabilidad/mayor" />;
      }
      default: return null;
    }
  };
  const grafico = (c: Componente, i: number): ReactNode => {
    if (!t) return null;
    const k = `${c.tipo}-${i}`;
    if (c.tipo === 'ventasPorMes') return (
      <div key={k}>
        <Title order={5} mb="xs">Ventas por mes</Title>
        <CompositeChart h={260} mb="xs" dataKey="mes" data={seriesVentas(t.ventasPorMes)} valueFormatter={(v) => formatoMoneda(v, t.moneda)}
          series={[{ name: 'ventas', label: 'Ventas', color: 'indigo.5', type: 'bar' }, { name: 'margen', label: 'Margen', color: 'teal.6', type: 'line' }]} withLegend />
        <Text size="xs" c="dimmed" mb="lg">Serie: {t.ventasPorMes.length ? `${mesCorto(t.ventasPorMes[0].mes)} a ${mesCorto(t.ventasPorMes[t.ventasPorMes.length - 1].mes)}` : ''}</Text>
      </div>
    );
    if (c.tipo === 'topClientes') return (
      <div key={k}>
        <Title order={5} mb="xs">Principales clientes</Title>
        <BarChart h={Math.max(120, t.topClientes.length * 32)} orientation="vertical" dataKey="nombre" yAxisProps={{ width: 140 }} valueFormatter={(v) => formatoMoneda(v, t.moneda)}
          data={t.topClientes.map((x) => ({ nombre: x.nombre, ventas: Number(x.ventas) }))} series={[{ name: 'ventas', label: 'Ventas', color: 'indigo.5' }]} />
      </div>
    );
    if (c.tipo === 'topArticulos') return (
      <div key={k}>
        <Title order={5} mb="xs">Principales artículos</Title>
        <BarChart h={Math.max(120, t.topArticulos.length * 32)} orientation="vertical" dataKey="nombre" yAxisProps={{ width: 140 }} valueFormatter={(v) => formatoMoneda(v, t.moneda)}
          data={t.topArticulos.map((a) => ({ nombre: `${a.codigo} ${a.descripcion}`, ventas: Number(a.ventas), margen: Number(a.margen) }))}
          series={[{ name: 'ventas', label: 'Ventas', color: 'indigo.5' }, { name: 'margen', label: 'Margen', color: 'teal.6' }]} />
      </div>
    );
    return null;
  };
  const tarjetas = comps.map(tarjeta).filter(Boolean);
  // "Ventas por mes" va a todo el ancho; los demás gráficos de a dos (como el tablero de siempre)
  const anchos = comps.map((c, i) => (c.tipo === 'ventasPorMes' ? grafico(c, i) : null)).filter(Boolean);
  const pares = comps.map((c, i) => (c.tipo !== 'ventasPorMes' ? grafico(c, i) : null)).filter(Boolean);
  const conPresupuesto = comps.some((c) => c.tipo === 'presupuesto') && !!t?.indicadores.presupuesto;
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="md" align="flex-end">
        <Group gap="sm" align="flex-end">
          <Title order={3}>Tablero de dirección</Title>
          <Select aria-label="Tablero" w={200} allowDeselect={false} value={tableroId ?? 'estandar'} onChange={(v) => setTableroId(v === 'estandar' ? null : v)}
            data={[{ value: 'estandar', label: 'Estándar' }, ...(tableros.data ?? []).map((x) => ({ value: x.id, label: x.nombre }))]} />
          {personal && <Button size="xs" variant="light" onClick={() => setEditor({ tablero: personal })}>Personalizar</Button>}
          <Button size="xs" variant="subtle" onClick={() => setEditor({ tablero: null })}>Nuevo tablero</Button>
        </Group>
        <Group gap="sm" align="flex-end">
          <TextInput label="Mes" type="month" w={160} value={mes} onChange={(e) => elegirMes(e.currentTarget.value)} />
          <TextInput label="Desde" type="date" w={160} value={rango.desde} onChange={(e) => { const v = e.currentTarget.value; setMes(''); setRango((r) => ({ ...r, desde: v })); }} />
          <TextInput label="Hasta" type="date" w={160} value={rango.hasta} onChange={(e) => { const v = e.currentTarget.value; setMes(''); setRango((r) => ({ ...r, hasta: v })); }} />
          <Checkbox label="En moneda de hoy" checked={reexpresar} onChange={(e) => { const v = e.currentTarget.checked; setReexpresar(v); if (v) setDolares(false); }} mb={8} />
          <Checkbox label="En dólares" checked={dolares} onChange={(e) => { const v = e.currentTarget.checked; setDolares(v); if (v) setReexpresar(false); }} mb={8} />
        </Group>
      </Group>
      {errorConsulta(q.error)}
      {errorConsulta(extra.error)}
      {t?.aviso && <Alert color="orange" mb="md">{t.aviso}</Alert>}
      {t && <>
        {tarjetas.length > 0 && <SimpleGrid cols={{ base: 1, sm: 2, lg: conPresupuesto ? 3 : Math.min(5, tarjetas.length) }} mb="lg">{tarjetas}</SimpleGrid>}
        {comps.some((c) => c.tipo === 'ventas') && <Text size="sm" c="dimmed" mb="xs">Año anterior: ventas {formatoMoneda(t.indicadores.ventas.anioAnterior, t.moneda)} · margen {pctTexto(t.indicadores.margenPct.anioAnterior)}</Text>}
        {anchos}
        {pares.length > 0 && <SimpleGrid data-testid="graficos-pares" cols={{ base: 1, md: pares.length > 1 ? 2 : 1 }}>{pares}</SimpleGrid>}
      </>}
      {editor && <EditorTablero key={editor.tablero?.id ?? 'nuevo'} tablero={editor.tablero} abierto cerrar={() => setEditor(null)} guardado={guardado} />}
    </Paper>
  );
}
