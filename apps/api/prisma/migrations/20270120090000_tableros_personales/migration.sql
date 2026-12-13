-- CreateTable
CREATE TABLE "TableroPersonal" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "usuarioId" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "predeterminado" BOOLEAN NOT NULL DEFAULT false,
    "componentes" JSONB NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TableroPersonal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TableroPersonal_empresaId_usuarioId_idx" ON "TableroPersonal"("empresaId", "usuarioId");

