-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'FINANCE_OWNER';

-- CreateTable
CREATE TABLE "employee_cost_profiles" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "monthly_ctc" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "effective_from" DATE NOT NULL,
    "notes" TEXT,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_cost_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_finance_profiles" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "legal_billing_name" TEXT,
    "gstin" TEXT,
    "payment_terms_days" INTEGER,
    "notes" TEXT,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_finance_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "employee_cost_profiles_candidate_id_key" ON "employee_cost_profiles"("candidate_id");

-- CreateIndex
CREATE INDEX "employee_cost_profiles_organization_id_idx" ON "employee_cost_profiles"("organization_id");

-- CreateIndex
CREATE INDEX "employee_cost_profiles_organization_id_effective_from_idx" ON "employee_cost_profiles"("organization_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "client_finance_profiles_client_id_key" ON "client_finance_profiles"("client_id");

-- CreateIndex
CREATE INDEX "client_finance_profiles_organization_id_idx" ON "client_finance_profiles"("organization_id");

-- AddForeignKey
ALTER TABLE "employee_cost_profiles" ADD CONSTRAINT "employee_cost_profiles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_cost_profiles" ADD CONSTRAINT "employee_cost_profiles_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_cost_profiles" ADD CONSTRAINT "employee_cost_profiles_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_finance_profiles" ADD CONSTRAINT "client_finance_profiles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_finance_profiles" ADD CONSTRAINT "client_finance_profiles_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_finance_profiles" ADD CONSTRAINT "client_finance_profiles_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
