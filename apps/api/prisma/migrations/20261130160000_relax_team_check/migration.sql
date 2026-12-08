-- Allow any EMPLOYEE_TEAM lookup code on candidates.team.
-- Team codes are validated in app via active lookup values; SUPPORT role rules stay in app code.
ALTER TABLE "candidates" DROP CONSTRAINT IF EXISTS "candidates_support_function_chk";

ALTER TABLE "candidates" ADD CONSTRAINT "candidates_support_function_chk" CHECK (
  (support_function IS NULL)
  OR (
    support_function = ANY (
      ARRAY['HR'::text, 'TA'::text, 'ACCOUNTS'::text, 'ADMIN'::text, 'FINANCE'::text]
    )
  )
);
