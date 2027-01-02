-- E169: "descuenta" de un concepto de vacaciones es verdadero o falso.
-- El cálculo solo tomaba como descuento el booleano true; cualquier otro valor (texto, número, null) se normaliza a false,
-- que es como se venía liquidando.
-- Primero, el código ARCA 110000 (descuento de días) que se había tomado de ese valor vuelve a 150000 (pago de vacaciones),
-- como lo liquida el cálculo. Un código elegido a mano (otro que 110000) no se toca.
UPDATE "Concepto"
SET "codigoArca" = '150000'
WHERE "tipo" = 'VACACIONES' AND "codigoArca" = '110000'
  AND "parametros" ? 'descuenta' AND jsonb_typeof("parametros"->'descuenta') <> 'boolean';

UPDATE "Concepto"
SET "parametros" = jsonb_set("parametros", '{descuenta}', 'false'::jsonb)
WHERE "tipo" = 'VACACIONES' AND "parametros" ? 'descuenta' AND jsonb_typeof("parametros"->'descuenta') <> 'boolean';
