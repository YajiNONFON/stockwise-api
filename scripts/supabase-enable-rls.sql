-- Sécurité Supabase : active la protection au niveau des lignes (RLS) sur toutes
-- les tables de Stockwise. Sans cela, ces tables pourraient être lues via l'API
-- publique de Supabase (clé « anon »). L'API Stockwise n'est pas concernée : elle
-- se connecte avec le rôle « postgres », qui contourne la RLS.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
