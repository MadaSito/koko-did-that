-- KOKO DID THAT portal 1.2: catalog taxonomy, external storage, scheduled backups,
-- full user lifecycle, federated identity, dual email transports and secure integrations.

CREATE TABLE aegis.catalog_categories (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL,
 slug text NOT NULL, description text NOT NULL DEFAULT '', image_key text NOT NULL DEFAULT '',
 image_url text NOT NULL DEFAULT '', sort_order integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,slug)
);
CREATE INDEX catalog_categories_order ON aegis.catalog_categories(tenant_id,active,sort_order);

ALTER TABLE aegis.catalog_items
 ADD COLUMN category_id uuid,
 ADD COLUMN slug text NOT NULL DEFAULT '',
 ADD COLUMN image_key text NOT NULL DEFAULT '',
 ADD COLUMN image_url text NOT NULL DEFAULT '',
 ADD COLUMN sku text NOT NULL DEFAULT '',
 ADD CONSTRAINT catalog_items_category_fk FOREIGN KEY(tenant_id,category_id) REFERENCES aegis.catalog_categories(tenant_id,id) ON DELETE SET NULL;
CREATE UNIQUE INDEX catalog_items_slug_unique ON aegis.catalog_items(tenant_id,lower(slug)) WHERE slug <> '';
CREATE INDEX catalog_items_category ON aegis.catalog_items(tenant_id,category_id,sort_order);

CREATE TABLE aegis.media_assets (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), filename text NOT NULL,
 content_type text NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp','image/gif')),
 size_bytes integer NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 4194304), sha256 text NOT NULL,
 data bytea NOT NULL, created_by uuid, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,id)
);
CREATE INDEX media_assets_tenant ON aegis.media_assets(tenant_id,created_at DESC);
CREATE FUNCTION aegis.media_lookup(p_id uuid) RETURNS TABLE(tenant_id uuid,content_type text,filename text,sha256 text,data bytea)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT m.tenant_id,m.content_type,m.filename,m.sha256,m.data FROM aegis.media_assets m WHERE m.id=p_id $$;

CREATE TABLE aegis.storage_connections (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL,
 provider text NOT NULL CHECK(provider IN ('aws_s3','wasabi','backblaze_b2','azure_blob','sharepoint','onedrive','google_drive')),
 config_enc text NOT NULL DEFAULT '', enabled boolean NOT NULL DEFAULT true, is_default boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'untested' CHECK(status IN ('untested','ok','error')),
 last_tested_at timestamptz, last_error text NOT NULL DEFAULT '', created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,id)
);
CREATE UNIQUE INDEX storage_connections_default ON aegis.storage_connections(tenant_id) WHERE is_default;

ALTER TABLE aegis.backups ADD CONSTRAINT backups_tenant_id_key UNIQUE(tenant_id,id);

CREATE TABLE aegis.backup_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id), storage_connection_id uuid,
 schedule text NOT NULL DEFAULT 'manual' CHECK(schedule IN ('manual','daily','weekly','monthly')),
 hour_utc integer NOT NULL DEFAULT 2 CHECK(hour_utc BETWEEN 0 AND 23), day_of_week integer NOT NULL DEFAULT 1 CHECK(day_of_week BETWEEN 0 AND 6),
 day_of_month integer NOT NULL DEFAULT 1 CHECK(day_of_month BETWEEN 1 AND 28), retention_days integer NOT NULL DEFAULT 30 CHECK(retention_days BETWEEN 1 AND 3650),
 retention_count integer NOT NULL DEFAULT 14 CHECK(retention_count BETWEEN 1 AND 365), enabled boolean NOT NULL DEFAULT false,
 passphrase_enc text NOT NULL DEFAULT '', last_run_at timestamptz, next_run_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,storage_connection_id) REFERENCES aegis.storage_connections(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE aegis.backup_runs (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), backup_id uuid,
 storage_connection_id uuid, trigger text NOT NULL DEFAULT 'manual' CHECK(trigger IN ('manual','scheduled')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','completed','failed','pruned')),
 remote_key text NOT NULL DEFAULT '', size_bytes bigint NOT NULL DEFAULT 0, checksum text NOT NULL DEFAULT '',
 error text NOT NULL DEFAULT '', started_at timestamptz, completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,backup_id) REFERENCES aegis.backups(tenant_id,id) ON DELETE SET NULL,
 FOREIGN KEY(tenant_id,storage_connection_id) REFERENCES aegis.storage_connections(tenant_id,id) ON DELETE SET NULL
);
CREATE INDEX backup_runs_recent ON aegis.backup_runs(tenant_id,created_at DESC);

