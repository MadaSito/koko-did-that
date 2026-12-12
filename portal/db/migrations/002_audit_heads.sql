CREATE TABLE aegis.audit_heads (
 tenant_id uuid PRIMARY KEY REFERENCES aegis.tenants(id), sequence bigint NOT NULL, hash text NOT NULL
);
ALTER TABLE aegis.audit_heads ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON aegis.audit_heads USING(tenant_id=NULLIF(current_setting('aegis.tenant_id',true),'')::uuid);
GRANT SELECT ON aegis.audit_heads TO aegis_app;
CREATE FUNCTION aegis.record_audit_head() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
DECLARE head aegis.audit_heads;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('audit:'||NEW.tenant_id::text,0));
 SELECT * INTO head FROM aegis.audit_heads WHERE tenant_id=NEW.tenant_id FOR UPDATE;
 IF NEW.sequence<>COALESCE(head.sequence,0)+1 OR NEW.previous_hash<>COALESCE(head.hash,repeat('0',64)) THEN RAISE EXCEPTION 'Audit chain sequence rejected'; END IF;
 INSERT INTO aegis.audit_heads(tenant_id,sequence,hash) VALUES(NEW.tenant_id,NEW.sequence,NEW.hash)
 ON CONFLICT(tenant_id) DO UPDATE SET sequence=EXCLUDED.sequence,hash=EXCLUDED.hash;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aegis.record_audit_head() FROM PUBLIC,aegis_app;
CREATE TRIGGER record_audit_head AFTER INSERT ON aegis.audit_events FOR EACH ROW EXECUTE FUNCTION aegis.record_audit_head();
