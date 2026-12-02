
-- CreateTable
CREATE TABLE "Formula" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "articuloId" UUID NOT NULL,
    "cantidadBase" DECIMAL(18,4) NOT NULL DEFAULT 1,
    "costoConversion" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "cuentaConversionId" UUID,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Formula_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormulaRenglon" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "formulaId" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "articuloId" UUID NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL,
    "mermaPct" DECIMAL(9,4) NOT NULL DEFAULT 0,

    CONSTRAINT "FormulaRenglon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrdenProduccion" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "articuloId" UUID NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL,
    "cantidadTerminada" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "depositoInsumosId" UUID NOT NULL,
    "depositoProductoId" UUID NOT NULL,
    "costoConversionUnitario" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "cuentaConversionId" UUID,
    "estado" "EstadoOrdenProduccion" NOT NULL DEFAULT 'PENDIENTE',
    "observaciones" TEXT,
    "motivoAnulacion" TEXT,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrdenProduccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrdenProduccionRenglon" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "ordenId" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "articuloId" UUID NOT NULL,
    "cantidadPorUnidad" DECIMAL(18,6) NOT NULL,
    "cantidadPlanificada" DECIMAL(18,4) NOT NULL,
    "cantidadConsumida" DECIMAL(18,4) NOT NULL DEFAULT 0,

    CONSTRAINT "OrdenProduccionRenglon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParteProduccion" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "ordenId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL,
    "costoInsumos" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "costoConversion" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "estado" "EstadoParteProduccion" NOT NULL DEFAULT 'VIGENTE',
    "motivoAnulacion" TEXT,
    "asientoId" UUID,
    "asientoAnulacionId" UUID,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParteProduccion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Formula_empresaId_articuloId_key" ON "Formula"("empresaId", "articuloId");

-- CreateIndex
CREATE UNIQUE INDEX "OrdenProduccion_empresaId_numero_key" ON "OrdenProduccion"("empresaId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "ParteProduccion_ordenId_numero_key" ON "ParteProduccion"("ordenId", "numero");

-- AddForeignKey
ALTER TABLE "FormulaRenglon" ADD CONSTRAINT "FormulaRenglon_formulaId_fkey" FOREIGN KEY ("formulaId") REFERENCES "Formula"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenProduccionRenglon" ADD CONSTRAINT "OrdenProduccionRenglon_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "OrdenProduccion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParteProduccion" ADD CONSTRAINT "ParteProduccion_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "OrdenProduccion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

