-- KOKO DID THAT portal 1.1: customer accounts, booking, quotes, payments, email and backups.
-- Forward-only. Every tenant-owned table is RLS-protected; public lookups use narrow SECURITY DEFINER functions.

ALTER TABLE aegis.services
 ADD COLUMN category text NOT NULL DEFAULT 'General',
 ADD COLUMN deposit_required boolean,
 ADD COLUMN deposit_type text CHECK (deposit_type IN ('percentage','fixed')),
 ADD COLUMN deposit_value numeric(12,2),
 ADD COLUMN booking_interval_minutes integer CHECK (booking_interval_minutes BETWEEN 5 AND 480),
 ADD COLUMN buffer_minutes integer CHECK (buffer_minutes BETWEEN 0 AND 240);

ALTER TABLE aegis.customers ADD COLUMN customer_account_id uuid;
ALTER TABLE aegis.appointments
 ADD COLUMN customer_account_id uuid,
 ADD COLUMN notes text NOT NULL DEFAULT '',
 ADD COLUMN deposit_cents bigint NOT NULL DEFAULT 0 CHECK (deposit_cents >= 0),
 ADD COLUMN payment_status text NOT NULL DEFAULT 'not_required' CHECK (payment_status IN ('not_required','pending','deposit_paid','paid','refunded')),
 ADD COLUMN public_ref text;
ALTER TABLE aegis.appointments ADD CONSTRAINT appointments_tenant_id_key UNIQUE(tenant_id,id);

CREATE TABLE aegis.customer_accounts (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL,
 email text NOT NULL, phone text NOT NULL DEFAULT '', password_hash text NOT NULL,
 email_verified_at timestamptz, last_login_at timestamptz, disabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,email), UNIQUE(tenant_id,id)
);
CREATE UNIQUE INDEX customer_accounts_email_lookup ON aegis.customer_accounts(lower(email));

CREATE TABLE aegis.customer_sessions (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid NOT NULL,
 token_hash text NOT NULL UNIQUE, csrf_token text NOT NULL, ip inet NOT NULL, user_agent text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL, revoked_at timestamptz,
 FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customer_accounts(tenant_id,id)
);
CREATE INDEX customer_sessions_active ON aegis.customer_sessions(tenant_id,customer_id) WHERE revoked_at IS NULL;

CREATE TABLE aegis.customer_tokens (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('verify_email','reset_password')), token_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customer_accounts(tenant_id,id)
);

CREATE TABLE aegis.login_slides (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), eyebrow text NOT NULL DEFAULT '',
 title text NOT NULL, body text NOT NULL DEFAULT '', image_url text NOT NULL DEFAULT '',
 cta_label text NOT NULL DEFAULT '', cta_url text NOT NULL DEFAULT '', sort_order integer NOT NULL DEFAULT 0,
 active boolean NOT NULL DEFAULT true, starts_at timestamptz, ends_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX login_slides_order ON aegis.login_slides(tenant_id,active,sort_order);

CREATE TABLE aegis.booking_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id), interval_minutes integer NOT NULL DEFAULT 30 CHECK(interval_minutes BETWEEN 5 AND 480),
 buffer_minutes integer NOT NULL DEFAULT 0 CHECK(buffer_minutes BETWEEN 0 AND 240), lead_time_minutes integer NOT NULL DEFAULT 120 CHECK(lead_time_minutes BETWEEN 0 AND 20160),
 max_advance_days integer NOT NULL DEFAULT 90 CHECK(max_advance_days BETWEEN 1 AND 730), deposit_required boolean NOT NULL DEFAULT false,
 deposit_type text NOT NULL DEFAULT 'percentage' CHECK(deposit_type IN ('percentage','fixed')), deposit_value numeric(12,2) NOT NULL DEFAULT 25 CHECK(deposit_value >= 0),
 currency text NOT NULL DEFAULT 'AED', public_availability boolean NOT NULL DEFAULT true, timezone text NOT NULL DEFAULT 'Asia/Dubai',
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE aegis.availability_windows (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 start_time time NOT NULL, end_time time NOT NULL, active boolean NOT NULL DEFAULT true,
 CHECK(end_time > start_time)
);
CREATE TABLE aegis.availability_exceptions (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), date date NOT NULL, closed boolean NOT NULL DEFAULT true,
 start_time time, end_time time, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT clock_timestamp(), CHECK(start_time IS NULL OR end_time IS NULL OR end_time > start_time)
);
CREATE INDEX availability_exceptions_date ON aegis.availability_exceptions(tenant_id,date);
CREATE TABLE aegis.availability_slots (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
 service_id uuid, capacity integer NOT NULL DEFAULT 1 CHECK(capacity BETWEEN 1 AND 100), active boolean NOT NULL DEFAULT true,
 CHECK(end_time > start_time), FOREIGN KEY(tenant_id,service_id) REFERENCES aegis.services(tenant_id,id)
);
CREATE INDEX availability_slots_date ON aegis.availability_slots(tenant_id,date,start_time);

