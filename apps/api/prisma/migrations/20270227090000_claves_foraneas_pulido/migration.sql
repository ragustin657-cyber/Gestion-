-- E122: huérfanos antes de las claves foráneas
UPDATE "Tercero" t SET "cobradorId" = NULL WHERE "cobradorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Cobrador" c WHERE c.id = t."cobradorId");
DELETE FROM "MonedaEmpresa" m WHERE NOT EXISTS (SELECT 1 FROM "Moneda" x WHERE x.codigo = m."monedaCodigo");
DELETE FROM "FormatoLiquidacionTarjeta" f WHERE NOT EXISTS (SELECT 1 FROM "Tarjeta" t WHERE t.id = f."tarjetaId");

-- AddForeignKey
ALTER TABLE "Tercero" ADD CONSTRAINT "Tercero_cobradorId_fkey" FOREIGN KEY ("cobradorId") REFERENCES "Cobrador"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonedaEmpresa" ADD CONSTRAINT "MonedaEmpresa_monedaCodigo_fkey" FOREIGN KEY ("monedaCodigo") REFERENCES "Moneda"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormatoLiquidacionTarjeta" ADD CONSTRAINT "FormatoLiquidacionTarjeta_tarjetaId_fkey" FOREIGN KEY ("tarjetaId") REFERENCES "Tarjeta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

