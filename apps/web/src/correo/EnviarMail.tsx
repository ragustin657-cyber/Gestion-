import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { useState } from 'react';
import { api } from '../api/cliente';
import { useOperacionVentas } from '../ventas/comun';

/** E117: manda un comprobante o recibo por mail; vacíos, el destinatario es el email del cliente y el texto el de la plantilla. */
export function BotonEnviarMail({ ruta, email, size = 'xs' }: { ruta: string; email?: string | null; size?: string }) {
  const op = useOperacionVentas();
  const [abierto, setAbierto] = useState(false);
  const [v, setV] = useState({ destinatario: '', asunto: '', cuerpo: '' });
  const enviar = async () => {
    const body = { destinatario: v.destinatario.trim() || null, asunto: v.asunto.trim() || null, cuerpo: v.cuerpo.trim() || null };
    const r = await op.ejecutar(() => api<{ destinatario: string }>(ruta, { metodo: 'POST', body }), (x) => `Mail enviado a ${x.destinatario}`);
    if (r) { setAbierto(false); setV({ destinatario: '', asunto: '', cuerpo: '' }); }
  };
  return (
    <>
      <Button size={size} variant="light" onClick={() => { op.setError(''); setAbierto(true); }}>Enviar por mail</Button>
      <Modal opened={abierto} onClose={() => setAbierto(false)} title="Enviar por mail">
        <Stack>
          <TextInput label="Destinatario" placeholder={email ?? 'El cliente no tiene email'} value={v.destinatario} onChange={(e) => { const x = e.currentTarget.value; setV((s) => ({ ...s, destinatario: x })); }} />
          <TextInput label="Asunto" placeholder="El de la plantilla" value={v.asunto} onChange={(e) => { const x = e.currentTarget.value; setV((s) => ({ ...s, asunto: x })); }} />
          <Textarea label="Texto" placeholder="El de la plantilla" autosize minRows={3} value={v.cuerpo} onChange={(e) => { const x = e.currentTarget.value; setV((s) => ({ ...s, cuerpo: x })); }} />
          <Text size="xs" c="dimmed">El PDF va adjunto. Las variables de la plantilla también se reemplazan en un texto propio.</Text>
          {op.error && <Alert color="red">{op.error}</Alert>}
          <Group justify="flex-end"><Button loading={op.enviando} disabled={!v.destinatario.trim() && !email} onClick={() => void enviar()}>Enviar</Button></Group>
        </Stack>
      </Modal>
    </>
  );
}
