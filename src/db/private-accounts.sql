-- Additive migration for existing Studio databases. Apply once using the admin role.
BEGIN;
CREATE TABLE IF NOT EXISTS gymie_accounts (
  uid text PRIMARY KEY, username text UNIQUE,
  revision integer NOT NULL DEFAULT 0, snapshot jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS gymie_groups (
  id uuid PRIMARY KEY, owner text NOT NULL REFERENCES gymie_accounts(uid) ON DELETE CASCADE,
  invitation uuid UNIQUE, title text NOT NULL, metric text NOT NULL CHECK (metric IN ('sessions','distance','recovery')),
  target integer NOT NULL CHECK (target BETWEEN 1 AND 9999),
  starts date NOT NULL, ends date NOT NULL CHECK (ends >= starts)
);
CREATE TABLE IF NOT EXISTS gymie_members (
  group_id uuid NOT NULL REFERENCES gymie_groups(id) ON DELETE CASCADE,
  uid text NOT NULL REFERENCES gymie_accounts(uid) ON DELETE CASCADE,
  alias text, progress real, milestone text, PRIMARY KEY (group_id, uid)
);
REVOKE ALL ON gymie_accounts, gymie_groups, gymie_members FROM PUBLIC;
COMMIT;
