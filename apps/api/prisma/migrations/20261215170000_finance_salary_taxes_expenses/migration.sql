-- Employee cost: rename CTC → monthly salary (operating cost), default 0
ALTER TABLE "employee_cost_profiles" RENAME COLUMN "monthly_ctc" TO "monthly_salary";
ALTER TABLE "employee_cost_profiles" ALTER COLUMN "monthly_salary" SET DEFAULT 0;
UPDATE "employee_cost_profiles" SET "monthly_salary" = 0 WHERE "monthly_salary" IS NULL;

-- Client finance: drop GSTIN / payment terms; add taxes & other expenses
ALTER TABLE "client_finance_profiles" DROP COLUMN IF EXISTS "gstin";
ALTER TABLE "client_finance_profiles" DROP COLUMN IF EXISTS "payment_terms_days";
ALTER TABLE "client_finance_profiles" ADD COLUMN "taxes" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "client_finance_profiles" ADD COLUMN "other_expenses" DECIMAL(14,2) NOT NULL DEFAULT 0;