ALTER TABLE aegis.users
 ADD COLUMN display_name text NOT NULL DEFAULT '', ADD COLUMN auth_source text NOT NULL DEFAULT 'local'
 CHECK(auth_source IN ('local','entra','google','oidc','saml')),
 ADD COLUMN external_subject text NOT NULL DEFAULT '', ADD COLUMN external_issuer text NOT NULL DEFAULT '',
 ADD COLUMN must_change_password boolean NOT NULL DEFAULT false, ADD COLUMN password_set_at timestamptz,
 ADD COLUMN last_login_at timestamptz, ADD COLUMN created_by uuid, ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();
CREATE INDEX users_auth_source ON aegis.users(tenant_id,auth_source);
CREATE UNIQUE INDEX users_external_identity ON aegis.users(tenant_id,auth_source,external_issuer,external_subject) WHERE external_subject <> '';

ALTER TABLE aegis.identity_providers
 DROP CONSTRAINT identity_providers_status_check,
 ADD COLUMN display_name text NOT NULL DEFAULT '', ADD COLUMN enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN config_enc text NOT NULL DEFAULT '', ADD COLUMN domains jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN default_role text NOT NULL DEFAULT 'member' CHECK(default_role IN ('admin','security','member')),
 ALTER COLUMN status SET DEFAULT 'unconfigured', ADD COLUMN last_tested_at timestamptz,
 ADD COLUMN last_error text NOT NULL DEFAULT '', ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD CONSTRAINT identity_providers_status_check CHECK(status IN ('unconfigured','configured','error'));

ALTER TABLE aegis.identity_providers ADD CONSTRAINT identity_providers_tenant_id_key UNIQUE(tenant_id,id);

CREATE TABLE aegis.staff_tokens (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), user_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('reset_password','invite')), token_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL, consumed_at timestamptz, created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,user_id) REFERENCES aegis.users(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX staff_tokens_active ON aegis.staff_tokens(tenant_id,user_id) WHERE consumed_at IS NULL;
CREATE TABLE aegis.federation_states (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), provider_id uuid NOT NULL,
 state_hash text NOT NULL UNIQUE, nonce text NOT NULL, code_verifier_enc text NOT NULL DEFAULT '',
 return_to text NOT NULL DEFAULT '/workspace', expires_at timestamptz NOT NULL, consumed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,provider_id) REFERENCES aegis.identity_providers(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE aegis.email_transports (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), slot text NOT NULL CHECK(slot IN ('primary','secondary')),
 provider text NOT NULL CHECK(provider IN ('smtp','graph')), config_enc text NOT NULL DEFAULT '',
 enabled boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT 'untested' CHECK(status IN ('untested','ok','error')),
 last_tested_at timestamptz, last_error text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,slot)
);