CREATE TABLE aegis.quotes (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid,
 number text NOT NULL, title text NOT NULL, notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','accepted','declined','expired')),
 currency text NOT NULL DEFAULT 'AED', subtotal_cents bigint NOT NULL DEFAULT 0 CHECK(subtotal_cents >= 0),
 tax_cents bigint NOT NULL DEFAULT 0 CHECK(tax_cents >= 0), total_cents bigint NOT NULL DEFAULT 0 CHECK(total_cents >= 0),
 deposit_cents bigint NOT NULL DEFAULT 0 CHECK(deposit_cents >= 0), public_token_hash text UNIQUE,
 expires_at timestamptz, sent_at timestamptz, accepted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,number), UNIQUE(tenant_id,id), FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customers(tenant_id,id)
);
CREATE TABLE aegis.quote_items (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), quote_id uuid NOT NULL,
 description text NOT NULL, quantity numeric(10,2) NOT NULL DEFAULT 1 CHECK(quantity > 0),
 unit_price_cents bigint NOT NULL CHECK(unit_price_cents >= 0), total_cents bigint NOT NULL CHECK(total_cents >= 0),
 sort_order integer NOT NULL DEFAULT 0, FOREIGN KEY(tenant_id,quote_id) REFERENCES aegis.quotes(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX quote_items_quote ON aegis.quote_items(tenant_id,quote_id,sort_order);

CREATE TABLE aegis.payments (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid,
 appointment_id uuid, quote_id uuid, order_id uuid, provider text NOT NULL CHECK(provider IN ('stripe','ziina')),
 provider_ref text, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed','failed','refunded')),
 amount_cents bigint NOT NULL CHECK(amount_cents > 0), currency text NOT NULL DEFAULT 'AED', description text NOT NULL DEFAULT '',
 receipt_number text, receipt_token_hash text UNIQUE, receipt_token_enc text NOT NULL DEFAULT '', paid_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customers(tenant_id,id),
 FOREIGN KEY(tenant_id,appointment_id) REFERENCES aegis.appointments(tenant_id,id),
 FOREIGN KEY(tenant_id,quote_id) REFERENCES aegis.quotes(tenant_id,id)
);
CREATE UNIQUE INDEX payments_provider_ref ON aegis.payments(tenant_id,provider,provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX payments_created ON aegis.payments(tenant_id,created_at DESC);

CREATE TABLE aegis.payment_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id),
 stripe_enabled boolean NOT NULL DEFAULT false, stripe_publishable_key text NOT NULL DEFAULT '',
 stripe_secret_enc text NOT NULL DEFAULT '', stripe_webhook_secret_enc text NOT NULL DEFAULT '',
 ziina_enabled boolean NOT NULL DEFAULT false, ziina_token_enc text NOT NULL DEFAULT '',
 ziina_webhook_secret_enc text NOT NULL DEFAULT '', ziina_test_mode boolean NOT NULL DEFAULT true,
 currency text NOT NULL DEFAULT 'AED', updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE aegis.email_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id),
 primary_provider text NOT NULL DEFAULT 'smtp' CHECK(primary_provider IN ('smtp','graph')),
 secondary_provider text CHECK(secondary_provider IS NULL OR secondary_provider IN ('smtp','graph')),
 smtp_host text NOT NULL DEFAULT '', smtp_port integer NOT NULL DEFAULT 587 CHECK(smtp_port BETWEEN 1 AND 65535),
 smtp_secure boolean NOT NULL DEFAULT true, smtp_user text NOT NULL DEFAULT '', smtp_password_enc text NOT NULL DEFAULT '',
 smtp_from text NOT NULL DEFAULT '', graph_tenant_id text NOT NULL DEFAULT '', graph_client_id text NOT NULL DEFAULT '',
 graph_client_secret_enc text NOT NULL DEFAULT '', graph_sender text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE aegis.email_templates (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), key text NOT NULL, name text NOT NULL,
 subject text NOT NULL, html text NOT NULL, text text NOT NULL, active boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,key)
);
CREATE TABLE aegis.email_log (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), template_key text NOT NULL DEFAULT '',
 recipient text NOT NULL, subject text NOT NULL, provider text NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sent','failed')),
 error_code text, message_id text, attempts integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), sent_at timestamptz
);
CREATE INDEX email_log_created ON aegis.email_log(tenant_id,created_at DESC);

