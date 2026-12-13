-- CreateTable
CREATE TABLE "MejoraBienUso" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "bienId" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" TEXT NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "mesesAdicionales" INTEGER NOT NULL DEFAULT 0,
    "cuentaContrapartidaId" UUID NOT NULL,
    "asientoId" UUID,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MejoraBienUso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MejoraBienUso_empresaId_bienId_idx" ON "MejoraBienUso"("empresaId", "bienId");

-- AddForeignKey
ALTER TABLE "MejoraBienUso" ADD CONSTRAINT "MejoraBienUso_bienId_fkey" FOREIGN KEY ("bienId") REFERENCES "BienUso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

