-- CreateEnum
CREATE TYPE "FuncionGasto" AS ENUM ('COSTO', 'ADMINISTRACION', 'COMERCIALIZACION', 'FINANCIACION');

-- AlterTable
ALTER TABLE "CuentaContable" ADD COLUMN     "funcionGasto" "FuncionGasto";


-- Funciones por defecto para las cuentas del plan modelo ya cargadas (mismo criterio que funcionGastoPorDefecto)
UPDATE "CuentaContable" SET "funcionGasto" = CASE
  WHEN codigo = '5.1' OR codigo LIKE '5.1.%' THEN 'COSTO'::"FuncionGasto"
  WHEN codigo IN ('5.2.02', '5.2.03') OR codigo LIKE '5.2.02.%' OR codigo LIKE '5.2.03.%' THEN 'FINANCIACION'::"FuncionGasto"
  WHEN codigo IN ('5.2.12', '5.2.13') OR codigo LIKE '5.2.12.%' OR codigo LIKE '5.2.13.%' THEN 'COMERCIALIZACION'::"FuncionGasto"
  ELSE 'ADMINISTRACION'::"FuncionGasto" END
WHERE tipo = 'RESULTADO_NEGATIVO' AND codigo <> '5';