CREATE TABLE aegis.announcements (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), title text NOT NULL, body text NOT NULL DEFAULT '',
 audience text NOT NULL DEFAULT 'all' CHECK(audience IN ('all','customers','staff')), active boolean NOT NULL DEFAULT true,
 starts_at timestamptz, ends_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX announcements_active ON aegis.announcements(tenant_id,active,created_at DESC);

CREATE TABLE aegis.backups (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), filename text NOT NULL, size_bytes bigint NOT NULL,
 checksum text NOT NULL, version text NOT NULL, note text NOT NULL DEFAULT '', created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE aegis.tenant_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id), locale text NOT NULL DEFAULT 'en',
 locale_overrides jsonb NOT NULL DEFAULT '{}'::jsonb, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE aegis.catalog_items (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL, description text NOT NULL DEFAULT '',
 kind text NOT NULL DEFAULT 'product' CHECK(kind IN ('product','service','custom')), price_cents bigint NOT NULL DEFAULT 0 CHECK(price_cents >= 0),
 currency text NOT NULL DEFAULT 'AED', active boolean NOT NULL DEFAULT true, sort_order integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,id)
);
CREATE TABLE aegis.checkout_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id), orders_enabled boolean NOT NULL DEFAULT true,
 checkout_mode text NOT NULL DEFAULT 'request' CHECK(checkout_mode IN ('request','payment','deposit')),
 tax_rate numeric(6,3) NOT NULL DEFAULT 0 CHECK(tax_rate >= 0 AND tax_rate <= 100), deposit_percent numeric(6,2) NOT NULL DEFAULT 25 CHECK(deposit_percent >= 1 AND deposit_percent <= 100), min_order_cents bigint NOT NULL DEFAULT 0 CHECK(min_order_cents >= 0),
 success_message text NOT NULL DEFAULT 'Thank you. Your order has been received and the atelier will be in touch.',
 statuses jsonb NOT NULL DEFAULT '["new","confirmed","in_progress","ready","completed","cancelled"]'::jsonb,
 custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb, updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE aegis.orders (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid, number text NOT NULL,
 status text NOT NULL DEFAULT 'new', currency text NOT NULL DEFAULT 'AED', subtotal_cents bigint NOT NULL DEFAULT 0 CHECK(subtotal_cents >= 0),
 tax_cents bigint NOT NULL DEFAULT 0 CHECK(tax_cents >= 0), total_cents bigint NOT NULL DEFAULT 0 CHECK(total_cents >= 0),
 deposit_cents bigint NOT NULL DEFAULT 0 CHECK(deposit_cents >= 0), discount_cents bigint NOT NULL DEFAULT 0 CHECK(discount_cents >= 0),
 discount_code text NOT NULL DEFAULT '', discount_type text NOT NULL DEFAULT '', payment_status text NOT NULL DEFAULT 'not_required' CHECK(payment_status IN ('not_required','pending','deposit_paid','paid','refunded')),
 customer_name text NOT NULL, customer_email text NOT NULL, customer_phone text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
 custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb, public_token_hash text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,number), UNIQUE(tenant_id,id), FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customers(tenant_id,id)
);
CREATE INDEX orders_created ON aegis.orders(tenant_id,created_at DESC);
CREATE TABLE aegis.order_items (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), order_id uuid NOT NULL, catalog_item_id uuid,
 description text NOT NULL, quantity numeric(10,2) NOT NULL DEFAULT 1 CHECK(quantity > 0), unit_price_cents bigint NOT NULL CHECK(unit_price_cents >= 0),
 total_cents bigint NOT NULL CHECK(total_cents >= 0), FOREIGN KEY(tenant_id,order_id) REFERENCES aegis.orders(tenant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,catalog_item_id) REFERENCES aegis.catalog_items(tenant_id,id)
);
CREATE TABLE aegis.order_status_events (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), order_id uuid NOT NULL, status text NOT NULL,
 note text NOT NULL DEFAULT '', actor_kind text NOT NULL DEFAULT 'staff' CHECK(actor_kind IN ('staff','customer','system')),
 actor_id uuid, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE aegis.payments ADD CONSTRAINT payments_order_fk FOREIGN KEY(tenant_id,order_id) REFERENCES aegis.orders(tenant_id,id);

