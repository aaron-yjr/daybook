ALTER TABLE tasks
    ADD COLUMN user_id uuid REFERENCES users (id) ON DELETE CASCADE;

UPDATE tasks SET user_id = (SELECT id FROM users ORDER BY created_at LIMIT 1);

ALTER TABLE tasks ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE projects
    ADD COLUMN user_id uuid REFERENCES users (id) ON DELETE CASCADE;

UPDATE projects SET user_id = (SELECT id FROM users ORDER BY created_at LIMIT 1);

ALTER TABLE projects ALTER COLUMN user_id SET NOT NULL;
