import { Alert, Button, Checkbox, Group, NumberInput, Paper, PasswordInput, SimpleGrid, Stack, Text, Textarea, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useOperacionVentas } from '../ventas/comun';

export interface ConfigCorreoWeb {
  servidor: string | null; puerto: number; seguro: boolean; usuario: string | null; remitenteNombre: string | null; remitenteEmail: string | null; asunto: string; cuerpo: string; claveCargada: boolean;
  // E117
  asuntoComprobante?: string | null; cuerpoComprobante?: string | null; asuntoRecibo?: string | null; cuerpoRecibo?: string | null; confirmacionLectura?: boolean; pausaMasivoSeg?: number;
}

/** E117: servicios de envío por SMTP; completan servidor y puerto (el usuario y la clave los da el proveedor). */
export const PROVEEDORES: { nombre: string; servidor: string; puerto: number; seguro: boolean; ayuda: string }[] = [
  { nombre: 'SendGrid', servidor: 'smtp.sendgrid.net', puerto: 587, seguro: false, ayuda: 'Usuario "apikey" y como clave la API key' },
  { nombre: 'Mailgun', servidor: 'smtp.mailgun.org', puerto: 587, seguro: false, ayuda: 'Usuario y clave SMTP del dominio en Mailgun' },
  { nombre: 'Amazon SES', servidor: 'email-smtp.us-east-1.amazonaws.com', puerto: 587, seguro: false, ayuda: 'Credenciales SMTP de SES; ajuste la región del servidor' },
  { nombre: 'Brevo', servidor: 'smtp-relay.brevo.com', puerto: 587, seguro: false, ayuda: 'Usuario y clave SMTP de Brevo' },
  { nombre: 'Gmail', servidor: 'smtp.gmail.com', puerto: 587, seguro: false, ayuda: 'La cuenta de Gmail y una contraseña de aplicación' },
  { nombre: 'Microsoft 365', servidor: 'smtp.office365.com', puerto: 587, seguro: false, ayuda: 'La cuenta de Microsoft 365 con SMTP autenticado habilitado' },
];
const PLANTILLAS_E117 = { asuntoComprobante: '{comprobante} - {empresa}', cuerpoComprobante: '', asuntoRecibo: '{recibo} - {empresa}', cuerpoRecibo: '' };
type DatosGuardar = Omit<ConfigCorreoWeb, 'claveCargada' | 'servidor' | 'usuario' | 'remitenteNombre' | 'remitenteEmail'> & { servidor: string; usuario: string; remitenteNombre: string; remitenteEmail: string; clave?: string };
type Plantilla = 'asuntoComprobante' | 'cuerpoComprobante' | 'asuntoRecibo' | 'cuerpoRecibo';

