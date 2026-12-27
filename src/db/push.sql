-- Apply after private-accounts.sql with the database administrator.
BEGIN;
CREATE TABLE IF NOT EXISTS gymie_push (
  id uuid PRIMARY KEY, uid text NOT NULL REFERENCES gymie_accounts(uid) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE, keys jsonb NOT NULL, schedule jsonb NOT NULL,
  goal_at timestamptz, partner_at timestamptz
);
CREATE TABLE IF NOT EXISTS gymie_push_receipts (
  device uuid NOT NULL REFERENCES gymie_push(id) ON DELETE CASCADE,
  occurrence text NOT NULL, claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(device, occurrence)
);
-- No workout, location or identity is sent to other accounts. A member must be
-- sharing their own total and opt in to reminders to receive a board update.
CREATE OR REPLACE FUNCTION gymie_group_alert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.progress IS NOT NULL AND NEW.progress IS DISTINCT FROM OLD.progress THEN
    UPDATE gymie_push p SET partner_at=now()
    FROM gymie_members m WHERE m.group_id=NEW.group_id AND m.uid<>NEW.uid AND m.uid=p.uid
        AND m.progress IS NOT NULL AND (p.schedule->>'notifyPartnerChallenges')='true';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS gymie_alert_totals ON gymie_members;
CREATE TRIGGER gymie_alert_totals AFTER UPDATE OF progress ON gymie_members
FOR EACH ROW EXECUTE FUNCTION gymie_group_alert();
REVOKE ALL ON gymie_push, gymie_push_receipts FROM PUBLIC;
COMMIT;
