-- CreateTable
CREATE TABLE "FormatoLiquidacionTarjeta" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "tarjetaId" UUID NOT NULL,
    "tipoArchivo" "TipoArchivoExtracto" NOT NULL,
    "separador" TEXT,
    "hoja" TEXT,
    "filaInicio" INTEGER NOT NULL DEFAULT 2,
    "formatoFecha" TEXT NOT NULL,
    "separadorDecimal" TEXT NOT NULL DEFAULT ',',
    "columnaFechaPago" TEXT NOT NULL,
    "columnaReferencia" TEXT,
    "columnaLote" TEXT,
    "columnaCupon" TEXT NOT NULL,
    "columnaBruto" TEXT NOT NULL,
    "columnaArancel" TEXT,
    "columnaIvaArancel" TEXT,
    "columnaCostoFinanciero" TEXT,
    "columnaIvaCostoFinanciero" TEXT,
    "columnaRetIva" TEXT,
    "columnaRetIibb" TEXT,
    "columnaRetGanancias" TEXT,
    "columnaPercIva" TEXT,
    "columnaPercIibb" TEXT,
    "jurisdiccionIibb" TEXT,
    "columnaNeto" TEXT,

    CONSTRAINT "FormatoLiquidacionTarjeta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FormatoLiquidacionTarjeta_tarjetaId_key" ON "FormatoLiquidacionTarjeta"("tarjetaId");

