-- Passkey sign-in was removed.
DROP TABLE IF EXISTS "passkeys";

-- The teacher of a section's lab, when the timetable names one.
ALTER TABLE "sections" ADD COLUMN "lab_instructor" TEXT;
