-- Informational end-of-shift time the cashier sets when opening the shift (drives reminders only).
ALTER TABLE "cash_shifts" ADD COLUMN "planned_end_at" TIMESTAMP(3);
