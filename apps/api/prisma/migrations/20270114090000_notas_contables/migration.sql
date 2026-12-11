-- CreateTable
CREATE TABLE "NotaContable" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "ejercicioId" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotaContable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotaContable_empresaId_ejercicioId_orden_idx" ON "NotaContable"("empresaId", "ejercicioId", "orden");

