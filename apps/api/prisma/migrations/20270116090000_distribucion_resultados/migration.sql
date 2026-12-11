-- CreateTable
CREATE TABLE "DistribucionResultados" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "ejercicioId" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "acta" TEXT,
    "resultado" DECIMAL(18,2) NOT NULL,
    "detalle" JSONB NOT NULL,
    "asientoId" UUID NOT NULL,
    "anuladoEn" TIMESTAMP(3),
    "motivoAnulacion" TEXT,
    "creadoPor" UUID NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DistribucionResultados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DistribucionResultados_empresaId_ejercicioId_idx" ON "DistribucionResultados"("empresaId", "ejercicioId");

-- CreateIndex
CREATE UNIQUE INDEX "DistribucionResultados_empresaId_numero_key" ON "DistribucionResultados"("empresaId", "numero");


-- Cuentas de la distribución de resultados (E76) en cada empresa con los rubros madre, y sus cuentas por concepto.
INSERT INTO "CuentaContable" ("id", "empresaId", "codigo", "nombre", "padreId", "imputable", "tipo", "activa", "monetaria")
SELECT gen_random_uuid(), p."empresaId", v.codigo, v.nombre, p."id", false, v.tipo::"TipoCuenta", true, v.monetaria
FROM "CuentaContable" p
JOIN (VALUES ('3', '3.3', 'Reservas', 'PATRIMONIO_NETO', false), ('2.1', '2.1.04', 'Otras deudas', 'PASIVO', true)) AS v(padre, codigo, nombre, tipo, monetaria)
  ON p."codigo" = v.padre AND p."imputable" = false
WHERE NOT EXISTS (SELECT 1 FROM "CuentaContable" x WHERE x."empresaId" = p."empresaId" AND x."codigo" = v.codigo);

INSERT INTO "CuentaContable" ("id", "empresaId", "codigo", "nombre", "padreId", "imputable", "tipo", "activa", "monetaria")
SELECT gen_random_uuid(), p."empresaId", v.codigo, v.nombre, p."id", true, v.tipo::"TipoCuenta", true, v.monetaria
FROM "CuentaContable" p
JOIN (VALUES
  ('3.3', '3.3.01', 'Reserva legal', 'PATRIMONIO_NETO', false),
  ('3.3', '3.3.02', 'Reservas facultativas', 'PATRIMONIO_NETO', false),
  ('2.1.04', '2.1.04.001', 'Dividendos a pagar', 'PASIVO', true),
  ('2.1.04', '2.1.04.002', 'Honorarios de directores a pagar', 'PASIVO', true)
) AS v(padre, codigo, nombre, tipo, monetaria)
  ON p."codigo" = v.padre AND p."imputable" = false
WHERE NOT EXISTS (SELECT 1 FROM "CuentaContable" x WHERE x."empresaId" = p."empresaId" AND x."codigo" = v.codigo);

INSERT INTO "ConfigCuenta" ("id", "empresaId", "concepto", "cuentaContableId")
SELECT gen_random_uuid(), c."empresaId", v.concepto, c."id"
FROM "CuentaContable" c
JOIN (VALUES ('CAPITAL_SOCIAL', '3.1.01', 'PATRIMONIO_NETO'), ('RESERVA_LEGAL', '3.3.01', 'PATRIMONIO_NETO'), ('RESERVAS_FACULTATIVAS', '3.3.02', 'PATRIMONIO_NETO'), ('DIVIDENDOS_A_PAGAR', '2.1.04.001', 'PASIVO'), ('HONORARIOS_DIRECTORES', '2.1.04.002', 'PASIVO')) AS v(concepto, codigo, tipo)
  ON c."codigo" = v.codigo AND c."imputable" = true AND c."tipo" = v.tipo::"TipoCuenta"
ON CONFLICT ("empresaId", "concepto") DO NOTHING;
