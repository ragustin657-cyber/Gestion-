-- E173: los recibos cerrados antes de la E172 toman las marcas de Ganancias actuales del concepto
UPDATE "ReciboSueldoRenglon" AS r
SET "exentoGanancias" = c."exentoGanancias", "rubroExentoGanancias" = c."rubroExentoGanancias", "noHabitualGanancias" = c."noHabitualGanancias"
FROM "Concepto" AS c, "ReciboSueldo" AS rs, "Liquidacion" AS l
WHERE c.id = r."conceptoId" AND rs.id = r."reciboId" AND l.id = rs."liquidacionId"
  AND l.estado = 'CERRADA' AND r."exentoGanancias" IS NULL;
