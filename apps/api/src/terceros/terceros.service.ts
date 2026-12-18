import { vendedorActivo } from '../ventas/comisiones/vendedor-activo';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizarCuit } from '@gestion/shared';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { conUnicidad } from '../comun/errores';
import { paginacion } from '../comun/paginado';
import { NumeracionService } from '../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { AltaTercero, IibbTercero, ModTercero } from './dto';

const CUIT_DUPLICADO = 'Ya existe un proveedor o cliente con ese CUIT';

export interface FiltroTerceros {
  tipo?: 'proveedor' | 'cliente';
  q?: string;
  activo?: string;
  pagina?: string;
  porPagina?: string;
  ids?: string[];
}

@Injectable()
export class TercerosService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
    private readonly numeracion: NumeracionService,
  ) {}

  async listar(f: FiltroTerceros) {
    const q = f.q?.trim();
    const digitos = q ? normalizarCuit(q) : '';
    const where: Prisma.TerceroWhereInput = f.ids ? { id: { in: f.ids } } : {
      esProveedor: f.tipo === 'proveedor' ? true : undefined,
      esCliente: f.tipo === 'cliente' ? true : undefined,
      activo: f.activo === undefined || f.activo === '' ? undefined : f.activo === 'true',
      OR: q
        ? [
            { razonSocial: { contains: q, mode: 'insensitive' } },
            { nombreFantasia: { contains: q, mode: 'insensitive' } },
            ...(digitos ? [{ cuit: { contains: digitos } }] : []),
            ...(/^\d{1,9}$/.test(q) ? [{ codigo: Number(q) }] : []),
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.tenant.db.tercero.findMany({ where, orderBy: { razonSocial: 'asc' }, ...(f.ids ? {} : paginacion(f)) }),
      this.tenant.db.tercero.count({ where }),
    ]);
    return { items, total };
  }

  async obtener(id: string) {
    const t = await this.tenant.db.tercero.findUnique({
      where: { id },
      include: { iibb: { orderBy: { jurisdiccion: 'asc' } } },
    });
    if (!t) throw new NotFoundException('Proveedor o cliente no encontrado');
    return t;
  }

  private async verificarLista(tx: TxEmpresa, id: string | null | undefined) {
    if (id && !(await tx.listaPrecios.findUnique({ where: { id } }))) throw new BadRequestException('Lista de precios inexistente');
  }

  private async verificarVendedor(tx: TxEmpresa, id: string | null | undefined) {
    if (id) await vendedorActivo(tx, id);
  }

  /** E112: cobrador existente y activo. */
  private async verificarCobrador(tx: TxEmpresa, id: string | null | undefined) {
    if (!id) return;
    const c = await tx.cobrador.findUnique({ where: { id } });
    if (!c || !c.activo) throw new BadRequestException('Cobrador inválido');
  }

  crear(d: AltaTercero) {
    return conUnicidad(CUIT_DUPLICADO, () =>
      this.tenant.transaccion(async (tx) => {
        await this.verificarLista(tx, d.listaPreciosId);
        await this.verificarVendedor(tx, d.vendedorId);
        await this.verificarCobrador(tx, d.cobradorId);
        await this.verificarRegimenes(tx, d);
        const codigo = await this.numeracion.siguiente(tx, 'TERCERO', 0);
        const t = await tx.tercero.create({
          data: { ...d, email: d.email || null, empresaId: this.tenant.empresaId, codigo },
        });
        await this.auditoria.registrar(tx, { entidad: 'Tercero', entidadId: t.id, accion: 'CREAR', datos: d });
        return t;
      }),
    );
  }

  modificar(id: string, d: ModTercero) {
    return conUnicidad(CUIT_DUPLICADO, () =>
      this.tenant.transaccion(async (tx) => {
        await this.verificarLista(tx, d.listaPreciosId);
        await this.verificarRegimenes(tx, d);
        // Solo se valida un vendedor nuevo: uno que quedó inactivo no traba la edición del resto de los datos
        const actual = await tx.tercero.findUnique({ where: { id }, select: { vendedorId: true, cobradorId: true, esProveedor: true, esCliente: true } });
        // E121: con el resto de lo guardado, sigue siendo proveedor, cliente o ambos
        if (actual && !(d.esProveedor ?? actual.esProveedor) && !(d.esCliente ?? actual.esCliente))
          throw new BadRequestException({ statusCode: 400, message: 'Debe ser proveedor, cliente o ambos', campos: { esProveedor: 'Debe ser proveedor, cliente o ambos' } });
        if (d.vendedorId !== actual?.vendedorId) await this.verificarVendedor(tx, d.vendedorId);
        if (d.cobradorId !== actual?.cobradorId) await this.verificarCobrador(tx, d.cobradorId);
        const t = await tx.tercero.update({
          where: { id },
          data: { ...d, email: d.email === '' ? null : d.email, diasPago: 'diasPago' in d ? (d.diasPago ?? 0) : undefined },
        });
        await this.auditoria.registrar(tx, { entidad: 'Tercero', entidadId: id, accion: 'MODIFICAR', datos: d });
        return t;
      }),
    );
  }

  reemplazarIibb(id: string, lista: IibbTercero) {
    return this.tenant.transaccion(async (tx) => {
      const t = await tx.tercero.findUnique({ where: { id } });
      if (!t) throw new NotFoundException('Proveedor o cliente no encontrado');
      await tx.terceroIibb.deleteMany({ where: { terceroId: id } });
      await tx.terceroIibb.createMany({
        data: lista.map((l) => ({ ...l, terceroId: id, empresaId: this.tenant.empresaId })),
      });
      await this.auditoria.registrar(tx, { entidad: 'Tercero', entidadId: id, accion: 'MODIFICAR', datos: { iibb: lista } });
      return tx.terceroIibb.findMany({ where: { terceroId: id }, orderBy: { jurisdiccion: 'asc' } });
    });
  }

  /** Los regímenes de IVA y SUSS de la ficha tienen que ser de la empresa (E35). */
  private async verificarRegimenes(tx: TxEmpresa, d: { regimenIvaId?: string | null; regimenSussId?: string | null }) {
    if (d.regimenIvaId && !(await tx.regimenIva.findUnique({ where: { id: d.regimenIvaId } }))) throw new BadRequestException('Régimen de IVA inexistente');
    if (d.regimenSussId && !(await tx.regimenSuss.findUnique({ where: { id: d.regimenSussId } }))) throw new BadRequestException('Régimen de SUSS inexistente');
  }
}
