-- Add FULLSTACK to projects.category CHECK constraint
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_category_check;
ALTER TABLE projects
    ADD CONSTRAINT projects_category_check
    CHECK (category IN ('WEBSITE', 'WEBAPP', 'DATABASE', 'BACKEND', 'AUTH', 'SOFTWARE', 'MOBILE', 'FULLSTACK'));
