-- Separate operating cost from monthly salary (default 0 for existing rows)
ALTER TABLE "employee_cost_profiles"
ADD COLUMN "operating_cost" DECIMAL(14, 2) NOT NULL DEFAULT 0;
