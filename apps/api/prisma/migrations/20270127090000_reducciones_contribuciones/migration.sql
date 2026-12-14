-- CreateTable
CREATE TABLE "ReduccionContribuciones" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "empleadoId" UUID NOT NULL,
    "regimen" TEXT NOT NULL,
    "porcentaje" DECIMAL(9,4) NOT NULL,
    "desdeAnio" INTEGER NOT NULL,
    "desdeMes" INTEGER NOT NULL,
    "hastaAnio" INTEGER,
    "hastaMes" INTEGER,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReduccionContribuciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReduccionContribuciones_empresaId_empleadoId_idx" ON "ReduccionContribuciones"("empresaId", "empleadoId");

