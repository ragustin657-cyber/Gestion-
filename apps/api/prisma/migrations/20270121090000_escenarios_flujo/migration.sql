-- CreateTable
CREATE TABLE "EscenarioFlujo" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "demoraClientes" BOOLEAN NOT NULL DEFAULT false,
    "ajusteCobranzas" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "ajustePagos" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "sueldos" BOOLEAN NOT NULL DEFAULT false,
    "impuestos" BOOLEAN NOT NULL DEFAULT false,
    "partidas" JSONB NOT NULL DEFAULT '[]',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscenarioFlujo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EscenarioFlujo_empresaId_idx" ON "EscenarioFlujo"("empresaId");

