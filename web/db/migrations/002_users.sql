CREATE TABLE app_users (
  username TEXT PRIMARY KEY CHECK (length(username) BETWEEN 1 AND 100),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
  role TEXT NOT NULL CHECK (role IN ('admin','operator','auditor')),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE user_initialization (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  initialized_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE user_events (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL,
  actor TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created','deleted','password_reset')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  details JSONB NOT NULL
);
CREATE TRIGGER user_events_no_change BEFORE UPDATE OR DELETE ON user_events
FOR EACH ROW EXECUTE FUNCTION prevent_audit_change();
