-- CreateTable
CREATE TABLE "PresupuestoVenta" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "presupuestoId" UUID NOT NULL,
    "articuloId" UUID,
    "terceroId" UUID,
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "PresupuestoVenta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PresupuestoVenta_empresaId_presupuestoId_idx" ON "PresupuestoVenta"("empresaId", "presupuestoId");

-- AddForeignKey
ALTER TABLE "PresupuestoVenta" ADD CONSTRAINT "PresupuestoVenta_presupuestoId_fkey" FOREIGN KEY ("presupuestoId") REFERENCES "Presupuesto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

