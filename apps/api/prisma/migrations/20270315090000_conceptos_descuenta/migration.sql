-- E169: "descuenta" de un concepto de vacaciones es verdadero o falso.
-- El cálculo solo tomaba como descuento el booleano true; cualquier otro valor (texto, número) se normaliza a false,
-- que es como se venía liquidando.
UPDATE "Concepto"
SET "parametros" = jsonb_set("parametros", '{descuenta}', 'false'::jsonb)
WHERE "parametros" ? 'descuenta' AND jsonb_typeof("parametros"->'descuenta') <> 'boolean';
