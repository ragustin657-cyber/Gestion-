-- E149: índice para el saldo de caja desde una fecha (disponibleCaja)
CREATE INDEX "MovimientoTesoreria_empresaId_cajaId_fecha_idx" ON "MovimientoTesoreria"("empresaId", "cajaId", "fecha");
