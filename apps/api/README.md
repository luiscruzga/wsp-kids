# Pandi API

Backend de Pandi (chat seguro para niños con control parental). Hono 5 + Drizzle + Postgres (Neon o PGlite local).
Contrato completo de endpoints: [`../../docs/api-contract.md`](../../docs/api-contract.md).

## Arranque rápido (sin cuentas externas)

```bash
npm install
npm run db:seed     # crea .data/pglite, aplica migraciones y datos demo
npm run dev         # http://localhost:4000
```

Sin variables de entorno se usa **PGlite** local y **auth mock** (login en 2 pasos; código universal `123456`).
Usuarios demo (contraseña `pandi1234`): `admin@pandi.dev`, `papa.luis@pandi.dev`, `mama.carla@pandi.dev`,
`papa.pedro@pandi.dev`, `mama.andrea@pandi.dev`; niños por username: `sofia`, `emi`, `mati`, `valen`, `tomi`, `jose`.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor local con recarga (`src/dev-server.ts`) |
| `npm run typecheck` / `build` | `tsc --noEmit` |
| `npm test` | Vitest (moderación + integración con PGlite en memoria) |
| `npm run db:generate` | Genera migraciones SQL desde `src/db/schema.ts` → `drizzle/` |
| `npm run db:migrate` | Aplica migraciones (Neon si hay `DATABASE_URL`, si no PGlite) |
| `npm run db:seed` | Migra + datos demo (idempotente) |
| `npm run db:reset` | Borra PGlite local (en Neon exige `-- --force`) |

## Estructura

```
src/
  index.ts          entrada Vercel (export default app)
  dev-server.ts     servidor Node local
  create-app.ts     middlewares (CORS, headers, límites, rate limit) + rutas
  env.ts            configuración
  auth/             Clerk / mock JWT, middleware requireAuth / requireRole
  db/               schema Drizzle, cliente (Neon | PGlite), seed
  moderation/       normalización + términos ES-CL/ES/EN + detectores (teléfono, email, dirección)
  routes/           auth, me/sync, rooms/mensajes, media, llamadas, niños (SOS/compras), juegos, padres, admin, webhooks
  services/         autorización, serialización, push (Expo + Web Push), resumen, salas
drizzle/            migraciones SQL
scripts/            migrate / seed / reset
tests/              vitest
```

## Despliegue en Vercel

Proyecto independiente con *Root Directory* `apps/api`. Vercel detecta Hono y usa `src/index.ts`.
1. Conecta Neon (Marketplace) → define `DATABASE_URL`.
2. `DATABASE_URL=... npm run db:migrate && npm run db:seed` (desde local o CI).
3. Configura `MOCK_JWT_SECRET`, `MEDIA_SIGNING_SECRET`, `CORS_ORIGINS` (URL de la web) y, cuando lo tengas, Clerk/LiveKit/VAPID/Blob.

## Seguridad (resumen)

- Autorización explícita en cada ruta: membresía de sala, vínculo padre→hijo, rol admin; recursos ajenos responden 404.
- Validación zod estricta (sin asignación masiva), límites de body (64 KB / 6 MB media), rate limit por usuario/IP.
- Imágenes servidas con URL firmada HMAC (1 h); avatares públicos inmutables. Se valida el tipo real (magic bytes).
- El texto original de mensajes enmascarados sólo lo ven los padres del emisor y admins.
- Lecturas en modo incógnito, cambios de ajustes y acciones admin quedan en `audit_log`.
