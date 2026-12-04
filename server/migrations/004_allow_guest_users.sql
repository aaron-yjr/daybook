-- Guest users have no Google account and no email. UNIQUE still allows many NULL google_ids,
-- because NULL never equals NULL.
ALTER TABLE users ALTER COLUMN google_id DROP NOT NULL;
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
