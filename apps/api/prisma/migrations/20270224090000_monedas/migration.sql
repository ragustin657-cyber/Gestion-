-- AlterTable
ALTER TABLE "Moneda" ADD COLUMN     "codigoArca" TEXT;

-- CreateTable
CREATE TABLE "MonedaEmpresa" (
    "empresaId" UUID NOT NULL,
    "monedaCodigo" TEXT NOT NULL,

    CONSTRAINT "MonedaEmpresa_pkey" PRIMARY KEY ("empresaId","monedaCodigo")
);


-- Catálogo (entrega 118): códigos de moneda de ARCA
UPDATE "Moneda" SET "codigoArca" = 'PES' WHERE "codigo" = 'ARS';
UPDATE "Moneda" SET "codigoArca" = 'DOL' WHERE "codigo" = 'USD';
INSERT INTO "Moneda" ("codigo", "nombre", "simbolo", "codigoArca") VALUES
  ('EUR', 'Euro', '€', '060'),
  ('BRL', 'Real', 'R$', '012'),
  ('UYU', 'Peso uruguayo', '$U', '011'),
  ('CLP', 'Peso chileno', 'CLP', '033'),
  ('PYG', 'Guaraní', '₲', '029'),
  ('BOB', 'Boliviano', 'Bs', '031'),
  ('MXN', 'Peso mexicano', 'MXN', '010'),
  ('CAD', 'Dólar canadiense', 'CA$', '018'),
  ('GBP', 'Libra esterlina', '£', '021'),
  ('CHF', 'Franco suizo', 'CHF', '009'),
  ('JPY', 'Yen', '¥', '019'),
  ('CNY', 'Yuan', 'CN¥', '064')
ON CONFLICT ("codigo") DO NOTHING;
