CREATE TABLE users
(
    id         uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    google_id  text        NOT NULL UNIQUE,
    email      text        NOT NULL,
    name       text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions
(
    id         text PRIMARY KEY,
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
