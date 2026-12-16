-- AlterTable
ALTER TABLE "delivery_review_employee_notes" ADD COLUMN "image_mime" TEXT;
ALTER TABLE "delivery_review_employee_notes" ADD COLUMN "image_file_name" TEXT;
ALTER TABLE "delivery_review_employee_notes" ADD COLUMN "image_bytes" BYTEA;
