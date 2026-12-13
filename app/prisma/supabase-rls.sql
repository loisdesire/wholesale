-- Run this ONCE in Supabase's SQL Editor BEFORE (or right after) running `npx prisma migrate deploy`.
-- It creates the restricted `wholesale_app` role used by DATABASE_URL so Postgres Row-Level Security (RLS)
-- enforces tenant isolation on every query.
-- Replace 'CHANGE_ME_STRONG_PASSWORD' with a strong random password before running.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wholesale_app') THEN
    CREATE ROLE wholesale_app LOGIN PASSWORD 'CHANGE_ME_STRONG_PASSWORD' NOSUPERUSER NOBYPASSRLS;
  ELSE
    ALTER ROLE wholesale_app WITH LOGIN PASSWORD 'CHANGE_ME_STRONG_PASSWORD' NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO wholesale_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wholesale_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wholesale_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wholesale_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON ALL SEQUENCES TO wholesale_app;
