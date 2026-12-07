# Entrega 68: aprobación multinivel de órdenes de compra y de pago

## Intención

Hoy las órdenes de compra (OC) y las órdenes de pago (OP) tienen **un solo nivel de aprobación**:
- debajo de un monto límite por empresa, la orden se aprueba sola al confirmarla;
- arriba, queda *Pendiente de aprobación* y la aprueba una persona con `oc.aprobar` u `op.aprobar`, que no sea quien la creó (salvo que no haya otra).

Las empresas con más de una persona que autoriza necesitan **firmas sucesivas**: por ejemplo, arriba de $20 millones firman el jefe de compras, después el gerente y después el director. Es el pendiente 30 de `docs/pendientes.md`. El diseño de la entrega 2 ya pedía poder pasar a varios niveles sin migrar datos de las órdenes.

## Objetivos, no objetivos y antiobjetivos

- **Objetivos**
  - Cada empresa define **tramos por monto en pesos**, por separado para OC y para OP. Cada tramo tiene uno o más **niveles** que firman en orden.
  - Cada nivel lo firma una persona con alguno de los **roles** que el nivel indica.
  - La orden muestra quién firmó cada nivel y a quién le toca.
  - La pantalla de aprobación muestra las órdenes que le toca firmar a quien la mira.
- **No objetivos**
  - Avisos por correo o notificaciones de "le toca firmar".
  - Delegación de firma o reemplazos por ausencia.
  - Aprobación de otros documentos (pedidos de venta, facturas de proveedor, ajustes de stock).
  - Firmas en paralelo (dos niveles que pueden firmar a la vez).
- **Antiobjetivos**
  - Que una empresa que hoy usa el monto límite tenga que configurar algo para seguir igual.
  - Que cambiar la configuración de tramos cambie el circuito de órdenes que ya están esperando firmas.
  - Que una misma persona complete dos niveles de una orden.
  - Que el pago masivo, la recepción o la facturación vean como aprobada una orden con firmas pendientes.

## Enfoques

- **Forma de aprobar.**
  - **B (elegida por el usuario): firmas sucesivas por tramo.** Cada tramo tiene sus niveles en orden; con un solo nivel por tramo se comporta como un escalonado por monto.
  - A: escalonado por monto con una sola firma (cada usuario con un tope). Descartado por el usuario: no da el circuito de varias firmas.
- **Quién firma cada nivel.**
  - **1 (elegida por el usuario): por rol.** Cada nivel indica uno o más roles de la empresa. Se apoya en los roles que la empresa ya administra; cambiar de puesto a alguien es cambiarle el rol.
  - 2: por usuario. Descartado: cada alta, baja o reemplazo obliga a tocar la configuración, y las órdenes se traban si alguien se va.
  - 3: número de nivel en cada usuario. Descartado: agrega un dato nuevo aparte del rol.

## Diseño

### 1. Configuración de tramos

- Por empresa y por tipo de orden (OC u OP), una lista de **tramos**. Cada tramo tiene:
  - un **monto desde** en pesos;
  - una lista ordenada de **niveles**. Cada nivel tiene un nombre (por ejemplo "Gerente") y uno o más roles. *(Decisión mía)* Un nivel sin roles significa "cualquier usuario con el permiso de aprobar", que es lo que hace hoy el único nivel.
- **Qué tramo le toca a una orden** *(Decisión mía, la misma comparación que hoy)*: el de mayor "desde" que su total en pesos **supera**. Un tramo desde 0 toma cualquier total, incluido 0.
- Una orden cuyo total no supera el "desde" del primer tramo (siendo ese "desde" mayor que 0) **se aprueba sola** al confirmarla, como hoy hasta el monto límite.
- **Sin ningún tramo**, todas las órdenes requieren una firma de cualquier usuario con el permiso de aprobar, como hoy con monto límite 0.
- **Migración:** el monto límite actual de cada empresa (`montoAprobacionOc`, `montoAprobacionOp`) pasa a un tramo "desde" ese monto, con un solo nivel sin roles (también con monto 0). Reproduce exactamente el comportamiento de hoy. Los campos de monto límite dejan de usarse.
- *(Decisión mía)* **Órdenes pendientes al migrar:** las que ya están *Pendiente de aprobación* reciben como copia un solo nivel sin roles, que es lo que hoy esperan. Editar los tramos después no las cambia.
- **Validaciones:** montos "desde" distintos dentro del mismo tipo, mayores o iguales a 0; al menos un nivel por tramo; los roles deben ser de la empresa.
- **Pantalla:** en la configuración de compras (tramos de OC) y en la de pagos (tramos de OP), una tabla de tramos con sus niveles en orden y los roles de cada nivel. Reemplaza el campo "Monto límite de aprobación automática". Permiso: el mismo que hoy edita esa configuración.

