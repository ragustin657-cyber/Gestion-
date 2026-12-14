# Entrega 97 — Jornalizados: remuneración por día o por hora

Pendiente 44, primera parte. La segunda parte (liquidación quincenal) va en la 98. Diseño por decisión propia, con la autorización permanente del usuario.

## Por qué
Hoy todas las categorías tienen un básico mensual. Algunos convenios pagan por jornal o por hora (construcción, gastronomía, comercio jornalizado). Para liquidarlos hay que cargar los días u horas trabajados del mes.

## Alcance
- **Categoría.** Campo nuevo `remuneracion`: MENSUAL (por defecto), DIARIA o HORARIA. Para las DIARIA y HORARIA, el "básico" de la escala es el valor del jornal o de la hora. En la web, el Select "Remuneración" de la categoría y la etiqueta de la escala ("Valor jornal" / "Valor hora").
- **Novedades.** Tipos nuevos `DIAS_TRABAJADOS` y `HORAS_TRABAJADAS`, con cantidad.
  - Valen solo para empleados de categorías DIARIA y HORARIA respectivamente. Si no corresponde: 'Los días trabajados solo se cargan a empleados jornalizados por día' / '... por hora'.
  - Días: entre 0 y 31. Horas: entre 0 y 744.
- **Cálculo** (`liquidarMes`, empleado jornalizado):
  - BASICO = valor × cantidad cargada (0 si no hay novedad), con cantidad = días u horas.
  - ANTIGÜEDAD = % × ese básico.
  - Valor hora para las horas extra:
    - HORARIA: valor × (1 + % antigüedad).
    - DIARIA: valor × (1 + % antigüedad) ÷ (horas mensuales ÷ 25).
  - AUSENCIA no aplica: el día no trabajado no se carga.
  - VACACIONES: se paga el jornal × días de vacaciones (mensual equivalente ÷ 25) y no se descuenta nada (el concepto que descuenta no aplica).
  - Mensual equivalente: DIARIA = valor × 25; HORARIA = valor × horas mensuales. Se usa para:
    - las vacaciones;
    - la mejor remuneración del mes completo de la final (indemnización, art. 245);
    - el SAC proporcional.
  - Días trabajados del recibo: los días pagos del mes, como hoy.
- **Liquidación.**
  - Un jornalizado sin días ni horas cargados queda en el recibo con básico 0.
  - Aviso: "Sin días/horas trabajados cargados: Legajo N".

## No objetivos
Liquidación quincenal (entrega 98), horas nocturnas, feriados trabajados.

## Enfoques
1. **Remuneración en el empleado.** Descartado: la escala es por categoría y el valor jornal es de la categoría.
2. **Remuneración en la categoría** (elegido).
