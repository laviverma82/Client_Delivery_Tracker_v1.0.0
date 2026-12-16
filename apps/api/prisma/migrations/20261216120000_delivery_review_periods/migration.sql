-- AlterTable: add free From–To period bounds for unlimited reviews per client
ALTER TABLE "delivery_reviews" ADD COLUMN "period_start" DATE;
ALTER TABLE "delivery_reviews" ADD COLUMN "period_end" DATE;

-- Backfill existing rows from year_month (full calendar month)
UPDATE "delivery_reviews"
SET
  "period_start" = (year_month || '-01')::date,
  "period_end" = ((year_month || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::date
WHERE "period_start" IS NULL OR "period_end" IS NULL;

ALTER TABLE "delivery_reviews" ALTER COLUMN "period_start" SET NOT NULL;
ALTER TABLE "delivery_reviews" ALTER COLUMN "period_end" SET NOT NULL;

-- Drop monthly uniqueness so multiple reviews per client/month are allowed
DROP INDEX IF EXISTS "delivery_reviews_client_id_year_month_key";

-- CreateIndex
CREATE INDEX "delivery_reviews_client_id_period_start_idx" ON "delivery_reviews"("client_id", "period_start");
