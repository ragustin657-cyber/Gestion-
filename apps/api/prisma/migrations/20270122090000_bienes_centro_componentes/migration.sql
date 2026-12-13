-- AlterTable
ALTER TABLE "BienUso" ADD COLUMN     "bienPadreId" UUID,
ADD COLUMN     "centroCostoId" UUID;

-- AddForeignKey
ALTER TABLE "BienUso" ADD CONSTRAINT "BienUso_bienPadreId_fkey" FOREIGN KEY ("bienPadreId") REFERENCES "BienUso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