CREATE TABLE aegis.discount_codes (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), code text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('fixed_cart','percentage','free')), value numeric(12,2) NOT NULL DEFAULT 0 CHECK(value >= 0),
 min_order_cents bigint NOT NULL DEFAULT 0 CHECK(min_order_cents >= 0), starts_at timestamptz, ends_at timestamptz,
 usage_limit integer CHECK(usage_limit IS NULL OR usage_limit > 0), usage_count integer NOT NULL DEFAULT 0 CHECK(usage_count >= 0),
 active boolean NOT NULL DEFAULT true, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,code)
);
CREATE INDEX discount_codes_active ON aegis.discount_codes(tenant_id,active,code);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['customer_accounts','customer_sessions','customer_tokens','login_slides','booking_settings','availability_windows','availability_exceptions','availability_slots','quotes','quote_items','payments','payment_settings','email_settings','email_templates','email_log','announcements','backups','tenant_settings','catalog_items','checkout_settings','orders','order_items','order_status_events','discount_codes'] LOOP
  EXECUTE format('ALTER TABLE aegis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_scope ON aegis.%I USING (tenant_id = NULLIF(current_setting(''aegis.tenant_id'',true),'''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''aegis.tenant_id'',true),'''')::uuid)',t);
 END LOOP;
END $$;

GRANT SELECT,INSERT,UPDATE,DELETE ON aegis.customer_accounts,aegis.customer_sessions,aegis.customer_tokens,aegis.login_slides,aegis.booking_settings,aegis.availability_windows,aegis.availability_exceptions,aegis.availability_slots,aegis.quotes,aegis.quote_items,aegis.payments,aegis.payment_settings,aegis.email_settings,aegis.email_templates,aegis.email_log,aegis.announcements,aegis.backups,aegis.tenant_settings,aegis.catalog_items,aegis.checkout_settings,aegis.orders,aegis.order_items,aegis.order_status_events,aegis.discount_codes TO aegis_app;

-- Public/customer ingress helpers. Each returns the minimum row needed and never exposes unrelated tenant data.
CREATE OR REPLACE FUNCTION aegis.public_tenant() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT id FROM aegis.tenants ORDER BY created_at LIMIT 1
$$;
CREATE OR REPLACE FUNCTION aegis.customer_auth(p_email text) RETURNS TABLE(tenant_id uuid,customer_id uuid,password_hash text,email_verified boolean,disabled boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT a.tenant_id,a.id,a.password_hash,a.email_verified_at IS NOT NULL,a.disabled FROM aegis.customer_accounts a WHERE lower(a.email)=lower(p_email) LIMIT 1
$$;
CREATE OR REPLACE FUNCTION aegis.customer_session_scope(p_hash text) RETURNS TABLE(tenant_id uuid,session_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT s.tenant_id,s.id FROM aegis.customer_sessions s JOIN aegis.customer_accounts a ON a.tenant_id=s.tenant_id AND a.id=s.customer_id
 WHERE s.token_hash=p_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND NOT a.disabled
$$;
CREATE OR REPLACE FUNCTION aegis.quote_scope(p_hash text) RETURNS TABLE(tenant_id uuid,quote_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT q.tenant_id,q.id FROM aegis.quotes q WHERE q.public_token_hash=p_hash AND q.status IN ('sent','accepted') AND (q.expires_at IS NULL OR q.expires_at>clock_timestamp())
$$;
CREATE OR REPLACE FUNCTION aegis.payment_scope(p_ref text) RETURNS TABLE(tenant_id uuid,payment_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT p.tenant_id,p.id FROM aegis.payments p WHERE p.provider_ref=p_ref LIMIT 1
$$;
CREATE OR REPLACE FUNCTION aegis.receipt_scope(p_hash text) RETURNS TABLE(tenant_id uuid,payment_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT p.tenant_id,p.id FROM aegis.payments p WHERE p.receipt_token_hash=p_hash LIMIT 1
$$;
CREATE OR REPLACE FUNCTION aegis.order_scope(p_hash text) RETURNS TABLE(tenant_id uuid,order_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT o.tenant_id,o.id FROM aegis.orders o WHERE o.public_token_hash=p_hash LIMIT 1
$$;
CREATE OR REPLACE FUNCTION aegis.appointment_scope(p_hash text) RETURNS TABLE(tenant_id uuid,appointment_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
 SELECT a.tenant_id,a.id FROM aegis.appointments a WHERE a.public_ref=p_hash LIMIT 1
$$;
REVOKE ALL ON FUNCTION aegis.public_tenant() FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.customer_auth(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.customer_session_scope(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.quote_scope(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.payment_scope(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.receipt_scope(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.order_scope(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aegis.appointment_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis.public_tenant() TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.customer_auth(text) TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.customer_session_scope(text) TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.quote_scope(text) TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.payment_scope(text) TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.receipt_scope(text) TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.order_scope(text) TO aegis_app;
GRANT EXECUTE ON FUNCTION aegis.appointment_scope(text) TO aegis_app;
