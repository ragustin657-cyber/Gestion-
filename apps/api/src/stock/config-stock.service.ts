import { Injectable } from '@nestjs/common';
import type { ModoStockNegativo } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';

@Injectable()
export class ConfigStockService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Modo de stock negativo de la empresa (sin configuración: BLOQUEAR). */
  async modo(tx: TxEmpresa): Promise<ModoStockNegativo> {
    return (await tx.configStock.findFirst())?.stockNegativo ?? 'BLOQUEAR';
  }

  /** E61: salida de lotes vencidos (sin configuración: AVISAR). */
  async modoVencidos(tx: TxEmpresa): Promise<ModoStockNegativo> {
    return (await tx.configStock.findFirst())?.lotesVencidos ?? 'AVISAR';
  }

  async obtener() {
    return { stockNegativo: await this.modo(this.tenant.db), lotesVencidos: await this.modoVencidos(this.tenant.db) };
  }

  guardar(d: { stockNegativo?: ModoStockNegativo; lotesVencidos?: ModoStockNegativo }) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const datos = { ...(d.stockNegativo ? { stockNegativo: d.stockNegativo } : {}), ...(d.lotesVencidos ? { lotesVencidos: d.lotesVencidos } : {}) };
      const c = await tx.configStock.upsert({ where: { empresaId }, create: { empresaId, ...datos }, update: datos });
      await this.auditoria.registrar(tx, { entidad: 'ConfigStock', entidadId: empresaId, accion: 'MODIFICAR', datos });
      return { stockNegativo: c.stockNegativo, lotesVencidos: c.lotesVencidos };
    });
  }
}
