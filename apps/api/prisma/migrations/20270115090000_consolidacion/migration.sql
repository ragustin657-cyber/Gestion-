-- CreateTable
CREATE TABLE "GrupoConsolidacion" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "empresas" UUID[],
    "cuentasEliminacion" TEXT[],
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GrupoConsolidacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GrupoConsolidacion_empresaId_nombre_key" ON "GrupoConsolidacion"("empresaId", "nombre");

