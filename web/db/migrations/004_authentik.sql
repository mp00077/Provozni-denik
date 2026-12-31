ALTER TABLE app_users ADD COLUMN authentik_sub TEXT UNIQUE CHECK (length(authentik_sub) BETWEEN 1 AND 255);
ALTER TABLE user_events DROP CONSTRAINT user_events_event_type_check;
ALTER TABLE user_events ADD CHECK (event_type IN ('created','deleted','password_reset','authentik_changed'));
