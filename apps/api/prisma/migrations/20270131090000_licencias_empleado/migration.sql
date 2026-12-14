-- CreateEnum
CREATE TYPE "TipoLicencia" AS ENUM ('NACIMIENTO', 'MATRIMONIO', 'FALLECIMIENTO', 'FALLECIMIENTO_HERMANO', 'EXAMEN', 'SIN_GOCE');

-- CreateTable
CREATE TABLE "LicenciaEmpleado" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "empleadoId" UUID NOT NULL,
    "tipo" "TipoLicencia" NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "dias" INTEGER NOT NULL,
    "observaciones" TEXT,
    "creadoPor" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenciaEmpleado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LicenciaEmpleado_empresaId_empleadoId_desde_idx" ON "LicenciaEmpleado"("empresaId", "empleadoId", "desde");

