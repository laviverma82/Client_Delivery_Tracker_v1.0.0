-- Billable employees may optionally belong to a team (e.g. Leadership).
-- Not Applicable remains team IS NULL. Non-billable still requires a team.
ALTER TABLE "candidates" DROP CONSTRAINT IF EXISTS "candidates_team_chk";

ALTER TABLE "candidates" ADD CONSTRAINT "candidates_team_chk" CHECK (
  ("category" = 'NON_BILLABLE' AND "team" IS NOT NULL)
  OR ("category" = 'BENCH')
  OR ("category" = 'BILLABLE')
);
