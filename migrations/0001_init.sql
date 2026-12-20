-- Vocal Remover: sessions, subscriptions, contact messages.
-- Apply with: npx wrangler d1 migrations apply DB --env preview --remote
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_google_sub ON sessions(google_sub);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_google_sub TEXT NOT NULL,
  plan TEXT NOT NULL,
  billing_period TEXT NOT NULL,
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(user_google_sub);
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at INTEGER
);
