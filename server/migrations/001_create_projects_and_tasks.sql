CREATE TABLE projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL
);

CREATE TABLE tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
    due_date date,
    priority integer CHECK (priority IN (1,2,3,4)),
    recurrence jsonb,
    parent_id uuid REFERENCES tasks(id) ON DELETE CASCADE,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
);

INSERT INTO projects (name) VALUES ('Work') RETURNING id;
