# Entrega 160 — pulido

Tanda de menores de `docs/pendientes.md` §3.

1. **Descargas superpuestas (E159):** en Libro Diario/Mayor y Libros IVA, con dos descargas seguidas con los mismos filtros solo cuenta el resultado de la última: el error de una anterior no se muestra (ni tapa el de la última).
2. **Pruebas faltantes (sin cambios de código):**
   - Ganancias anual: el distracto con saldo y final cerrada no lleva aviso, aunque su final no tenga renglón de ajuste.
   - Ganancias anual: reabrir y volver a cerrar la anual con la final de abril cerrada (mismo aviso y saldo, sin renglones de ajuste en la final).
   - SICORE: tres liquidaciones con la misma fecha de pago toman la de mayor número aunque se haya creado antes.
   - SIRE: generar, anular la orden de pago el mismo mes y volver a generar (sin registros ni anulaciones).
   - Retenciones de IVA y SUSS: nota de crédito sin factura asociada reparte en proporción, a nivel API.

Fuera de esta tanda: el email de otra empresa (el nombre es del usuario, global: decisión) y el Diario paginado sin período (solo rendimiento).

## Approaches
Contador en `useRef` por componente (elegido) frente a cancelar con AbortController: el contador no cambia `descargar` y alcanza para descartar resultados viejos.
