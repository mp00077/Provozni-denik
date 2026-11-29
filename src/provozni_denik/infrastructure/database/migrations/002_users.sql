CREATE TABLE app_users (
    username TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','operator','auditor')),
    auth_provider TEXT NOT NULL CHECK (auth_provider IN ('local','ad')),
    directory_upn TEXT,
    password_hash TEXT,
    session_revision TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK ((auth_provider='local' AND password_hash IS NOT NULL AND directory_upn IS NULL)
        OR (auth_provider='ad' AND password_hash IS NULL AND directory_upn IS NOT NULL))
);
CREATE UNIQUE INDEX unique_directory_upn ON app_users(lower(directory_upn)) WHERE directory_upn IS NOT NULL;
CREATE TABLE user_events (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL,
    actor TEXT NOT NULL,
    event_type TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    details TEXT NOT NULL
);
CREATE TRIGGER user_events_no_update BEFORE UPDATE ON user_events
BEGIN SELECT RAISE(ABORT, 'User audit cannot be modified'); END;
CREATE TRIGGER user_events_no_delete BEFORE DELETE ON user_events
BEGIN SELECT RAISE(ABORT, 'User audit cannot be modified'); END;
CREATE TABLE auth_attempts (username TEXT PRIMARY KEY, attempts INTEGER NOT NULL, resets_at REAL NOT NULL);
