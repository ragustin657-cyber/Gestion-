-- E125: limpia vínculos huérfanos antes de la clave foránea
UPDATE "MovimientoTesoreria" SET "vinculoId" = NULL WHERE "vinculoId" IS NOT NULL AND "vinculoId" NOT IN (SELECT "id" FROM "VinculoConciliacion");
UPDATE "LineaExtracto" SET "vinculoId" = NULL, "estado" = 'PENDIENTE', "conciliacionId" = NULL WHERE "vinculoId" IS NOT NULL AND "vinculoId" NOT IN (SELECT "id" FROM "VinculoConciliacion");

-- CreateIndex
CREATE INDEX "ComprobanteVentaPermiso_comprobanteId_idx" ON "ComprobanteVentaPermiso"("comprobanteId");

-- CreateIndex
CREATE INDEX "LineaExtracto_vinculoId_idx" ON "LineaExtracto"("vinculoId");

-- CreateIndex
CREATE INDEX "MovimientoTesoreria_vinculoId_idx" ON "MovimientoTesoreria"("vinculoId");

-- AddForeignKey
ALTER TABLE "MovimientoTesoreria" ADD CONSTRAINT "MovimientoTesoreria_vinculoId_fkey" FOREIGN KEY ("vinculoId") REFERENCES "VinculoConciliacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaExtracto" ADD CONSTRAINT "LineaExtracto_vinculoId_fkey" FOREIGN KEY ("vinculoId") REFERENCES "VinculoConciliacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

