CREATE SCHEMA IF NOT EXISTS aegis;
REVOKE ALL ON SCHEMA aegis FROM PUBLIC;
GRANT USAGE ON SCHEMA aegis TO aegis_app;
CREATE TABLE aegis.tenants (
 id uuid PRIMARY KEY, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Phase 1 supports exactly one initialized workspace per deployment.
CREATE UNIQUE INDEX tenants_singleton ON aegis.tenants ((true));
CREATE TABLE aegis.users (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL,
 email text NOT NULL, password_hash text NOT NULL, totp_secret text NOT NULL, last_totp_counter bigint NOT NULL,
 role text NOT NULL CHECK (role IN ('admin','security','member')), disabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,email), UNIQUE(tenant_id,id)
);
CREATE UNIQUE INDEX users_email_lookup ON aegis.users (lower(email));
CREATE TABLE aegis.sessions (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), user_id uuid NOT NULL,
 token_hash text NOT NULL UNIQUE, csrf_token text NOT NULL, ip inet NOT NULL, user_agent text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 revoked_at timestamptz, FOREIGN KEY (tenant_id,user_id) REFERENCES aegis.users(tenant_id,id)
);
CREATE TABLE aegis.challenges (
 id uuid PRIMARY KEY, tenant_id uuid REFERENCES aegis.tenants(id), user_id uuid,
 kind text NOT NULL CHECK (kind IN ('bootstrap','login')), payload jsonb NOT NULL DEFAULT '{}',
 origin text NOT NULL, ip inet NOT NULL, attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((kind='bootstrap' AND tenant_id IS NULL AND user_id IS NULL) OR (kind='login' AND tenant_id IS NOT NULL AND user_id IS NOT NULL)),
 FOREIGN KEY (tenant_id,user_id) REFERENCES aegis.users(tenant_id,id)
);
CREATE TABLE aegis.audit_events (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), sequence bigint NOT NULL,
 timestamp timestamptz NOT NULL, actor_id uuid, session_id uuid, source_ip inet NOT NULL,
 action text NOT NULL, resource text NOT NULL, outcome text NOT NULL CHECK(outcome IN ('success','failure','denied')),
 correlation_id uuid NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', previous_hash text NOT NULL, hash text NOT NULL,
 UNIQUE(tenant_id,sequence)
);
CREATE TABLE aegis.bans (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), cidr cidr NOT NULL, reason text NOT NULL,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz, released_at timestamptz,
 FOREIGN KEY (tenant_id,created_by) REFERENCES aegis.users(tenant_id,id)
);
CREATE TABLE aegis.brand_settings (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id), name text NOT NULL,
 primary_color text NOT NULL DEFAULT '#174F46', secondary_color text NOT NULL DEFAULT '#ECEEE9', accent_color text NOT NULL DEFAULT '#D6A54A',
 primary_foreground text NOT NULL DEFAULT '#FFFFFF', secondary_foreground text NOT NULL DEFAULT '#000000', accent_foreground text NOT NULL DEFAULT '#000000',
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE aegis.services (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL, description text NOT NULL DEFAULT '',
 duration_minutes integer NOT NULL CHECK(duration_minutes > 0), price_cents bigint NOT NULL CHECK(price_cents >= 0), currency text NOT NULL DEFAULT 'USD',
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,id)
);
CREATE TABLE aegis.customers (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL, email text, phone text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,id)
);
CREATE TABLE aegis.appointments (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid NOT NULL, service_id uuid NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','completed','cancelled')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), CHECK(ends_at > starts_at),
 FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customers(tenant_id,id), FOREIGN KEY(tenant_id,service_id) REFERENCES aegis.services(tenant_id,id)
);
CREATE TABLE aegis.invoices (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), customer_id uuid NOT NULL, number text NOT NULL,
 total_cents bigint NOT NULL CHECK(total_cents >= 0), currency text NOT NULL DEFAULT 'USD', status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','paid','void')),
 due_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,number), FOREIGN KEY(tenant_id,customer_id) REFERENCES aegis.customers(tenant_id,id)
);
CREATE TABLE aegis.identity_providers (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL, type text NOT NULL CHECK(type IN ('entra','google','oidc','saml')),
 status text NOT NULL DEFAULT 'unconfigured' CHECK(status='unconfigured'), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE aegis.integrations (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), name text NOT NULL, type text NOT NULL,
 status text NOT NULL DEFAULT 'unconfigured' CHECK(status='unconfigured'), config jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE aegis.releases (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES aegis.tenants(id), version text NOT NULL, summary text NOT NULL,
 commit_sha text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(tenant_id,version)
);
CREATE TABLE aegis.auth_rate_limits (key_hash text PRIMARY KEY, window_start timestamptz NOT NULL, count integer NOT NULL);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['tenants','users','sessions','audit_events','bans','brand_settings','services','customers','appointments','invoices','identity_providers','integrations','releases'] LOOP
  EXECUTE format('ALTER TABLE aegis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_scope ON aegis.%I USING (%I = NULLIF(current_setting(''aegis.tenant_id'',true),'''')::uuid) WITH CHECK (%I = NULLIF(current_setting(''aegis.tenant_id'',true),'''')::uuid)',t, CASE WHEN t='tenants' THEN 'id' ELSE 'tenant_id' END, CASE WHEN t='tenants' THEN 'id' ELSE 'tenant_id' END);
 END LOOP;
END $$;
ALTER TABLE aegis.challenges ENABLE ROW LEVEL SECURITY;
CREATE POLICY challenge_scope ON aegis.challenges USING (
 (tenant_id = NULLIF(current_setting('aegis.tenant_id',true),'')::uuid) OR
 (tenant_id IS NULL AND id = NULLIF(current_setting('aegis.challenge_id',true),'')::uuid)
) WITH CHECK (
 (tenant_id = NULLIF(current_setting('aegis.tenant_id',true),'')::uuid) OR
 (tenant_id IS NULL AND id = NULLIF(current_setting('aegis.challenge_id',true),'')::uuid)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON aegis.tenants,aegis.users,aegis.sessions,aegis.challenges,aegis.bans,aegis.brand_settings,aegis.services,aegis.customers,aegis.appointments,aegis.invoices,aegis.identity_providers,aegis.integrations,aegis.releases TO aegis_app;
GRANT SELECT, INSERT ON aegis.audit_events TO aegis_app;
REVOKE UPDATE, DELETE, TRUNCATE ON aegis.audit_events FROM aegis_app;
-- Public ingress/authentication require narrowly constrained cross-tenant discovery. No raw table grants.
CREATE FUNCTION aegis.initialized() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT EXISTS(SELECT 1 FROM aegis.tenants) $$;
CREATE FUNCTION aegis.auth_user(p_email text) RETURNS TABLE(tenant_id uuid,user_id uuid,password_hash text) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT u.tenant_id,u.id,u.password_hash FROM aegis.users u WHERE lower(u.email)=lower(p_email) AND NOT u.disabled $$;
CREATE FUNCTION aegis.session_scope(p_hash text) RETURNS TABLE(tenant_id uuid,session_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT s.tenant_id,s.id FROM aegis.sessions s JOIN aegis.users u ON u.tenant_id=s.tenant_id AND u.id=s.user_id WHERE s.token_hash=p_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND NOT u.disabled $$;
CREATE FUNCTION aegis.challenge_scope(p_id uuid) RETURNS TABLE(tenant_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT c.tenant_id FROM aegis.challenges c WHERE c.id=p_id AND c.consumed_at IS NULL AND c.expires_at>clock_timestamp() $$;
CREATE FUNCTION aegis.ip_banned(p_ip inet) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$ SELECT EXISTS(SELECT 1 FROM aegis.bans WHERE p_ip <<= cidr AND released_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())) $$;
CREATE FUNCTION aegis.rate_limit(p_key text,p_max integer,p_seconds integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
DECLARE hits integer;
BEGIN
 IF p_max<1 OR p_seconds<1 THEN RETURN false; END IF;
 INSERT INTO aegis.auth_rate_limits(key_hash,window_start,count) VALUES(p_key,clock_timestamp(),1)
 ON CONFLICT(key_hash) DO UPDATE SET
 count=CASE WHEN auth_rate_limits.window_start < clock_timestamp()-make_interval(secs=>p_seconds) THEN 1 ELSE auth_rate_limits.count+1 END,
 window_start=CASE WHEN auth_rate_limits.window_start < clock_timestamp()-make_interval(secs=>p_seconds) THEN clock_timestamp() ELSE auth_rate_limits.window_start END RETURNING count INTO hits;
 RETURN hits <= p_max;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA aegis FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA aegis TO aegis_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA aegis REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE INDEX sessions_user_active ON aegis.sessions(tenant_id,user_id) WHERE revoked_at IS NULL;
CREATE INDEX audit_timestamp ON aegis.audit_events(tenant_id,timestamp DESC);
CREATE INDEX challenges_expiry ON aegis.challenges(expires_at);
CREATE INDEX bans_active ON aegis.bans(tenant_id) WHERE released_at IS NULL;
