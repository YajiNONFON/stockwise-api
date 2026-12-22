import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../generated/prisma/client";

/**
 * Connexion PostgreSQL (Supabase en production, Render/local possibles).
 *
 * Variables :
 *  - DATABASE_URL     : URL de connexion (Supabase : « Session pooler », port 5432)
 *  - DATABASE_SSL     : "true" / "false" pour forcer le SSL (sinon automatique)
 *  - DATABASE_CA_CERT : certificat racine Supabase (optionnel, active la
 *                       vérification complète du certificat)
 *  - DB_POOL_MAX      : connexions max ouvertes par ce serveur (défaut 10)
 */
function buildPoolConfig() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return { connectionString: raw };

  const url = new URL(raw);
  const isSupabase = /\.supabase\.(co|com)$/.test(url.hostname);
  const forced = process.env.DATABASE_SSL;
  const useSsl = forced
    ? forced === "true"
    : isSupabase || url.searchParams.get("sslmode") === "require";

  // Le SSL est géré ci-dessous : on retire les paramètres d'URL qui le
  // redéfiniraient, ainsi que « pgbouncer » (réservé à l'ancien moteur Prisma).
  url.searchParams.delete("sslmode");
  url.searchParams.delete("pgbouncer");

  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");

  return {
    connectionString: url.toString(),
    ssl: useSsl
      ? ca
        ? { ca, rejectUnauthorized: true }
        : // Les poolers Supabase utilisent une autorité absente de Node
          { rejectUnauthorized: false }
      : undefined,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  };
}

const adapter = new PrismaPg(buildPoolConfig());

export const prisma = new PrismaClient({ adapter });
