-- Replace employee-month delivery reviews with client-month reviews + employee callouts.

-- Wipe existing employee-grain reviews (replace strategy).
DELETE FROM "delivery_reviews";

-- Drop old unique / FK on candidate.
DROP INDEX IF EXISTS "delivery_reviews_candidate_id_year_month_key";
ALTER TABLE "delivery_reviews" DROP CONSTRAINT IF EXISTS "delivery_reviews_candidate_id_fkey";

-- Switch primary subject from candidate to client.
ALTER TABLE "delivery_reviews" DROP COLUMN IF EXISTS "candidate_id";
ALTER TABLE "delivery_reviews" ADD COLUMN "client_id" UUID NOT NULL;

ALTER TABLE "delivery_reviews"
  ADD CONSTRAINT "delivery_reviews_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "delivery_reviews_client_id_year_month_key"
  ON "delivery_reviews"("client_id", "year_month");

CREATE INDEX "delivery_reviews_client_id_idx"
  ON "delivery_reviews"("client_id");

-- Note type enum + employee callout table.
CREATE TYPE "DeliveryReviewNoteType" AS ENUM ('ESCALATION', 'APPRECIATION');

CREATE TABLE "delivery_review_employee_notes" (
  "id" UUID NOT NULL,
  "delivery_review_id" UUID NOT NULL,
  "candidate_id" UUID NOT NULL,
  "note_type" "DeliveryReviewNoteType" NOT NULL,
  "notes" TEXT NOT NULL,
  "utilization_pct" DECIMAL(5,2),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "delivery_review_employee_notes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "delivery_review_employee_notes_delivery_review_id_candidate_id_key"
  ON "delivery_review_employee_notes"("delivery_review_id", "candidate_id");

CREATE INDEX "delivery_review_employee_notes_candidate_id_idx"
  ON "delivery_review_employee_notes"("candidate_id");

ALTER TABLE "delivery_review_employee_notes"
  ADD CONSTRAINT "delivery_review_employee_notes_delivery_review_id_fkey"
  FOREIGN KEY ("delivery_review_id") REFERENCES "delivery_reviews"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "delivery_review_employee_notes"
  ADD CONSTRAINT "delivery_review_employee_notes_candidate_id_fkey"
  FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
