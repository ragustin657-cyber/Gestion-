-- E172: marcas de Ganancias copiadas al cerrar la liquidación
ALTER TABLE "ReciboSueldoRenglon" ADD COLUMN "exentoGanancias" BOOLEAN,
ADD COLUMN "rubroExentoGanancias" "RubroExentoGanancias",
ADD COLUMN "noHabitualGanancias" BOOLEAN;
