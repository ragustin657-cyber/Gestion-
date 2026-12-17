import type { Permiso } from '@gestion/shared';

export interface NodoMenu {
  titulo: string;
  ruta?: string;
  permiso?: Permiso;
  /** Alcanza con uno de estos permisos. */
  permisoAlguno?: Permiso[];
  proximamente?: boolean;
  /** Solo para el administrador general del sistema. */
  soloSuperadmin?: boolean;
  hijos?: NodoMenu[];
}

export const MENU: NodoMenu[] = [
  {
    titulo: 'Registraciones',
    hijos: [
      {
        titulo: 'Compras y Cuentas a Pagar',
        hijos: [
          { titulo: 'Orden de compra', ruta: '/compras/oc/nueva', permiso: 'oc.crear' },
          { titulo: 'Aprobación de OC', ruta: '/compras/oc/aprobacion', permiso: 'oc.aprobar' },
          { titulo: 'Informe de recepción', ruta: '/compras/recepcion', permiso: 'ir.crear' },
          { titulo: 'Factura de proveedor', ruta: '/compras/factura', permiso: 'fc.crear' },
          { titulo: 'Despacho de importación', ruta: '/compras/despacho', permiso: 'fc.crear' },
          { titulo: 'Devolución al proveedor', ruta: '/compras/devolucion-proveedor', permiso: 'fc.crear' },
        ],
      },
      {
        titulo: 'Pagos',
        hijos: [
          { titulo: 'Orden de pago', ruta: '/pagos/op/nueva', permiso: 'op.crear' },
          { titulo: 'Aprobación de OP', ruta: '/pagos/op/aprobacion', permiso: 'op.aprobar' },
          { titulo: 'Pago de OP', ruta: '/pagos/pago', permiso: 'pago.ejecutar' },
        ],
      },
      {
        titulo: 'Ventas y Cuentas a Cobrar',
        hijos: [
          { titulo: 'Pedido de venta', ruta: '/ventas/pedido', permiso: 'pedido.gestionar' },
          { titulo: 'Remito', ruta: '/ventas/remito', permiso: 'pedido.gestionar' },
          { titulo: 'Remito de devolución', ruta: '/ventas/remito-devolucion', permiso: 'pedido.gestionar' },
          { titulo: 'Comprobante de venta', ruta: '/ventas/comprobante', permiso: 'venta.emitir' },
          { titulo: 'Facturación por lotes', ruta: '/ventas/facturacion-lotes', permiso: 'venta.emitir' },
          { titulo: 'Recibo', ruta: '/ventas/recibo', permiso: 'cobro.registrar' },
          { titulo: 'Aplicación de cobros', ruta: '/ventas/aplicacion', permiso: 'cobro.registrar' },
          { titulo: 'Cobranzas', ruta: '/ventas/cobranzas', permisoAlguno: ['venta.ver', 'cobranzas.gestionar'] },
          { titulo: 'Intereses por mora', ruta: '/ventas/intereses', permiso: 'intereses.liquidar' },
          { titulo: 'Configuración de correo', ruta: '/ventas/correo', permiso: 'correo.configurar' },
          { titulo: 'Correos enviados', ruta: '/ventas/correos-enviados', permisoAlguno: ['venta.ver', 'correo.configurar'] },
        ],
      },
      {
        titulo: 'Tesorería',
        hijos: [
          { titulo: 'Ingreso de valores', ruta: '/tesoreria/ingreso', permiso: 'tesoreria.operar' },
          { titulo: 'Traslado de valores', ruta: '/tesoreria/traslado', permiso: 'tesoreria.operar' },
          { titulo: 'Recepción de traslados', ruta: '/tesoreria/recepcion', permiso: 'tesoreria.aceptar' },
          { titulo: 'Depósito', ruta: '/tesoreria/deposito', permiso: 'tesoreria.operar' },
          { titulo: 'Acreditaciones', ruta: '/tesoreria/acreditaciones', permiso: 'tesoreria.aceptar' },
          { titulo: 'Rechazo de cheques', ruta: '/tesoreria/rechazo', permiso: 'tesoreria.aceptar' },
          { titulo: 'Débito de cheques propios', ruta: '/tesoreria/debito', permiso: 'tesoreria.aceptar' },
          { titulo: 'Movimientos bancarios', ruta: '/tesoreria/movimientos-bancarios', permiso: 'tesoreria.aceptar' },
          { titulo: 'Transferencias entre cuentas', ruta: '/tesoreria/transferencias', permiso: 'tesoreria.aceptar' },
          { titulo: 'Movimientos de caja', ruta: '/tesoreria/movimientos-caja', permiso: 'tesoreria.operar' },
          { titulo: 'Arqueo y cierre de caja', ruta: '/tesoreria/arqueo', permiso: 'tesoreria.operar' },
          { titulo: 'Fondos fijos', ruta: '/tesoreria/fondos-fijos', permiso: 'tesoreria.ver' },
          { titulo: 'Diferencia de cambio', ruta: '/tesoreria/diferencia-cambio', permiso: 'tesoreria.ver' },
          { titulo: 'Liquidaciones de tarjetas', ruta: '/tesoreria/tarjetas/liquidaciones', permiso: 'tesoreria.tarjetas' },
          { titulo: 'Importar liquidación de tarjeta', ruta: '/tesoreria/tarjetas/importar', permiso: 'tesoreria.tarjetas' },
          { titulo: 'Resúmenes de tarjetas corporativas', ruta: '/tesoreria/tarjetas-corporativas/resumenes', permiso: 'tesoreria.ver' },
          { titulo: 'Conciliación bancaria', ruta: '/conciliacion', permiso: 'conciliacion.operar' },
        ],
      },
      {
        titulo: 'Contabilidad General',
        hijos: [
          { titulo: 'Asiento manual', ruta: '/contabilidad/asiento', permiso: 'asiento.registrar' },
          { titulo: 'Períodos y ejercicios', ruta: '/contabilidad/periodos', permiso: 'plancuentas.ver' },
          { titulo: 'Ajuste por inflación', ruta: '/contabilidad/ajuste-inflacion', permiso: 'contabilidad.cerrar' },
          { titulo: 'Bienes de uso', ruta: '/contabilidad/bienes', permiso: 'bienes.ver' },
          { titulo: 'Amortización del mes', ruta: '/contabilidad/amortizacion', permiso: 'contabilidad.cerrar' },
        ],
      },
      {
        titulo: 'Stock',
        hijos: [
          { titulo: 'Transferencia', ruta: '/stock/transferencia', permiso: 'stock.operar' },
          { titulo: 'Inventario físico', ruta: '/stock/inventario', permiso: 'stock.operar' },
          { titulo: 'Inventario inicial', ruta: '/stock/inicial', permiso: 'stock.operar' },
          { titulo: 'Salida manual', ruta: '/stock/salida', permiso: 'stock.operar' },
        ],
      },
      {
        titulo: 'Impuestos',
        hijos: [
          { titulo: 'Generar presentación', ruta: '/impuestos/generar', permiso: 'impuestos.presentar' },
          { titulo: 'Control con ARCA', ruta: '/impuestos/control-arca', permiso: 'impuestos.presentar' },
        ],
      },
    ],
  },
  {
    titulo: 'Consultas',
    hijos: [
      {
        titulo: 'Compras y Cuentas a Pagar',
        hijos: [
          { titulo: 'Órdenes de compra', ruta: '/compras/oc', permiso: 'oc.ver' },
          { titulo: 'Recepciones', ruta: '/compras/recepciones', permiso: 'ir.ver' },
          { titulo: 'Comprobantes de compra', ruta: '/compras/comprobantes', permiso: 'fc.ver' },
          { titulo: 'Devoluciones al proveedor', ruta: '/compras/devoluciones', permiso: 'fc.ver' },
          { titulo: 'Cuenta corriente de proveedores', ruta: '/compras/cuenta-corriente', permiso: 'fc.ver' },
          { titulo: 'Antigüedad de deuda', ruta: '/compras/antiguedad-deuda', permiso: 'fc.ver' },
          { titulo: 'Libro IVA Compras', ruta: '/compras/libro-iva', permiso: 'fc.ver' },
          { titulo: 'Facturas de crédito MiPyME recibidas', ruta: '/compras/fce', permiso: 'fc.ver' },
          { titulo: 'Buscador de comprobantes', ruta: '/compras/buscador', permiso: 'oc.ver' },
          { titulo: 'Pendientes', ruta: '/compras/pendientes', permiso: 'oc.ver' },
        ],
      },
      {
        titulo: 'Pagos',
        hijos: [
          { titulo: 'Órdenes de pago', ruta: '/pagos/op', permiso: 'op.ver' },
          { titulo: 'Pagos a realizar', ruta: '/pagos/a-realizar', permiso: 'op.ver' },
          { titulo: 'Pagos masivos', ruta: '/pagos/lotes', permiso: 'pago.ejecutar' },
          { titulo: 'Retenciones practicadas', ruta: '/pagos/retenciones', permiso: 'op.ver' },
        ],
      },
      {
        titulo: 'Ventas y Cuentas a Cobrar',
        hijos: [
          { titulo: 'Pedidos', ruta: '/ventas/pedidos', permiso: 'venta.ver' },
          { titulo: 'Remitos', ruta: '/ventas/remitos', permiso: 'venta.ver' },
          { titulo: 'Comprobantes de venta', ruta: '/ventas/comprobantes', permiso: 'venta.ver' },
          { titulo: 'Facturas de crédito MiPyME', ruta: '/ventas/fce', permiso: 'venta.ver' },
          { titulo: 'Recibos', ruta: '/ventas/recibos', permiso: 'venta.ver' },
          { titulo: 'Cuenta corriente de clientes', ruta: '/ventas/cuenta-corriente', permiso: 'venta.ver' },
          { titulo: 'Saldos de clientes', ruta: '/ventas/saldos', permiso: 'venta.ver' },
          { titulo: 'Comisiones', ruta: '/ventas/comisiones', permiso: 'venta.ver' },
        ],
      },
      {
        titulo: 'Stock',
        hijos: [
          { titulo: 'Existencias', ruta: '/stock/existencias', permiso: 'stock.ver' },
          { titulo: 'Kardex', ruta: '/stock/kardex', permiso: 'stock.ver' },
          { titulo: 'Lotes y vencimientos', ruta: '/stock/lotes', permiso: 'stock.ver' },
          { titulo: 'Trazabilidad', ruta: '/stock/trazabilidad', permiso: 'stock.ver' },
          { titulo: 'Fórmulas de producción', ruta: '/produccion/formulas', permiso: 'stock.ver' },
          { titulo: 'Órdenes de producción', ruta: '/produccion/ordenes', permiso: 'stock.ver' },
          { titulo: 'Valuación', ruta: '/stock/valuacion', permiso: 'stock.ver' },
          { titulo: 'Documentos de stock', ruta: '/stock/documentos', permiso: 'stock.ver' },
        ],
      },
      {
        titulo: 'Tesorería',
        hijos: [
          { titulo: 'Saldos', ruta: '/tesoreria/saldos', permiso: 'tesoreria.ver' },
          { titulo: 'Cartera de cheques', ruta: '/tesoreria/cartera', permiso: 'tesoreria.ver' },
          { titulo: 'Valores en tránsito', ruta: '/tesoreria/en-transito', permiso: 'tesoreria.ver' },
          { titulo: 'Pendientes de acreditar', ruta: '/tesoreria/pendientes', permiso: 'tesoreria.ver' },
          { titulo: 'Cheques propios', ruta: '/tesoreria/cheques-propios', permiso: 'tesoreria.ver' },
          { titulo: 'Movimientos de cuenta o caja', ruta: '/tesoreria/movimientos', permiso: 'tesoreria.ver' },
          { titulo: 'Flujo de fondos', ruta: '/tesoreria/flujo', permiso: 'tesoreria.ver' },
          { titulo: 'Cupones de tarjetas', ruta: '/tesoreria/tarjetas/cupones', permiso: 'tesoreria.ver' },
          { titulo: 'Costo por tarjeta', ruta: '/tesoreria/tarjetas/costo', permiso: 'tesoreria.ver' },
        ],
      },
      {
        titulo: 'Contabilidad General',
        hijos: [
          { titulo: 'Libro Diario', ruta: '/contabilidad/diario', permiso: 'plancuentas.ver' },
          { titulo: 'Mayor', ruta: '/contabilidad/mayor', permiso: 'plancuentas.ver' },
          { titulo: 'Balance de sumas y saldos', ruta: '/contabilidad/sumas-saldos', permiso: 'plancuentas.ver' },
          { titulo: 'Estado de situación patrimonial', ruta: '/contabilidad/situacion', permiso: 'plancuentas.ver' },
          { titulo: 'Estado de resultados', ruta: '/contabilidad/resultados', permiso: 'plancuentas.ver' },
          { titulo: 'Evolución del patrimonio neto', ruta: '/contabilidad/evolucion-pn', permiso: 'plancuentas.ver' },
          { titulo: 'Flujo de efectivo', ruta: '/contabilidad/flujo-efectivo', permiso: 'plancuentas.ver' },
          { titulo: 'Anexo de gastos', ruta: '/contabilidad/anexo-gastos', permiso: 'plancuentas.ver' },
          { titulo: 'Notas y juego completo', ruta: '/contabilidad/notas', permiso: 'plancuentas.ver' },
          { titulo: 'Consolidación', ruta: '/contabilidad/consolidacion', permiso: 'plancuentas.ver' },
          { titulo: 'Distribución de resultados', ruta: '/contabilidad/distribucion-resultados', permiso: 'plancuentas.ver' },
          { titulo: 'Libros legales', ruta: '/contabilidad/libros', permiso: 'contabilidad.cerrar' },
          { titulo: 'Planilla de bienes de uso', ruta: '/contabilidad/planilla-bienes', permiso: 'bienes.ver' },
          { titulo: 'Amortización impositiva', ruta: '/contabilidad/planilla-impositiva', permiso: 'bienes.ver' },
        ],
      },
      {
        titulo: 'Impuestos',
        hijos: [
          { titulo: 'Libro IVA Ventas', ruta: '/impuestos/libro-iva-ventas', permiso: 'impuestos.ver' },
          { titulo: 'Libro IVA Compras', ruta: '/impuestos/libro-iva-compras', permiso: 'impuestos.ver' },
          { titulo: 'Presentaciones', ruta: '/impuestos/presentaciones', permiso: 'impuestos.ver' },
          { titulo: 'Posición de IVA', ruta: '/impuestos/posicion-iva', permiso: 'impuestos.ver' },
          { titulo: 'Liquidación de IIBB (CM)', ruta: '/impuestos/iibb', permiso: 'impuestos.ver' },
          { titulo: 'Ingresos por provincia', ruta: '/impuestos/ingresos-por-provincia', permiso: 'impuestos.ver' },
          { titulo: 'Percepciones practicadas', ruta: '/impuestos/percepciones-practicadas', permiso: 'impuestos.ver' },
          { titulo: 'Ajuste por inflación impositivo', ruta: '/impuestos/ajuste-inflacion', permiso: 'impuestos.ver' },
          { titulo: 'DJ de Ganancias (sociedades)', ruta: '/impuestos/dj-ganancias', permiso: 'impuestos.ver' },
          { titulo: 'Bienes Personales (acciones)', ruta: '/impuestos/bienes-personales', permiso: 'impuestos.ver' },
          { titulo: 'Socios', ruta: '/impuestos/socios', permiso: 'impuestos.ver' },
          { titulo: 'Recaudaciones bancarias (SIRCREB)', ruta: '/impuestos/recaudaciones-bancarias', permiso: 'impuestos.ver' },
        ],
      },
    ],
  },
  {
    titulo: 'Sueldos',
    hijos: [
      { titulo: 'Liquidaciones', ruta: '/sueldos/liquidaciones', permiso: 'sueldos.ver' },
      { titulo: 'Empleados', ruta: '/sueldos/empleados', permiso: 'sueldos.ver' },
      { titulo: 'Convenios y escalas', ruta: '/sueldos/convenios', permiso: 'sueldos.ver' },
      { titulo: 'Conceptos', ruta: '/sueldos/conceptos', permiso: 'sueldos.ver' },
      { titulo: 'Vacaciones', ruta: '/sueldos/vacaciones', permiso: 'sueldos.ver' },
      { titulo: 'Licencias', ruta: '/sueldos/licencias', permiso: 'sueldos.ver' },
      { titulo: 'Solicitudes', ruta: '/sueldos/solicitudes', permisoAlguno: ['sueldos.ver', 'sueldos.solicitar'] },
      { titulo: 'Contribuciones', ruta: '/sueldos/contribuciones', permiso: 'sueldos.ver' },
      { titulo: 'Cargas sociales', ruta: '/sueldos/cargas-sociales', permiso: 'sueldos.ver' },
      { titulo: 'Ganancias: tablas de ARCA', ruta: '/sueldos/ganancias/tablas', permiso: 'ganancias.configurar' },
      { titulo: 'Ganancias: liquidación anual', ruta: '/sueldos/ganancias/anual', permiso: 'sueldos.ver' },
    ],
  },
  {
    titulo: 'Informes de gestión',
    hijos: [
      { titulo: 'Tablero de dirección', ruta: '/informes/tablero', permiso: 'informes.ver' },
      { titulo: 'Ventas', ruta: '/informes/ventas', permiso: 'informes.ver' },
      { titulo: 'Márgenes', ruta: '/informes/margenes', permiso: 'informes.ver' },
      { titulo: 'Antigüedad de saldos', ruta: '/informes/antiguedad', permiso: 'informes.ver' },
      { titulo: 'Rotación de stock', ruta: '/informes/rotacion', permiso: 'informes.ver' },
      { titulo: 'Envíos programados', ruta: '/informes/envios', permiso: 'informes.programar' },
      { titulo: 'Presupuestos', ruta: '/informes/presupuestos', permiso: 'presupuesto.ver' },
      { titulo: 'Presupuesto contra real', ruta: '/informes/presupuesto-real', permiso: 'presupuesto.ver' },
      { titulo: 'Balance presupuestado', ruta: '/informes/presupuesto-balance', permiso: 'presupuesto.ver' },
      { titulo: 'Presupuesto financiero', ruta: '/informes/presupuesto-financiero', permiso: 'presupuesto.ver' },
      { titulo: 'Presupuesto de ventas', ruta: '/informes/presupuesto-ventas', permiso: 'presupuesto.ver' },
    ],
  },
  {
    titulo: 'Maestros',
    hijos: [
      { titulo: 'Proveedores y clientes', ruta: '/maestros/terceros', permiso: 'tercero.ver' },
      { titulo: 'Artículos', ruta: '/maestros/articulos', permiso: 'articulo.ver' },
      { titulo: 'Rubros de artículos', ruta: '/maestros/rubros-articulos', permiso: 'articulo.ver' },
      { titulo: 'Transportistas', ruta: '/maestros/transportistas', permiso: 'tercero.ver' },
      { titulo: 'Listas de precios', ruta: '/maestros/listas-precios', permiso: 'precios.editar' },
      { titulo: 'Vendedores', ruta: '/maestros/vendedores', permiso: 'venta.maestros' },
      { titulo: 'Cobradores', ruta: '/maestros/cobradores', permiso: 'venta.maestros' },
      { titulo: 'Rubros de bienes de uso', ruta: '/maestros/rubros-bienes', permiso: 'bienes.gestionar' },
      { titulo: 'Plan de cuentas', ruta: '/maestros/plan-cuentas', permiso: 'plancuentas.ver' },
      { titulo: 'Monedas y cotizaciones', ruta: '/maestros/monedas', permiso: 'moneda.editar' },
      { titulo: 'Bancos y cajas', ruta: '/maestros/tesoreria', permiso: 'tesoreria.maestros.editar' },
      { titulo: 'Tarjetas', ruta: '/maestros/tarjetas', permiso: 'tesoreria.maestros.editar' },
      { titulo: 'Tarjetas corporativas', ruta: '/maestros/tarjetas-corporativas', permiso: 'tesoreria.tarjetas' },
      { titulo: 'Centros de costo y depósitos', ruta: '/maestros/organizacion', permiso: 'organizacion.editar' },
    ],
  },
  {
    titulo: 'Administración del sistema',
    hijos: [
      { titulo: 'Empresa', ruta: '/admin/empresa', permiso: 'empresa.administrar' },
      { titulo: 'Usuarios', ruta: '/admin/usuarios', permiso: 'usuario.administrar' },
      { titulo: 'Roles', ruta: '/admin/roles', permiso: 'rol.administrar' },
      { titulo: 'Auditoría', ruta: '/admin/auditoria', permiso: 'auditoria.ver' },
      { titulo: 'Configuración de compras', ruta: '/admin/compras', permiso: 'compras.config' },
      { titulo: 'Factura electrónica ARCA', ruta: '/admin/arca', permiso: 'arca.configurar' },
      { titulo: 'Configuración de impuestos', ruta: '/admin/impuestos', permiso: 'impuestos.presentar' },
      { titulo: 'Retenciones', ruta: '/admin/retenciones', permiso: 'retenciones.config' },
      { titulo: 'Reglas de conciliación', ruta: '/admin/reglas-conciliacion', permiso: 'conciliacion.operar' },
      { titulo: 'Configuración de stock', ruta: '/admin/stock', permiso: 'stock.operar' },
      { titulo: 'Configuración del ajuste por inflación', ruta: '/admin/ajuste-inflacion', permiso: 'contabilidad.cerrar' },
      { titulo: 'Padrones de IIBB', ruta: '/admin/padrones', soloSuperadmin: true },
      { titulo: 'Índices de inflación', ruta: '/admin/indices-inflacion', soloSuperadmin: true },
    ],
  },
];

/** Quita hojas sin permiso y ramas que quedan vacías (las "Próximamente" se conservan). */
export function filtrarMenu(menu: NodoMenu[], permisos: Permiso[], superadmin = false): NodoMenu[] {
  const r: NodoMenu[] = [];
  for (const n of menu) {
    if (n.hijos) {
      const hijos = filtrarMenu(n.hijos, permisos, superadmin);
      if (hijos.length) r.push({ ...n, hijos });
    } else if (n.soloSuperadmin) {
      if (superadmin) r.push(n);
    } else if (n.permisoAlguno) {
      // E36: un superadmin pasa todos los controles de permiso (como en el servidor)
      if (superadmin || n.permisoAlguno.some((p) => permisos.includes(p))) r.push(n);
    } else if (superadmin || n.proximamente || !n.permiso || permisos.includes(n.permiso)) {
      r.push(n);
    }
  }
  return r;
}
