-- CreateEnum
CREATE TYPE "ClaseSolicitud" AS ENUM ('VACACIONES', 'LICENCIA');

-- CreateEnum
CREATE TYPE "EstadoSolicitud" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA');

-- CreateTable
CREATE TABLE "SolicitudAusencia" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "empleadoId" UUID NOT NULL,
    "clase" "ClaseSolicitud" NOT NULL,
    "tipoLicencia" "TipoLicencia",
    "anio" INTEGER,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "dias" INTEGER NOT NULL,
    "observaciones" TEXT,
    "estado" "EstadoSolicitud" NOT NULL DEFAULT 'PENDIENTE',
    "solicitadoPor" UUID,
    "solicitadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resueltoPor" UUID,
    "resueltoEn" TIMESTAMP(3),
    "motivoRechazo" TEXT,
    "vacacionPeriodoId" UUID,
    "licenciaId" UUID,

    CONSTRAINT "SolicitudAusencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SolicitudAusencia_empresaId_estado_desde_idx" ON "SolicitudAusencia"("empresaId", "estado", "desde");

-- CreateIndex
CREATE INDEX "SolicitudAusencia_empresaId_empleadoId_desde_idx" ON "SolicitudAusencia"("empresaId", "empleadoId", "desde");


-- Permiso nuevo para los roles Administrador existentes
UPDATE "Rol" SET "permisos" = array_append("permisos", 'sueldos.solicitar') WHERE "nombre" = 'Administrador' AND NOT ('sueldos.solicitar' = ANY("permisos"));
