# Entrega 123 — Pulido (contabilidad, administración, sueldos y retenciones)

Tanda grande de menores de §3 de `docs/pendientes.md`.

## Arreglos
1. **Año anterior de un febrero bisiesto:** `unAnioAntes` lleva el último día del mes al último día del mismo mes un año antes (28/02/2029 → 29/02/2028).
2. **Plan de cuentas:**
   - la pantalla permite crear una cuenta raíz, eligiendo su tipo; la API ya lo aceptaba;
   - una cuenta con movimientos no puede dejar de ser imputable, y tampoco una que es la cuenta de ajuste de otra.
3. **Permisos de administración:** ningún cambio de rol (permisos) ni de usuario (rol o desactivación) puede dejar a la empresa sin un usuario activo, no superadmin, con `rol.administrar` o con `usuario.administrar`, si antes lo había. Mensaje: «Ningún usuario activo quedaría con el permiso X: asígnelo antes a otro usuario».
4. **Libro de Sueldos:** las horas extra o las vacaciones (positivas) sin cantidad guardada dan error con el concepto («falta la cantidad de horas/días»), en vez de informar 00000.
5. **Retenciones de IVA y SUSS:**
   - el certificado en PDF dice «nota de débito» cuando corresponde, y muestra la fecha dd/mm/aaaa y el total con formato de moneda;
   - el detalle (tooltip) muestra la exclusión como porcentaje y la fecha en formato local.
6. **Orden de los imports** en `bienes.service.ts`.

## Ítems que ya estaban resueltos (se quitan del documento)
Configuración del ajuste (ejercicio y tramos por defecto), control de valuación, configuración con ajustes vigentes (tiene bloqueo, auditoría y aviso), cuenta de ajuste que pasa a monetaria (el tipo no se modifica), depósito en la factura de compra, aplicación de cobros (`ORIGENES_CLIENTE`) y límite de intentos del login (queda la fuga por tiempo).