### 2. Circuito de cada orden

- **Al confirmar** una orden que no se aprueba sola, se guarda en la orden **la copia de los niveles** del tramo que le toca (nombre y roles de cada nivel). Los cambios posteriores en la configuración no la afectan.
- La orden queda *Pendiente de aprobación* con el **nivel actual** en el primero.
- **Firmar** un nivel:
  - requiere el permiso `oc.aprobar` u `op.aprobar`, como hoy;
  - requiere tener alguno de los roles del nivel actual, salvo que el nivel no tenga roles. El superadministrador puede firmar cualquier nivel, como hoy puede aprobar;
  - quien firma no puede ser quien creó la orden ni quien firmó otro nivel de la misma orden;
  - *(Decisión mía)* **Excepción, igual que hoy:** si no queda nadie más que pueda firmar ese nivel, el creador o quien ya firmó otro nivel puede firmarlo, y queda registrado como autoaprobación. Así una empresa chica no queda trabada.
    - "Alguien más que pueda firmar" es un usuario activo de la empresa que cumple los requisitos de ese nivel (permiso y rol, o superadministrador) y que **no** es el creador ni firmó otro nivel de la orden.
    - El superadministrador sigue las mismas reglas que cualquiera (no firma su propia orden ni dos niveles), salvo que no necesita tener uno de los roles del nivel.
    - Ejemplo: una empresa con un usuario y un superadministrador, y un tramo de dos niveles. El superadministrador firma el primero. Para el segundo no queda nadie más, así que lo puede firmar el creador (o el superadministrador) como autoaprobación.
  - se registra el nivel, quién firmó y cuándo, y se pasa al nivel siguiente;
  - al firmar el **último nivel**, la orden queda *Aprobada*. `aprobadoPor` y `aprobadoEn` toman la última firma, para que lo que hoy los usa siga igual.
- **Rechazar** en cualquier nivel (los mismos requisitos que para firmar ese nivel): la orden vuelve a borrador con el motivo, como hoy, y se borran las firmas y la copia de niveles. Al confirmarla de nuevo, el circuito arranca de cero con la configuración vigente.
- **Anular** una orden pendiente sigue como hoy.
- El control de versión de cada orden (dos personas firmando a la vez) funciona como en aprobar y rechazar hoy: la segunda recibe el error de versión.
- Todo lo que hoy toma órdenes aprobadas (recepción, factura desde OC, pago masivo, confirmación de pago) sigue mirando el estado *Aprobada*; una orden con firmas pendientes sigue *Pendiente de aprobación*.
- **Auditoría:** cada firma se registra como hoy la aprobación, con el nivel firmado.

### 3. Pantallas de órdenes

- **Detalle de la OC y de la OP:** una sección **Firmas**, con cada nivel en orden, quién lo firmó y cuándo, o "Pendiente" en el nivel actual y los siguientes.
- Los botones **Aprobar** y **Rechazar** aparecen solo si quien mira puede firmar el nivel actual. *(Decisión mía)* El botón dice "Firmar (Gerente)" cuando quedan niveles después y "Aprobar" en el último.
- **Pantallas de aprobación** (*Aprobación de OC* y *Aprobación de OP*): muestran solo las órdenes pendientes cuyo nivel actual puede firmar quien mira, con una columna "Nivel". *(Decisión mía)* Una casilla "Ver todas las pendientes" muestra también las que esperan a otros, para seguirlas.
- La lista general de órdenes con el filtro de estado pendiente sigue mostrando todas.

## Restricciones

- Cada cambio con una prueba que falla primero (API jest, web vitest).
- Una migración de Prisma: tramos, niveles por tramo, copia de niveles y firmas por orden, y el traslado del monto límite actual a un tramo. Sin perder datos.
- Las pruebas de punta a punta que aprueban OC y OP siguen pasando sin cambios: el tramo migrado reproduce el comportamiento de hoy.
- Mensajes en castellano, con el estilo de los existentes.
- Multiempresa: tramos, niveles y firmas son de cada empresa.

## Lo que queda al constructor

- El modelo de datos (tablas propias o JSON en la orden para la copia de niveles), siempre que la copia no cambie al editar la configuración.
- Si OC y OP comparten un módulo de aprobación o cada servicio lo implementa.
- El diseño exacto de la pantalla de tramos.
- Cómo se reparte el cambio en tareas.
