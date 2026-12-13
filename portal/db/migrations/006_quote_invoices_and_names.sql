-- v1.3: branded quote documents, payable invoices and three-part person names.
-- Forward-only. Every tenant-owned table is RLS-protected; public invoice access
-- is exposed only through a narrow SECURITY DEFINER lookup on a 256-bit token hash.

ALTER TABLE aegis.users
 ADD COLUMN first_name text NOT NULL DEFAULT '',
 ADD COLUMN last_name text NOT NULL DEFAULT '',
 ADD COLUMN preferred_name text NOT NULL DEFAULT '';
ALTER TABLE aegis.customer_accounts
 ADD COLUMN first_name text NOT NULL DEFAULT '',
 ADD COLUMN last_name text NOT NULL DEFAULT '',
 ADD COLUMN preferred_name text NOT NULL DEFAULT '';

-- Backfill from the legacy single name. Existing accounts remain usable even when
-- the legacy value only contained one word; the next profile edit can complete it.
UPDATE aegis.users SET
 first_name = COALESCE(NULLIF(split_part(trim(name), ' ', 1), ''), 'Staff'),
 last_name = COALESCE(NULLIF(trim(substr(trim(name), length(split_part(trim(name), ' ', 1)) + 1)), ''), ''),
 preferred_name = ''
WHERE first_name = '';
UPDATE aegis.customer_accounts SET
 first_name = COALESCE(NULLIF(split_part(trim(name), ' ', 1), ''), 'Client'),
 last_name = COALESCE(NULLIF(trim(substr(trim(name), length(split_part(trim(name), ' ', 1)) + 1)), ''), ''),
 preferred_name = ''
WHERE first_name = '';

ALTER TABLE aegis.invoices
 ADD COLUMN quote_id uuid,
 ADD COLUMN subtotal_cents bigint NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
 ADD COLUMN tax_cents bigint NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
 ADD COLUMN notes text NOT NULL DEFAULT '',
 ADD COLUMN public_token_hash text,
 ADD COLUMN public_token_enc text NOT NULL DEFAULT '',
 ADD COLUMN issued_at timestamptz,
 ADD COLUMN sent_at timestamptz,
 ADD COLUMN paid_at timestamptz,
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN created_by uuid;
ALTER TABLE aegis.invoices
 ADD CONSTRAINT invoices_quote_fk FOREIGN KEY (tenant_id, quote_id) REFERENCES aegis.quotes(tenant_id, id),
 ADD CONSTRAINT invoices_tenant_id_key UNIQUE (tenant_id, id),
 ADD CONSTRAINT invoices_created_by_fk FOREIGN KEY (tenant_id, created_by) REFERENCES aegis.users(tenant_id, id);
CREATE UNIQUE INDEX invoices_quote_once ON aegis.invoices(tenant_id, quote_id) WHERE quote_id IS NOT NULL;
CREATE UNIQUE INDEX invoices_public_token ON aegis.invoices(public_token_hash) WHERE public_token_hash IS NOT NULL;
CREATE INDEX invoices_status_due ON aegis.invoices(tenant_id, status, due_at);

CREATE TABLE aegis.invoice_items (
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL REFERENCES aegis.tenants(id),
 invoice_id uuid NOT NULL,
 description text NOT NULL,
 quantity numeric(10,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
 unit_price_cents bigint NOT NULL CHECK (unit_price_cents >= 0),
 total_cents bigint NOT NULL CHECK (total_cents >= 0),
 sort_order integer NOT NULL DEFAULT 0,
 FOREIGN KEY (tenant_id, invoice_id) REFERENCES aegis.invoices(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX invoice_items_invoice ON aegis.invoice_items(tenant_id, invoice_id, sort_order);

ALTER TABLE aegis.payments ADD COLUMN invoice_id uuid;
ALTER TABLE aegis.payments
 ADD CONSTRAINT payments_invoice_fk FOREIGN KEY (tenant_id, invoice_id) REFERENCES aegis.invoices(tenant_id, id);
ALTER TABLE aegis.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE aegis.payments ADD CONSTRAINT payments_status_check CHECK (status IN ('pending','completed','failed','refunded','duplicate'));
CREATE INDEX payments_invoice ON aegis.payments(tenant_id, invoice_id) WHERE invoice_id IS NOT NULL;

ALTER TABLE aegis.invoice_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON aegis.invoice_items
 USING (tenant_id = NULLIF(current_setting('aegis.tenant_id', true), '')::uuid)
 WITH CHECK (tenant_id = NULLIF(current_setting('aegis.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON aegis.invoice_items TO aegis_app;

CREATE OR REPLACE FUNCTION aegis.invoice_scope(p_hash text)
RETURNS TABLE(tenant_id uuid, invoice_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT i.tenant_id, i.id
 FROM aegis.invoices i
 WHERE i.public_token_hash = p_hash
   AND i.status IN ('issued', 'paid')
$$;
REVOKE ALL ON FUNCTION aegis.invoice_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis.invoice_scope(text) TO aegis_app;

-- New default template for existing installations. The application also ships
-- this template in defaultTemplates() so new installations receive it at setup.
INSERT INTO aegis.email_templates(id, tenant_id, key, name, subject, html, text)
SELECT gen_random_uuid(), t.id, 'invoice_sent', 'Invoice sent',
 'Invoice {{invoice_number}} from {{business_name}}',
 '<!doctype html><html><body style="margin:0;background:#f5f1ea;font-family:Georgia,''Times New Roman'',serif;color:#1d1d1b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f1ea;padding:32px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e6ded1"><tr><td style="padding:28px 32px;border-bottom:1px solid #e6ded1;font-family:Arial,sans-serif;letter-spacing:4px;font-size:13px;color:#8a6a2f">{{business_name}}</td></tr><tr><td style="padding:36px 32px"><h1 style="font-size:28px;line-height:1.2;margin:0 0 16px;font-weight:400">Your invoice is ready.</h1><p style="font-size:15px;line-height:1.7;color:#5b554c;margin:0 0 22px">Hello {{customer_name}}, invoice {{invoice_number}} has been issued for {{total}}.</p><p style="font-size:14px;color:#5b554c">Due {{due_at}}. A branded PDF is attached for your records.</p><a href="{{invoice_url}}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:13px 22px;font-family:Arial,sans-serif;font-size:13px;margin-top:22px">View and pay invoice</a></td></tr><tr><td style="padding:20px 32px;background:#faf8f4;font-family:Arial,sans-serif;font-size:11px;color:#7b7367">Sent securely by {{business_name}}.</td></tr></table></td></tr></table></body></html>',
 'Hello {{customer_name}},

Invoice {{invoice_number}} has been issued for {{total}}.
Due: {{due_at}}
View and pay: {{invoice_url}}

A branded PDF is attached for your records.'
FROM aegis.tenants t
WHERE NOT EXISTS (
 SELECT 1 FROM aegis.email_templates e WHERE e.tenant_id = t.id AND e.key = 'invoice_sent'
);