/** Formulario del correo saliente: la clave nunca se muestra; vacía, se conserva la actual. */
export function FormConfigCorreo({ inicial, onGuardar, enviando }: { inicial: ConfigCorreoWeb; onGuardar: (d: DatosGuardar) => void; enviando?: boolean }) {
  const [v, setV] = useState({ servidor: inicial.servidor ?? '', puerto: inicial.puerto, seguro: inicial.seguro, usuario: inicial.usuario ?? '', remitenteNombre: inicial.remitenteNombre ?? '', remitenteEmail: inicial.remitenteEmail ?? '', asunto: inicial.asunto, cuerpo: inicial.cuerpo,
    asuntoComprobante: inicial.asuntoComprobante ?? PLANTILLAS_E117.asuntoComprobante, cuerpoComprobante: inicial.cuerpoComprobante ?? '', asuntoRecibo: inicial.asuntoRecibo ?? PLANTILLAS_E117.asuntoRecibo, cuerpoRecibo: inicial.cuerpoRecibo ?? '',
    confirmacionLectura: inicial.confirmacionLectura ?? false, pausaMasivoSeg: inicial.pausaMasivoSeg ?? 0 });
  const [ayuda, setAyuda] = useState('');
  const [clave, setClave] = useState('');
  const campo = (k: 'servidor' | 'usuario' | 'remitenteNombre' | 'remitenteEmail' | 'asunto', etiqueta: string) => <TextInput label={etiqueta} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.currentTarget.value })} />;
  const plantilla = (k: Plantilla, etiqueta: string, largo = false) => largo
    ? <Textarea label={etiqueta} autosize minRows={4} value={v[k]} onChange={(e) => { const x = e.currentTarget.value; setV((s) => ({ ...s, [k]: x })); }} />
    : <TextInput label={etiqueta} value={v[k]} onChange={(e) => { const x = e.currentTarget.value; setV((s) => ({ ...s, [k]: x })); }} />;
  return (
    <Stack>
      <Group gap="xs">
        <Text size="sm">Servicio:</Text>
        {PROVEEDORES.map((p) => <Button key={p.nombre} size="compact-xs" variant="default" onClick={() => { setV((s) => ({ ...s, servidor: p.servidor, puerto: p.puerto, seguro: p.seguro })); setAyuda(p.ayuda); }}>{p.nombre}</Button>)}
      </Group>
      {ayuda && <Text size="xs" c="dimmed">{ayuda}</Text>}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {campo('servidor', 'Servidor SMTP')}
        <Group grow>
          <NumberInput label="Puerto" min={1} max={65535} value={v.puerto} onChange={(x) => setV({ ...v, puerto: Number(x) || 587 })} />
          <Checkbox mt="lg" label="TLS directo (puerto 465)" checked={v.seguro} onChange={(e) => setV({ ...v, seguro: e.currentTarget.checked })} />
        </Group>
        {campo('usuario', 'Usuario')}
        <PasswordInput label="Clave" value={clave} onChange={(e) => setClave(e.currentTarget.value)} description={inicial.claveCargada ? 'Dejar vacío para conservar la actual' : undefined} />
        {campo('remitenteNombre', 'Nombre del remitente')}
        {campo('remitenteEmail', 'Email del remitente')}
      </SimpleGrid>
      {campo('asunto', 'Asunto')}
      <Textarea label="Texto del mail" autosize minRows={6} value={v.cuerpo} onChange={(e) => setV({ ...v, cuerpo: e.currentTarget.value })} />
      <Text size="xs" c="dimmed">Variables: {'{cliente}'}, {'{vencido}'}, {'{porVencer}'}, {'{diasAtraso}'}, {'{empresa}'}</Text>
      <Title order={5}>Facturas y notas</Title>
      {plantilla('asuntoComprobante', 'Asunto de comprobantes')}
      {plantilla('cuerpoComprobante', 'Texto de comprobantes', true)}
      <Text size="xs" c="dimmed">Variables: {'{cliente}'}, {'{comprobante}'}, {'{total}'}, {'{vencimiento}'}, {'{empresa}'}. Vacío usa el texto por defecto.</Text>
      <Title order={5}>Recibos</Title>
      {plantilla('asuntoRecibo', 'Asunto de recibos')}
      {plantilla('cuerpoRecibo', 'Texto de recibos', true)}
      <Text size="xs" c="dimmed">Variables: {'{cliente}'}, {'{recibo}'}, {'{total}'}, {'{empresa}'}. Vacío usa el texto por defecto.</Text>
      <Group grow align="flex-end">
        <Checkbox label="Pedir confirmación de lectura" description="Solicita acuse al cliente; con la URL pública configurada también registra la apertura" checked={v.confirmacionLectura} onChange={(e) => { const x = e.currentTarget.checked; setV((s) => ({ ...s, confirmacionLectura: x })); }} />
        <NumberInput label="Pausa entre mails masivos (segundos)" min={0} max={10} value={v.pausaMasivoSeg} onChange={(x) => setV((s) => ({ ...s, pausaMasivoSeg: Math.min(10, Math.max(0, Number(x) || 0)) }))} />
      </Group>
      <Group justify="flex-end">
        <Button loading={enviando} disabled={!v.servidor.trim() || !v.usuario.trim() || !v.remitenteNombre.trim() || !v.remitenteEmail.trim() || !v.asunto.trim() || !v.cuerpo.trim() || (!inicial.claveCargada && !clave)} onClick={() => onGuardar({ ...v, cuerpoComprobante: v.cuerpoComprobante.trim() || null, cuerpoRecibo: v.cuerpoRecibo.trim() || null, asuntoComprobante: v.asuntoComprobante.trim() || null, asuntoRecibo: v.asuntoRecibo.trim() || null, ...(clave ? { clave } : {}) })}>Guardar</Button>
      </Group>
    </Stack>
  );
}

export function ConfigCorreoPage() {
  const op = useOperacionVentas();
  const q = useQuery({ queryKey: ['/correo/configuracion'], queryFn: () => api<ConfigCorreoWeb>('/correo/configuracion') });
  const [destino, setDestino] = useState('');
  const [version, setVersion] = useState(0);
  return (
    <Stack>
      <Paper withBorder p="md" radius="md">
        <Title order={3} mb="md">Configuración de correo</Title>
        {op.error && <Alert color="red" mb="sm">{op.error}</Alert>}
        {q.data && <FormConfigCorreo key={version} inicial={q.data} enviando={op.enviando} onGuardar={async (d) => { if (await op.ejecutar(() => api('/correo/configuracion', { metodo: 'PUT', body: d }), () => 'Configuración guardada')) setVersion((n) => n + 1); }} />}
      </Paper>
      {q.data?.claveCargada && (
        <Paper withBorder p="md" radius="md">
          <Title order={4} mb="sm">Enviar un mail de prueba</Title>
          <Group align="flex-end">
            <TextInput label="Destinatario" value={destino} onChange={(e) => setDestino(e.currentTarget.value)} w={280} />
            <Button variant="light" loading={op.enviando} disabled={!destino} onClick={() => void op.ejecutar(() => api('/correo/prueba', { metodo: 'POST', body: { destinatario: destino } }), () => `Mail de prueba enviado a ${destino}`)}>Enviar prueba</Button>
          </Group>
        </Paper>
      )}
    </Stack>
  );
}
