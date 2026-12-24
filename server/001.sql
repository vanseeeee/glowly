CREATE TABLE IF NOT EXISTS accounts (
 owner text PRIMARY KEY, state jsonb NOT NULL, wake bigint
);
CREATE INDEX IF NOT EXISTS next_delivery ON accounts(wake);
CREATE TABLE IF NOT EXISTS photos (
 owner text REFERENCES accounts(owner) ON DELETE CASCADE,
 id text NOT NULL, content bytea NOT NULL, PRIMARY KEY(owner,id)
);
