import { Badge, Checkbox, Table, Text } from '@mantine/core';
import { formatoFecha } from '../compras/formato';

/** Nivel del circuito de aprobación de una orden, tal como lo devuelve la API (E68). */
export interface NivelFirma {
  nombre: string; rolIds: string[]; firmadoPor?: string; firmadoPorNombre?: string; firmadoEn?: string; autoaprobacion?: boolean;
}
/** Campos de aprobación que el detalle de una OC/OP trae. */
export interface ConFirmas { circuito?: NivelFirma[] | null; nivelActual?: number; puedoFirmar?: boolean }

/** Texto del botón de firma: "Firmar (Nivel)" si quedan niveles después del actual; "Aprobar" en el último. */
export function etiquetaFirma(o: ConFirmas): string {
  const c = o.circuito ?? [];
  const i = o.nivelActual ?? -1;
  return i >= 0 && i < c.length - 1 ? `Firmar (${c[i].nombre})` : 'Aprobar';
}

/** Nombre del nivel que falta firmar (primero sin firma). */
export function nivelPendiente(c: NivelFirma[] | null | undefined): string {
  return c?.find((n) => !n.firmadoPor)?.nombre ?? '';
}

/** Firmas de la orden: cada nivel con quién firmó y cuándo; "Pendiente" desde el actual. */
export function Firmas({ circuito, nivelActual }: { circuito: NivelFirma[]; nivelActual: number }) {
  return (
    <Table withTableBorder>
      <Table.Thead><Table.Tr><Table.Th>Nivel</Table.Th><Table.Th>Firmó</Table.Th><Table.Th>Fecha</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>
        {circuito.map((n, i) => (
          <Table.Tr key={i}>
            <Table.Td>{n.nombre}{i === nivelActual && <Badge ml="xs" size="xs" variant="light">Le toca</Badge>}</Table.Td>
            {n.firmadoPor ? (
              <>
                <Table.Td>{n.firmadoPorNombre ?? n.firmadoPor}{n.autoaprobacion && <Text span size="xs" c="dimmed"> (autoaprobación)</Text>}</Table.Td>
                <Table.Td>{formatoFecha(n.firmadoEn)}</Table.Td>
              </>
            ) : (
              <><Table.Td><Text span c="dimmed">Pendiente</Text></Table.Td><Table.Td /></>
            )}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** Casilla de las bandejas de aprobación: por defecto solo las que le toca firmar al usuario. */
export function VerTodas({ todas, onChange }: { todas: boolean; onChange: (v: boolean) => void }) {
  return <Checkbox label="Ver todas las pendientes" checked={todas} onChange={(e) => onChange(e.currentTarget.checked)} />;
}

/** Filtros de la bandeja: paraMi por defecto; todas las pendientes con la casilla. */
export const filtrosBandeja = (todas: boolean): Record<string, string> => (todas ? { estado: 'PENDIENTE_APROBACION' } : { paraMi: 'true' });
