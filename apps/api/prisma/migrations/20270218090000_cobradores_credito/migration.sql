-- AlterTable
ALTER TABLE "Tercero" ADD COLUMN     "cobradorId" UUID,
ADD COLUMN     "diasMoraBloqueo" INTEGER,
ADD COLUMN     "limiteCredito" DECIMAL(18,2);

-- CreateTable
CREATE TABLE "Cobrador" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Cobrador_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cobrador_empresaId_nombre_key" ON "Cobrador"("empresaId", "nombre");

