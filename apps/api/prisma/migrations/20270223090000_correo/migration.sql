-- AlterEnum
ALTER TYPE "InformeProgramado" ADD VALUE 'RESUMENES_CUENTA';

-- AlterTable
ALTER TABLE "ConfigCorreo" ADD COLUMN     "asuntoComprobante" TEXT,
ADD COLUMN     "asuntoRecibo" TEXT,
ADD COLUMN     "confirmacionLectura" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cuerpoComprobante" TEXT,
ADD COLUMN     "cuerpoRecibo" TEXT,
ADD COLUMN     "pausaMasivoSeg" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CorreoEnviado" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "destinatario" TEXT NOT NULL,
    "asunto" TEXT NOT NULL,
    "origenTipo" TEXT,
    "origenId" UUID,
    "estado" TEXT NOT NULL,
    "error" TEXT,
    "token" TEXT,
    "leidoEn" TIMESTAMP(3),
    "enviadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioId" UUID,

    CONSTRAINT "CorreoEnviado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorreoEnviado_token_key" ON "CorreoEnviado"("token");

-- CreateIndex
CREATE INDEX "CorreoEnviado_empresaId_enviadoEn_idx" ON "CorreoEnviado"("empresaId", "enviadoEn");