CREATE TABLE aegis.webhook_endpoints (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL,
 url text NOT NULL, description text NOT NULL DEFAULT '', secret_enc text NOT NULL, events jsonb NOT NULL DEFAULT '[]'::jsonb,
 active boolean NOT NULL DEFAULT true, api_version text NOT NULL DEFAULT '2026-12-01', created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,id), CHECK(url ~ '^https://')
);
CREATE TABLE aegis.webhook_deliveries (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), endpoint_id uuid NOT NULL,
 event text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'pending'
 CHECK(status IN ('pending','success','failed')), attempts integer NOT NULL DEFAULT 0, response_status integer,
 response_excerpt text NOT NULL DEFAULT '', next_retry_at timestamptz, last_error text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), delivered_at timestamptz,
 FOREIGN KEY(tenant_id,endpoint_id) REFERENCES aegis.webhook_endpoints(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX webhook_deliveries_recent ON aegis.webhook_deliveries(tenant_id,created_at DESC);
CREATE INDEX webhook_deliveries_retry ON aegis.webhook_deliveries(status,next_retry_at) WHERE status='pending';

CREATE TABLE aegis.api_clients (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL,
 key_prefix text NOT NULL, key_hash text NOT NULL UNIQUE, scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
 active boolean NOT NULL DEFAULT true, expires_at timestamptz, last_used_at timestamptz, created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), revoked_at timestamptz, UNIQUE(tenant_id,id)
);
CREATE TABLE aegis.api_requests (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), client_id uuid, method text NOT NULL,
 path text NOT NULL, status_code integer NOT NULL, ip inet, user_agent text NOT NULL DEFAULT '', request_id text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,client_id) REFERENCES aegis.api_clients(tenant_id,id) ON DELETE SET NULL
);
CREATE INDEX api_requests_recent ON aegis.api_requests(tenant_id,created_at DESC);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['catalog_categories','media_assets','staff_tokens','federation_states','storage_connections','backup_settings','backup_runs','email_transports','webhook_endpoints','webhook_deliveries','api_clients','api_requests'] LOOP
  EXECUTE format('ALTER TABLE aegis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_scope ON aegis.%I USING (tenant_id = NULLIF(current_setting(''aegis.tenant_id'',true),'''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''aegis.tenant_id'',true),'''')::uuid)',t);
 END LOOP;
END $$;

GRANT SELECT,INSERT,UPDATE,DELETE ON aegis.catalog_categories,aegis.media_assets,aegis.staff_tokens,aegis.federation_states,aegis.storage_connections,aegis.backup_settings,aegis.backup_runs,aegis.email_transports,aegis.webhook_endpoints,aegis.webhook_deliveries,aegis.api_clients TO aegis_app;
GRANT SELECT,INSERT ON aegis.api_requests TO aegis_app;
REVOKE UPDATE,DELETE,TRUNCATE ON aegis.api_requests FROM aegis_app;
GRANT EXECUTE ON FUNCTION aegis.media_lookup(uuid) TO aegis_app;

DROP FUNCTION IF EXISTS aegis.auth_user(text);
CREATE FUNCTION aegis.auth_user(p_email text) RETURNS TABLE(tenant_id uuid,user_id uuid,password_hash text,auth_source text,must_change_password boolean)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT u.tenant_id,u.id,u.password_hash,u.auth_source,u.must_change_password FROM aegis.users u WHERE lower(u.email)=lower(p_email) AND NOT u.disabled $$;
GRANT EXECUTE ON FUNCTION aegis.auth_user(text) TO aegis_app;

CREATE FUNCTION aegis.api_client_lookup(p_hash text) RETURNS TABLE(tenant_id uuid,client_id uuid,scopes jsonb,active boolean,expires_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT c.tenant_id,c.id,c.scopes,c.active,c.expires_at FROM aegis.api_clients c WHERE c.key_hash=p_hash AND c.revoked_at IS NULL $$;
GRANT EXECUTE ON FUNCTION aegis.api_client_lookup(text) TO aegis_app;

CREATE FUNCTION aegis.federation_lookup(p_hash text) RETURNS TABLE(tenant_id uuid,state_id uuid,provider_id uuid,nonce text,code_verifier_enc text,return_to text,expires_at timestamptz,consumed_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT s.tenant_id,s.id,s.provider_id,s.nonce,s.code_verifier_enc,s.return_to,s.expires_at,s.consumed_at FROM aegis.federation_states s WHERE s.state_hash=p_hash $$;
GRANT EXECUTE ON FUNCTION aegis.federation_lookup(text) TO aegis_app;

CREATE FUNCTION aegis.staff_token_lookup(p_hash text) RETURNS TABLE(tenant_id uuid,user_id uuid,kind text,expires_at timestamptz,consumed_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT t.tenant_id,t.user_id,t.kind,t.expires_at,t.consumed_at FROM aegis.staff_tokens t WHERE t.token_hash=p_hash $$;
GRANT EXECUTE ON FUNCTION aegis.staff_token_lookup(text) TO aegis_app;

CREATE FUNCTION aegis.due_backup_tenants() RETURNS TABLE(tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT b.tenant_id FROM aegis.backup_settings b WHERE b.enabled AND b.next_run_at IS NOT NULL AND b.next_run_at<=clock_timestamp() $$;
GRANT EXECUTE ON FUNCTION aegis.due_backup_tenants() TO aegis_app;
