-- CreateTable
CREATE TABLE "AsignacionEventual" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "empleadoId" UUID NOT NULL,
    "cuitUsuaria" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "puesto" TEXT NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AsignacionEventual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ObservacionLsd" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "liquidacionId" UUID NOT NULL,
    "empleadoId" UUID NOT NULL,
    "texto" TEXT NOT NULL,

    CONSTRAINT "ObservacionLsd_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AsignacionEventual_empresaId_empleadoId_idx" ON "AsignacionEventual"("empresaId", "empleadoId");

-- CreateIndex
CREATE INDEX "ObservacionLsd_empresaId_idx" ON "ObservacionLsd"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "ObservacionLsd_liquidacionId_empleadoId_key" ON "ObservacionLsd"("liquidacionId", "empleadoId");

-- AddForeignKey
ALTER TABLE "ObservacionLsd" ADD CONSTRAINT "ObservacionLsd_liquidacionId_fkey" FOREIGN KEY ("liquidacionId") REFERENCES "Liquidacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

