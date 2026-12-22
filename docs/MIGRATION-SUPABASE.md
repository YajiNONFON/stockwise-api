# Passer la base de données de Render à Supabase

Le back-end ne change pas : seule la **base PostgreSQL** déménage. Render continue
d'héberger l'API ; Supabase stocke les données (fini la base Render qui expire).

Durée : environ 20 minutes. Rien n'est supprimé chez Render avant que vous soyez sûr.

---

## 1. Créer le projet Supabase

1. Sur [supabase.com](https://supabase.com) → **New project**.
2. Choisissez la région la plus proche de votre service Render (même continent).
3. Définissez un **mot de passe de base de données** solide et **gardez-le**.

## 2. Récupérer la bonne URL de connexion

Dans le projet : bouton **Connect** → onglet **ORM / Prisma** ou **Connection string** →
choisissez **Session pooler** (port **5432**).

```
postgresql://postgres.xxxxxxxxxxxx:[MOT_DE_PASSE]@aws-0-<région>.pooler.supabase.com:5432/postgres
```

> **Pourquoi « Session pooler » ?** La connexion « Direct » de Supabase utilise IPv6,
> que Render ne gère pas. Le Session pooler fonctionne partout et supporte aussi les
> migrations Prisma. Évitez « Transaction pooler » (port 6543) pour cette API.

Si le mot de passe contient des caractères spéciaux, encodez-les dans l'URL :
`@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`.

## 3. Copier les données existantes

### Option A — vous voulez garder vos données (recommandé)

1. Render → votre base PostgreSQL → copiez l'**External Database URL**.
2. Sur votre ordinateur, installez le client PostgreSQL (`pg_dump`, `pg_restore`, `psql`),
   en version **égale ou supérieure** à celle de la base Render.
3. Depuis le dossier `back/` :

```bash
RENDER_DATABASE_URL='postgresql://...render.com/...' \
SUPABASE_DATABASE_URL='postgresql://postgres.xxxx:MOT_DE_PASSE@aws-0-...pooler.supabase.com:5432/postgres' \
./scripts/migrate-render-to-supabase.sh
```

Le script exporte Render (sans le modifier), importe dans Supabase, active la
sécurité RLS, puis affiche le nombre de lignes de chaque table des deux côtés.
**Tous les ✓ doivent être présents** avant de continuer. Gardez le fichier
`stockwise-….dump` créé : c'est une sauvegarde complète.

### Option B — vous repartez de zéro

```bash
DATABASE_URL='<URL Supabase>' npx prisma migrate deploy
psql '<URL Supabase>' -f scripts/supabase-enable-rls.sql
```

## 4. Brancher l'API Render sur Supabase

1. Render → votre **Web Service** → **Environment**.
2. Remplacez la valeur de `DATABASE_URL` par l'URL Supabase (Session pooler).
3. Optionnel : `DB_POOL_MAX=10` (nombre de connexions ouvertes par le serveur).
4. Enregistrez : Render redéploie.

Pour appliquer automatiquement les futures migrations, dans les réglages du service
ajoutez une **Pre-Deploy Command** : `npx prisma migrate deploy`.

## 5. Vérifier

- Ouvrez `https://<votre-api>.onrender.com/health` : `"database": "connected"`.
- Connectez-vous à l'application, ouvrez le dashboard, créez une commande de test.
- Dans Supabase → **Table Editor** : vos tables et vos lignes sont là.

## 6. Nettoyer (plus tard)

Gardez la base Render une à deux semaines en lecture seule, le temps d'être serein,
puis supprimez-la. Conservez le fichier `.dump`.

---

## À savoir

- **Projet gratuit en pause :** Supabase met en pause un projet gratuit resté sans
  activité pendant environ une semaine. Le ping de l'API (`/health`, toutes les 14 min)
  interroge la base (`SELECT 1`), ce qui compte comme activité tant que votre service
  Render est actif. Vérifiez les limites actuelles du plan gratuit sur supabase.com/pricing.
- **Sauvegardes :** faites régulièrement un export (`pg_dump`) ; ne comptez pas
  uniquement sur le plan gratuit.
- **Sécurité (RLS) :** le script active la protection par lignes sur toutes les tables
  pour qu'elles ne soient pas lisibles via l'API publique de Supabase. L'API Stockwise
  n'est pas affectée (elle se connecte avec le rôle `postgres`). Après toute nouvelle
  migration créant une table, relancez `scripts/supabase-enable-rls.sql`.
- **Ne partagez jamais** le fichier `.env` ni l'URL de la base (elle contient le mot de passe).

## Dépannage

| Message | Cause probable |
| --- | --- |
| `P1001 Can't reach database server` / `ENETUNREACH` | URL « Direct » (IPv6) : utilisez le **Session pooler**. |
| `password authentication failed` | Mot de passe erroné, ou caractère spécial non encodé. |
| `too many clients` / `remaining connection slots` | Baissez `DB_POOL_MAX` (ex. 5). |
| `self-signed certificate in certificate chain` | Ne définissez pas `DATABASE_SSL=false` ; le SSL est géré automatiquement pour Supabase. |
| `pg_dump: server version mismatch` | Installez un client PostgreSQL de version ≥ celle du serveur Render. |
