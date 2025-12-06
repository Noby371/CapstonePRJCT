/*
  Warnings:

  - The values [EXECUTED] on the enum `AnggaranStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- CreateEnum
CREATE TYPE "AnggaranType" AS ENUM ('MASUK', 'KELUAR');

-- AlterEnum
BEGIN;
CREATE TYPE "AnggaranStatus_new" AS ENUM ('DRAFT', 'APPROVED', 'REALISASI', 'COMPLETED', 'CANCELLED');
ALTER TABLE "public"."anggaran" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "anggaran" ALTER COLUMN "status" TYPE "AnggaranStatus_new" USING ("status"::text::"AnggaranStatus_new");
ALTER TYPE "AnggaranStatus" RENAME TO "AnggaranStatus_old";
ALTER TYPE "AnggaranStatus_new" RENAME TO "AnggaranStatus";
DROP TYPE "public"."AnggaranStatus_old";
ALTER TABLE "anggaran" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- AlterTable
ALTER TABLE "anggaran" ADD COLUMN     "type" "AnggaranType" NOT NULL DEFAULT 'MASUK';
