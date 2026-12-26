-- Monotonic numbering. Existing generated suffixes reserve their sequence values.
CREATE SEQUENCE invoice_number_seq;
SELECT setval('invoice_number_seq', GREATEST(1,
    COALESCE((SELECT MAX(substring(invoice_number FROM '-([0-9]+)$')::bigint) FROM invoices), 0) + 1), false);

ALTER TABLE payments ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX payments_idempotency ON payments(invoice_id, idempotency_key);
ALTER TABLE payments ADD COLUMN reversed_at TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN reversal_reason TEXT;
ALTER TABLE payments ADD COLUMN reversal_kind TEXT CHECK (reversal_kind IN ('CORRECTION', 'REFUND'));

ALTER TABLE tasks ADD COLUMN due_date DATE;
ALTER TABLE tasks ADD COLUMN notes TEXT;
ALTER TABLE project_documents ADD COLUMN parent_document_id UUID REFERENCES project_documents(id) ON DELETE RESTRICT;
ALTER TABLE project_documents ADD COLUMN signed_pdf BYTEA;

CREATE TABLE client_followups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    due_date DATE NOT NULL,
    notes TEXT,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX followups_client_due ON client_followups(client_id, due_date) WHERE completed_at IS NULL;

-- Protect accepted content even through cascades or a future API code path.
CREATE FUNCTION protect_document_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.sent_at IS NOT NULL OR OLD.signed_at IS NOT NULL THEN
            RAISE EXCEPTION 'Sent documents must be archived, not deleted' USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.sent_at IS NOT NULL OR OLD.signed_at IS NOT NULL THEN
        IF ROW(NEW.title, NEW.version, NEW.content_markdown, NEW.doc_type, NEW.project_id, NEW.client_id, NEW.parent_document_id)
            IS DISTINCT FROM ROW(OLD.title, OLD.version, OLD.content_markdown, OLD.doc_type, OLD.project_id, OLD.client_id, OLD.parent_document_id)
            OR NEW.status = 'DRAFT' THEN
            RAISE EXCEPTION 'Create a new draft revision to change a sent document' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF OLD.signed_at IS NOT NULL AND (NEW.signed_at IS DISTINCT FROM OLD.signed_at
        OR (OLD.signed_pdf IS NOT NULL AND NEW.signed_pdf IS DISTINCT FROM OLD.signed_pdf)) THEN
        RAISE EXCEPTION 'Signed snapshot cannot be changed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER protect_document_version BEFORE UPDATE OR DELETE ON project_documents
    FOR EACH ROW EXECUTE FUNCTION protect_document_version();

-- These links must never connect different customers or different project scopes.
CREATE FUNCTION validate_workflow_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'tasks' THEN
        IF NEW.milestone_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM milestones WHERE id=NEW.milestone_id AND project_id=NEW.project_id) THEN
            RAISE EXCEPTION 'Milestone belongs to another project' USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'project_deployments' THEN
        IF NEW.credential_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM client_credentials c JOIN projects p ON p.client_id=c.client_id WHERE c.id=NEW.credential_id AND p.id=NEW.project_id) THEN
            RAISE EXCEPTION 'Credential belongs to another customer' USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'invoices' THEN
        IF NEW.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects WHERE id=NEW.project_id AND client_id=NEW.client_id) THEN
            RAISE EXCEPTION 'Project belongs to another customer' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER validate_task_link BEFORE INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION validate_workflow_links();
CREATE TRIGGER validate_deployment_link BEFORE INSERT OR UPDATE ON project_deployments FOR EACH ROW EXECUTE FUNCTION validate_workflow_links();
CREATE TRIGGER validate_invoice_link BEFORE INSERT OR UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION validate_workflow_links();

CREATE FUNCTION record_workflow_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    row_data jsonb;
    customer_id uuid;
BEGIN
    row_data := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
    IF TG_TABLE_NAME='clients' THEN customer_id := (row_data->>'id')::uuid;
    ELSIF row_data ? 'client_id' THEN customer_id := (row_data->>'client_id')::uuid;
    ELSE SELECT client_id INTO customer_id FROM projects WHERE id=(row_data->>'project_id')::uuid;
    END IF;
    INSERT INTO activity_logs(client_id,entity_type,entity_id,action,metadata_json)
    VALUES(customer_id,upper(TG_TABLE_NAME),(row_data->>'id')::uuid,upper(TG_TABLE_NAME)||'_'||TG_OP,
        jsonb_strip_nulls(jsonb_build_object('title',COALESCE(row_data->>'title',row_data->>'name',row_data->>'provider'), 'status',row_data->>'status','stage',row_data->>'stage')));
    RETURN NULL;
END $$;
CREATE TRIGGER client_activity AFTER UPDATE ON clients FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
CREATE TRIGGER project_activity AFTER UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
CREATE TRIGGER milestone_activity AFTER INSERT OR UPDATE OR DELETE ON milestones FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
CREATE TRIGGER task_activity AFTER INSERT OR UPDATE OR DELETE ON tasks FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
CREATE TRIGGER deployment_activity AFTER INSERT OR UPDATE OR DELETE ON project_deployments FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
CREATE TRIGGER followup_activity AFTER INSERT OR UPDATE OR DELETE ON client_followups FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
CREATE TRIGGER document_activity AFTER INSERT OR UPDATE OF title,version,status,content_markdown,client_visible ON project_documents FOR EACH ROW EXECUTE FUNCTION record_workflow_activity();
