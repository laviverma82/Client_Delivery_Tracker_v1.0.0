-- Align employment status with UI: RELEASED → INACTIVE (left the organization).
ALTER TYPE "CandidateStatus" RENAME VALUE 'RELEASED' TO 'INACTIVE';
