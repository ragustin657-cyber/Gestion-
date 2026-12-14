# Entrega 101 — F.1359: presentación informativa (tipo 3) y rectificativas

## Por qué
Pendiente 46. El manual del F.1359 v2.0 (docs/referencias/arca-F1359-v2.0-manual.txt §2.3 y registro 01) pide:
- **Informativa (tipo 3):** cuando la empresa deja de ser agente de retención de un empleado dentro del año (egreso con otros
  empleadores, o el empleado pasa a tener otro agente principal sin dejar de trabajar acá). Impuesto determinado y retenido hasta
  ese mes; período AAAAMM; se presenta a los 5 días hábiles.
- **Rectificativas:** campo «Secuencia» del 01 (00 original, 01, 02…) y la secuencia de 4 dígitos en el nombre del archivo. La
  rectificativa reemplaza a la presentación anterior completa del mismo tipo.

## Qué
- `?secuencia=N` (0 a 99; vacío = 0) en las descargas anual, final, distracto e informativa: va al campo 4 del 01 (2 dígitos) y
  al nombre `F1359.<CUIT>.<período>.<SSSS>.txt`. Fuera de rango o no numérica → 400 «La secuencia va de 0 a 99».
- `GET sueldos/ganancias/f1359/informativa/:anio/:mes?empleados=a,b&secuencia=N` (permiso `sueldos.liquidar`):
  - Errores: «Mes inválido»; «Elija al menos un empleado»; «Empleado inválido» (id que no es UUID o de otra empresa);
    «La informativa no puede ser de un mes posterior al actual»; «Sin recibos cerrados de AAAA hasta MM/AAAA: Apellido, Nombre; …».
  - Cálculo: el mismo de la final (tabla final del semestre del mes, acumulado hasta el último día del mes). Registro 02 «hasta» =
    el egreso si es anterior, si no el último día del mes.
  - Tipo 3, período AAAAMM, nombre con período `AAAAMM00`.
- `GET sueldos/ganancias/f1359/informativa/:anio/:mes/certificados.pdf?empleados=…`: certificados «Liquidación informativa».
- Web (Ganancias anual): campo «Secuencia (0 = original)» que usan las descargas anual y distracto; botón «F.1359 mensual» con
  un formulario: tipo (Final / Informativa), mes, secuencia y, en la informativa, los empleados; descarga el TXT y, en la
  informativa, también ofrece los certificados.

## No
- Envío por webservice (otra entrega). No se guarda qué secuencias se presentaron: la elige el usuario.

## Enfoque
Reusar `liquidacionDeEmpleado` en modo FINAL con un `hasta` opcional; sin tablas nuevas.
