-- Add client discount and free-services/conditions notes to invoices
ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS discount_cents BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    ADD COLUMN IF NOT EXISTS discount_label TEXT,
    ADD COLUMN IF NOT EXISTS notes_markdown TEXT;
