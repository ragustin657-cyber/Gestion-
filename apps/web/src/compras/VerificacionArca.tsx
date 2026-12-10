import { Alert, Badge, Button, Group, Modal, Select, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ErrorApi } from '../api/cliente';
import { useAuth } from '../auth/AuthContext';
import { formatoFecha } from './formato';

/** E69: estado de la constatación del comprobante de compra contra ARCA. */
export type EstadoVerificacion = 'VERIFICADO' | 'OBSERVADO' | 'SIN_VERIFICAR';
export const ESTADOS_VERIFICACION: Record<EstadoVerificacion, { corta: string; larga: string; filtro: string; color: string }> = {
  VERIFICADO: { corta: 'Verificado', larga: 'Verificado en ARCA', filtro: 'Verificados', color: 'green' },
  OBSERVADO: { corta: 'Observado', larga: 'Observado en ARCA', filtro: 'Observados', color: 'red' },
  SIN_VERIFICAR: { corta: 'Sin verificar', larga: 'Sin verificar en ARCA', filtro: 'Sin verificar', color: 'yellow' },
};
export const MODOS_AUTORIZACION = ['CAE', 'CAEA', 'CAI'];

export function InsigniaArca({ estado, larga = false }: { estado: EstadoVerificacion | null | undefined; larga?: boolean }) {
  if (!estado) return null;
  const e = ESTADOS_VERIFICACION[estado];
  return <Badge size="sm" variant="light" color={e.color}>{larga ? e.larga : e.corta}</Badge>;
}

export interface ConVerificacion {
  id: string; tipo: string; letra: string; estado: string;
  codigoAutorizacion?: string | null; modoAutorizacion?: string | null;
  verificacionArca?: EstadoVerificacion | null; verificacionDetalle?: string | null; verificadoEn?: string | null;
}

/** Factura, nota de débito o de crédito con letra: tienen código de autorización consultable. */
export const correspondeVerificar = (c: Pick<ConVerificacion, 'tipo' | 'letra'>) => ['FACTURA', 'NOTA_DEBITO', 'NOTA_CREDITO'].includes(c.tipo) && !!c.letra;

/** Bloque del detalle: código, estado con motivo y fecha, y los botones para reintentar y corregir el código. */
export function PanelVerificacionArca({ c }: { c: ConVerificacion }) {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [modo, setModo] = useState('CAE');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  if (!correspondeVerificar(c)) return null;
  const editable = c.estado === 'CONFIRMADO' && puede('fc.crear');

  async function llamar(ruta: string, metodo: 'POST' | 'PATCH', body?: unknown) {
    setError('');
    setOcupado(true);
    try {
      const r = await api<ConVerificacion>(`/compras/comprobantes/${c.id}/${ruta}`, { metodo, body });
      const e = r.verificacionArca ? ESTADOS_VERIFICACION[r.verificacionArca] : null;
      notifications.show({ color: e?.color === 'green' ? 'green' : 'yellow', message: e ? `${e.larga}${r.verificacionDetalle ? `: ${r.verificacionDetalle}` : ''}` : 'Listo' });
      setCorrigiendo(false);
      void qc.invalidateQueries({ queryKey: ['/compras/comprobantes'] });
    } catch (x) {
      setError(x instanceof ErrorApi ? x.mensaje : 'Error inesperado');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Text size="sm">{c.codigoAutorizacion ? `${c.modoAutorizacion ?? 'CAE'} ${c.codigoAutorizacion}` : 'Sin código de autorización'}</Text>
        <InsigniaArca estado={c.verificacionArca} larga />
        {c.verificadoEn && <Text size="xs" c="dimmed">Consultado el {formatoFecha(c.verificadoEn)}</Text>}
      </Group>
      {c.verificacionDetalle && <Text size="sm" c={c.verificacionArca === 'VERIFICADO' ? 'dimmed' : undefined}>{c.verificacionDetalle}</Text>}
      {error && !corrigiendo && <Alert color="red">{error}</Alert>}
      {editable && (
        <Group gap="xs">
          <Button size="xs" variant="light" loading={ocupado && !corrigiendo} onClick={() => llamar('verificar-arca', 'POST')}>Verificar en ARCA</Button>
          <Button size="xs" variant="subtle" onClick={() => { setCodigo(c.codigoAutorizacion ?? ''); setModo(c.modoAutorizacion ?? 'CAE'); setError(''); setCorrigiendo(true); }}>Corregir CAE</Button>
        </Group>
      )}
      <Modal opened={corrigiendo} onClose={() => setCorrigiendo(false)} title="Corregir CAE">
        <Stack>
          <Group grow align="flex-end">
            <Select label="Modo" data={MODOS_AUTORIZACION} value={modo} allowDeselect={false} onChange={(v) => setModo(v ?? 'CAE')} />
            <TextInput label="Código de autorización" inputMode="numeric" maxLength={14} value={codigo} onChange={(e) => setCodigo(e.currentTarget.value)} />
          </Group>
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button loading={ocupado} disabled={!/^\d{14}$/.test(codigo.trim())} onClick={() => llamar('autorizacion', 'PATCH', { codigoAutorizacion: codigo.trim(), modoAutorizacion: modo })}>Guardar y verificar</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
