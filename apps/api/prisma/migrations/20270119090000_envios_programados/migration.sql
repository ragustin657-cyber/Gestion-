-- CreateEnum
CREATE TYPE "InformeProgramado" AS ENUM ('VENTAS', 'MARGENES', 'ANTIGUEDAD_CLIENTES', 'ANTIGUEDAD_PROVEEDORES', 'ROTACION');

-- CreateEnum
CREATE TYPE "FrecuenciaEnvio" AS ENUM ('DIARIA', 'SEMANAL', 'MENSUAL');

-- CreateTable
CREATE TABLE "EnvioProgramado" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "informe" "InformeProgramado" NOT NULL,
    "agrupar" TEXT,
    "moneda" TEXT NOT NULL DEFAULT 'ARS',
    "periodo" TEXT NOT NULL,
    "formato" TEXT NOT NULL DEFAULT 'xlsx',
    "frecuencia" "FrecuenciaEnvio" NOT NULL,
    "dia" INTEGER,
    "destinatarios" TEXT[],
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "proximoEnvio" DATE NOT NULL,
    "ultimoEnvio" TIMESTAMP(3),
    "ultimoError" TEXT,
    "creadoPor" UUID NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnvioProgramado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnvioProgramado_activo_proximoEnvio_idx" ON "EnvioProgramado"("activo", "proximoEnvio");

-- CreateIndex
CREATE INDEX "EnvioProgramado_empresaId_idx" ON "EnvioProgramado"("empresaId");


-- Permiso para administrar los envíos programados
UPDATE "Rol" SET "permisos" = array_append("permisos", 'informes.programar')
WHERE "nombre" = 'Administrador' AND NOT ('informes.programar' = ANY("permisos"));
