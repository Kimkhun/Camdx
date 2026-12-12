-- One PostgreSQL server, but one database and one user per system.
-- Each user can connect to its own database only.
\getenv hospital_pw HOSPITAL_DB_PASSWORD
\getenv registry_pw REGISTRY_DB_PASSWORD
\getenv national_id_pw NATIONAL_ID_DB_PASSWORD
\getenv idpoor_pw IDPOOR_DB_PASSWORD
\getenv nsaf_pw NSAF_DB_PASSWORD
\getenv immunization_pw IMMUNIZATION_DB_PASSWORD
\getenv gateway_pw GATEWAY_DB_PASSWORD

CREATE ROLE hospital_user     LOGIN PASSWORD :'hospital_pw';
CREATE ROLE registry_user     LOGIN PASSWORD :'registry_pw';
CREATE ROLE national_id_user  LOGIN PASSWORD :'national_id_pw';
CREATE ROLE idpoor_user       LOGIN PASSWORD :'idpoor_pw';
CREATE ROLE nsaf_user         LOGIN PASSWORD :'nsaf_pw';
CREATE ROLE immunization_user LOGIN PASSWORD :'immunization_pw';
CREATE ROLE gateway_user      LOGIN PASSWORD :'gateway_pw';

CREATE DATABASE hospital_db     OWNER hospital_user;
CREATE DATABASE registry_db     OWNER registry_user;
CREATE DATABASE national_id_db  OWNER national_id_user;
CREATE DATABASE idpoor_db       OWNER idpoor_user;
CREATE DATABASE nsaf_db         OWNER nsaf_user;
CREATE DATABASE immunization_db OWNER immunization_user;
CREATE DATABASE gateway_db;

-- By default every role may connect to every database. Take that away.
REVOKE CONNECT ON DATABASE postgres        FROM PUBLIC;
REVOKE CONNECT ON DATABASE template1       FROM PUBLIC;
REVOKE ALL ON DATABASE hospital_db         FROM PUBLIC;
REVOKE ALL ON DATABASE registry_db         FROM PUBLIC;
REVOKE ALL ON DATABASE national_id_db      FROM PUBLIC;
REVOKE ALL ON DATABASE idpoor_db           FROM PUBLIC;
REVOKE ALL ON DATABASE nsaf_db             FROM PUBLIC;
REVOKE ALL ON DATABASE immunization_db     FROM PUBLIC;
REVOKE ALL ON DATABASE gateway_db          FROM PUBLIC;
GRANT CONNECT ON DATABASE gateway_db TO gateway_user;

-- The audit log belongs to the database admin. The gateway may only add and read entries.
\connect gateway_db
GRANT USAGE, CREATE ON SCHEMA public TO gateway_user;

CREATE TABLE audit_log (
  seq             BIGINT PRIMARY KEY,
  ts              TEXT NOT NULL,
  message_id      TEXT NOT NULL,
  client          TEXT NOT NULL,
  service         TEXT NOT NULL,
  purpose         TEXT NOT NULL,
  user_id         TEXT NOT NULL,
  result          TEXT NOT NULL,
  status_code     INT  NOT NULL,
  reason          TEXT NOT NULL,
  request_hash    TEXT NOT NULL,
  response_hash   TEXT NOT NULL,
  stripped_fields TEXT NOT NULL,
  event           TEXT NOT NULL DEFAULT '',  -- EventNotification envelope (feature F); no personal data
  prev_hash       TEXT NOT NULL,
  entry_hash      TEXT NOT NULL
);
GRANT SELECT, INSERT ON audit_log TO gateway_user;

-- Demo helpers only (a real deployment would not create these two functions).
-- Simulates an insider with database access quietly rewriting history.
CREATE FUNCTION demo_tamper() RETURNS BIGINT LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE audit_log
     SET result = CASE result WHEN 'DENIED' THEN 'ALLOWED' ELSE 'DENIED' END
   WHERE seq = coalesce((SELECT max(seq) FROM audit_log WHERE result = 'DENIED'),
                        (SELECT (max(seq) + 1) / 2 FROM audit_log))
  RETURNING seq;
$$;
CREATE FUNCTION demo_reset_audit() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  TRUNCATE audit_log;
$$;
REVOKE ALL ON FUNCTION demo_tamper(), demo_reset_audit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION demo_tamper(), demo_reset_audit() TO gateway_user;
