import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Les migrations peuvent utiliser une connexion directe (DIRECT_URL) ;
    // sinon on utilise la même URL que l'application.
    url: process.env.DIRECT_URL || env("DATABASE_URL"),
  },
});
