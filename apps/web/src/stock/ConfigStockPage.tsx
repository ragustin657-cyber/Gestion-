import { Button, Checkbox, Group, Modal, Paper, Radio, Stack, Text, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/cliente';
import { useOperacion } from '../tesoreria/comun';

export function ConfigStockPage() {
  const qc = useQueryClient();
  const op = useOperacion();
  const q = useQuery({ queryKey: ['/stock/config'], queryFn: () => api<{ stockNegativo: string; lotesVencidos?: string; costoPorDeposito?: boolean }>('/stock/config') });
  // E62: costo promedio propio de cada depósito (al encenderlo pide confirmación)
  const [porDeposito, setPorDeposito] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [modo, setModo] = useState('BLOQUEAR');
  const [vencidos, setVencidos] = useState('AVISAR');
  useEffect(() => { if (q.data) { setModo(q.data.stockNegativo); setVencidos(q.data.lotesVencidos ?? 'AVISAR'); setPorDeposito(!!q.data.costoPorDeposito); } }, [q.data]);
  const guardar = async () => {
    if (await op.ejecutar(() => api('/stock/config', { metodo: 'PUT', body: { stockNegativo: modo, lotesVencidos: vencidos, costoPorDeposito: porDeposito } }), () => 'Configuración guardada')) void qc.invalidateQueries({ queryKey: ['/stock/config'] });
  };
  return (
    <Paper withBorder p="md" radius="md">
      <Title order={3} mb="md">Configuración de stock</Title>
      <Radio.Group label="Si se factura o se saca más de lo que hay en stock" value={modo} onChange={setModo}>
        <Stack mt="xs">
          <Radio value="BLOQUEAR" label="Bloquear la operación" />
          <Radio value="AVISAR" label="Permitir con aviso (el stock queda negativo)" />
        </Stack>
      </Radio.Group>
      <Radio.Group mt="md" label="Si se saca un lote vencido" value={vencidos} onChange={setVencidos}>
        <Stack mt="xs">
          <Radio value="AVISAR" label="Permitir con aviso" />
          <Radio value="BLOQUEAR" label="Bloquear la operación" />
        </Stack>
      </Radio.Group>
      <Checkbox mt="md" label="Costo promedio por depósito" description="Cada depósito lleva su propio costo promedio; las salidas salen al costo de su depósito"
        checked={porDeposito} onChange={(e) => { if (e.currentTarget.checked && !q.data?.costoPorDeposito) setConfirmar(true); else setPorDeposito(e.currentTarget.checked); }} />
      <Modal opened={confirmar} onClose={() => setConfirmar(false)} title="Costo promedio por depósito">
        <Text size="sm">Se valuará el stock de cada depósito al costo promedio actual</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setConfirmar(false)}>Cancelar</Button>
          <Button onClick={() => { setPorDeposito(true); setConfirmar(false); }}>Confirmar</Button>
        </Group>
      </Modal>
      {op.alerta}
      <Group mt="md"><Button loading={op.enviando} onClick={() => void guardar()}>Guardar</Button></Group>
    </Paper>
  );
}
