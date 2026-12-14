-- AlterTable
ALTER TABLE "Convenio" ADD COLUMN     "diasVacacionesAdicionales" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "vacacionesHabiles" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "VacacionPeriodo" ADD COLUMN     "diasSaldo" INTEGER;
UPDATE "VacacionPeriodo" SET "diasSaldo" = "dias";
ALTER TABLE "VacacionPeriodo" ALTER COLUMN "diasSaldo" SET NOT NULL;

-- CreateTable
CREATE TABLE "Feriado" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" TEXT NOT NULL,

    CONSTRAINT "Feriado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Feriado_empresaId_fecha_key" ON "Feriado"("empresaId", "fecha");

