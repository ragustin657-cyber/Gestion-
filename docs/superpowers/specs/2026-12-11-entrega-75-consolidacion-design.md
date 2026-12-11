# Entrega 75 — Consolidación de empresas (diseño)

Pendiente 33. Un grupo económico lleva varias empresas en el sistema, cada una con su propio plan de cuentas y sus asientos. Hoy no hay forma de ver un balance del grupo. Las decisiones son mías, según el ritmo acordado, y van marcadas *(Decisión mía)*.

## Objetivo

Un balance consolidado del grupo a una fecha, línea por línea:
- una columna por empresa;
- una columna de eliminaciones de saldos entre empresas del grupo;
- una columna con el consolidado;
- presentación por tipo de cuenta, igual que la situación patrimonial y los resultados.

## No incluye

- Interés minoritario y consolidación proporcional *(Decisión mía: se consolida al 100 %)*.
- Conversión de empresas en otra moneda (todas llevan pesos).
- Eliminación de resultados no trascendidos a terceros.
- Asientos de consolidación con detalle: las eliminaciones son por cuenta completa.

## Modelo — `GrupoConsolidacion`

Pertenece a la empresa activa, que es la controlante.

| Campo | Tipo |
|---|---|
| id | |
| empresaId | |
| nombre | String |
| empresas | String[] (uuid; las otras empresas del grupo, sin incluir la controlante) |
| cuentasEliminacion | String[] (códigos de cuenta) |
| creadoEn | |

- Se agrega a MODELOS_DE_EMPRESA.
- Validaciones:
  - Nombre único por empresa: "Ya existe un grupo con ese nombre".
  - Las empresas no pueden repetirse ni incluir a la propia empresa.
  - Debe haber al menos una empresa además de la controlante: "Agregue al menos otra empresa al grupo".

## Acceso a las otras empresas

- La consulta lee datos de otras empresas con el cliente Prisma sin filtro de empresa, siempre con `empresaId` explícito en cada consulta.
- **Al guardar y al consultar** se verifica, para cada empresa del grupo:
  - que el usuario tenga acceso activo (`UsuarioEmpresa.activo` y empresa activa);
  - que su rol en esa empresa incluya `plancuentas.ver`, salvo que el usuario sea superadmin.
- **Si falla al consultar:** 403 "No tiene acceso a la contabilidad de <razón social>". Así no se filtran datos de una empresa a la que el usuario perdió acceso *(Decisión mía)*.
- **`GET /contabilidad/consolidacion/empresas`:** las empresas a las que el usuario puede acceder con ese permiso, para el selector.

## Balance consolidado — `GET /contabilidad/consolidacion/grupos/:id/balance?fecha&nivel[&formato=pdf]`

- **Fecha:** por defecto, hoy.
- **Saldos de cada empresa:** se usa su ejercicio que contiene la fecha, con los renglones hasta esa fecha y sin asientos CIERRE (mismo criterio que la situación patrimonial). Las cuentas de resultados muestran el resultado del ejercicio en curso de cada empresa. Si una empresa no tiene ejercicio para la fecha, sus saldos van en cero y se agrega el aviso "<razón social> no tiene ejercicio contable para la fecha".
- **Unión por código de cuenta:**
  - Se toman todos los códigos imputables con saldo en alguna empresa.
  - El nombre, el tipo y el nivel vienen del plan de la controlante; si no tiene la cuenta, de la primera empresa que la tenga.
  - Los rubros superiores (niveles) se arman por prefijo de código, con la jerarquía de la controlante. Si falta un rubro, el código padre se muestra sin nombre.
- **Eliminaciones:** el saldo de toda cuenta cuyo código empiece con un código de `cuentasEliminacion` se elimina completo (columna de eliminación = −suma de las empresas). Si después de eliminar, la suma de eliminaciones de activo, pasivo y resultados no da cero, se agrega el aviso "Las cuentas de eliminación no se compensan: diferencia X". Ese aviso suele indicar saldos recíprocos que no coinciden entre las empresas.
- **Signo de presentación:** el mismo de los estados. Activo y resultados negativos se muestran deudores positivos; pasivo, patrimonio neto y resultados positivos, acreedores positivos.
- **Respuesta:**
  - `{ grupo, fecha, empresas: [{id, razonSocial, ejercicio}], bloques: { activo, pasivo, patrimonioNeto, resultadosPositivos, resultadosNegativos }, control, avisos }`.
  - Cada bloque es `{ filas: [{codigo, nombre, nivel, importes: {empresaId: string}, eliminacion, consolidado}], totales: {empresaId…, eliminacion, consolidado} }`.
  - `control` = activo − pasivo − PN − (positivos − negativos), sobre el consolidado. Debe dar 0.
- **PDF:** tabla apaisada con cuenta, una columna por empresa, eliminaciones y consolidado. Con más de 5 empresas se omiten las columnas por empresa y quedan cuenta, suma de empresas, eliminaciones y consolidado, con un aviso en el subtítulo.

## ABM de grupos

Rutas bajo `/contabilidad/consolidacion/grupos`:
- `GET`: lista.
- `POST`: alta.
- `PUT /:id`: modificación.
- `DELETE /:id`: baja.

Permisos: escribir con `contabilidad.cerrar`, leer con `plancuentas.ver`. Las acciones quedan en auditoría.

## Web

- Página "Consolidación" en `/contabilidad/consolidacion`:
  - Selector de grupo, con botones para crearlo o modificarlo. El modal pide nombre, empresas (MultiSelect con las empresas accesibles) y cuentas a eliminar (MultiSelect de cuentas de la empresa actual).
  - Fecha y nivel.
  - Tabla por bloques con columnas dinámicas.
  - Avisos, control y PDF.
- Entrada de menú "Consolidación" en Contabilidad.

## Pruebas

- **Escenario de API:**
  - Un superadmin crea dos empresas con plan.
  - La A le vende a la B a crédito 100.000: A registra deudores (1.1.02.001) contra ventas; B registra compras (5.1.01) contra proveedores (2.1.01.001).
  - Ambas aportan capital.
  - El grupo de A incluye a B y elimina 1.1.02.001 y 2.1.01.001.
  - **Resultado esperado:**
    - columnas por empresa correctas;
    - el consolidado de deudores y proveedores en 0, con aviso de no compensación si los importes difieren (se prueba con importes distintos);
    - control 0;
    - el PDF se genera.
- **Acceso:**
  - Un usuario sin acceso a B no puede crear el grupo (403).
  - Si se le quita el acceso a B después, el balance da 403.
  - Empresa repetida o la propia empresa en el grupo: 400.
- **Web:** la tabla muestra las columnas dinámicas y los avisos.
- **E2E:** la página abre y muestra el título.
