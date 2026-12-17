import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SIEMPRE_HABILITADAS } from './habilitadas';
import { Prisma } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { conUnicidad } from '../comun/errores';
import { TenantPrisma } from '../prisma/tenant-prisma.service';

const fechaAR = (f: Date) =>
  `${String(f.getUTCDate()).padStart(2, '0')}/${String(f.getUTCMonth() + 1).padStart(2, '0')}/${f.getUTCFullYear()}`;

@Injectable()
export class MonedasService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Las habilitadas de la empresa; con `todas`, el catálogo completo con la marca de habilitada (E118). */
  async monedas(todas = false) {
    const catalogo = await this.tenant.db.moneda.findMany({ orderBy: { codigo: 'asc' } });
    const propias = new Set((await this.tenant.db.monedaEmpresa.findMany()).map((m) => m.monedaCodigo));
    const conMarca = catalogo.map((m) => ({ ...m, habilitada: SIEMPRE_HABILITADAS.includes(m.codigo) || propias.has(m.codigo) }));
    return todas ? conMarca : conMarca.filter((m) => m.habilitada);
  }

  /** Habilita o deshabilita una moneda en la empresa; lo ya cargado en esa moneda no cambia. */
  async habilitar(codigo: string, habilitada: boolean) {
    const m = await this.tenant.db.moneda.findUnique({ where: { codigo } });
    if (!m) throw new NotFoundException('Moneda inexistente');
    if (SIEMPRE_HABILITADAS.includes(codigo)) throw new BadRequestException('ARS y USD están siempre habilitadas');
    return this.tenant.transaccion(async (tx) => {
      if (habilitada) await tx.monedaEmpresa.upsert({ where: { empresaId_monedaCodigo: { empresaId: this.tenant.empresaId, monedaCodigo: codigo } }, create: { empresaId: this.tenant.empresaId, monedaCodigo: codigo }, update: {} });
      else await tx.monedaEmpresa.deleteMany({ where: { monedaCodigo: codigo } });
      await this.auditoria.registrar(tx, { entidad: 'Moneda', entidadId: codigo, accion: 'MODIFICAR', datos: { habilitada } });
      return { ...m, habilitada };
    });
  }

  /** Cotización de la moneda a una fecha: la de ese día o la última anterior. ARS = 1. */
  async cotizacion(monedaCodigo: string, fecha: Date): Promise<Prisma.Decimal> {
    if (monedaCodigo === 'ARS') return new Prisma.Decimal(1);
    const c = await this.tenant.db.cotizacion.findFirst({
      where: { monedaCodigo, fecha: { lte: fecha } },
      orderBy: { fecha: 'desc' },
    });
    if (!c) throw new BadRequestException(`No hay cotización de ${monedaCodigo} para el ${fechaAR(fecha)}`);
    return c.valor;
  }

  listarCotizaciones(monedaCodigo?: string) {
    return this.tenant.db.cotizacion.findMany({
      where: { monedaCodigo: monedaCodigo || undefined },
      orderBy: { fecha: 'desc' },
      take: 200,
    });
  }

  crearCotizacion(d: { monedaCodigo: string; fecha: Date; valor: number }) {
    return conUnicidad('Ya hay una cotización cargada para esa moneda y fecha', () =>
      this.tenant.transaccion(async (tx) => {
        // Revisión E118: también de monedas deshabilitadas, para aplicar lo pendiente a la cotización del día
        if (!(await tx.moneda.findUnique({ where: { codigo: d.monedaCodigo } }))) throw new BadRequestException('Moneda inexistente');
        const c = await tx.cotizacion.create({ data: { ...d, empresaId: this.tenant.empresaId } });
        await this.auditoria.registrar(tx, { entidad: 'Cotizacion', entidadId: c.id, accion: 'CREAR', datos: d });
        return c;
      }),
    );
  }
}
