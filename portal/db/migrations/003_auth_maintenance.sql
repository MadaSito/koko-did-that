CREATE INDEX rate_limit_expiry ON aegis.auth_rate_limits(window_start);
CREATE OR REPLACE FUNCTION aegis.rate_limit(p_key text,p_max integer,p_seconds integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,aegis AS $$
DECLARE hits integer;
BEGIN
 IF p_max<1 OR p_max>100 OR p_seconds<1 OR p_seconds>3600 OR p_key !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 -- Bounded opportunistic cleanup: no scheduler/runtime service dependency, no retained enrollment seeds after expiry.
 DELETE FROM aegis.auth_rate_limits WHERE key_hash IN (SELECT key_hash FROM aegis.auth_rate_limits WHERE window_start<clock_timestamp()-interval '1 hour' LIMIT 100);
 DELETE FROM aegis.challenges WHERE id IN (SELECT id FROM aegis.challenges WHERE expires_at<clock_timestamp() LIMIT 100);
 INSERT INTO aegis.auth_rate_limits(key_hash,window_start,count) VALUES(p_key,clock_timestamp(),1)
 ON CONFLICT(key_hash) DO UPDATE SET
 count=CASE WHEN auth_rate_limits.window_start < clock_timestamp()-make_interval(secs=>p_seconds) THEN 1 ELSE LEAST(auth_rate_limits.count+1,1000000) END,
 window_start=CASE WHEN auth_rate_limits.window_start < clock_timestamp()-make_interval(secs=>p_seconds) THEN clock_timestamp() ELSE auth_rate_limits.window_start END RETURNING count INTO hits;
 RETURN hits <= p_max;
END $$;
REVOKE ALL ON FUNCTION aegis.rate_limit(text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis.rate_limit(text,integer,integer) TO aegis_app;
