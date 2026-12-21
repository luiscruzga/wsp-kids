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
| `npx tsx scripts/build-catalog.ts` | Regenera `src/db/catalog.generated.json` desde Roblox/Steam/App Store (con filtro infantil; usa `curl`). Detrás de un proxy: `NODE_TLS_REJECT_UNAUTHORIZED=0` |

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
  routes/           auth, me/sync, rooms/mensajes, media, llamadas, niños (SOS/compras), juegos, tiempo de pantalla, aprender (study), padres, admin, webhooks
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

## Aprender: juegos de repaso con IA (opcional)

Los adultos suben fotos/PDF/texto del colegio o de un libro y la API genera un pack de estudio con IA
(`src/services/study-ai.ts`, rutas en `src/routes/study.ts`). El proveedor se elige con variables (`src/lib/ai.ts`):
Claude (`ANTHROPIC_API_KEY`, por defecto), Gemini (`AI_PROVIDER=google` + `GEMINI_API_KEY`), OpenAI, DeepSeek, Qwen,
Kimi, GLM, OpenRouter o cualquier endpoint compatible con OpenAI. Detalle en `.env.example`. Sin proveedor
`POST /v1/parent/study-packs` responde 503 `ai_unavailable` y el resto (packs de demo, resultados, desafíos) funciona igual.
El "Taller de juegos" usa el mismo proveedor (modelo rápido, `AI_MODEL_FAST`). El resumen semanal para padres envía
mensajes de los peques al proveedor, así que solo se activa con `AI_SUMMARY_ENABLED=true`.

Lo que sigue describe el comportamiento con Claude (el proveedor por defecto):

- Una generación = **una** llamada en streaming a `claude-opus-5-5` (`effort: high`, `max_tokens` 32.000, salida JSON
  estructurada, respaldo `fallbacks: "default"` si un clasificador rechaza). Corre en segundo plano (`waitUntil` en Vercel;
  el máximo por defecto de Fluid Compute es 300 s, suficiente; el pack queda `failed` si pasan 10 min).
- **Costo aproximado** (USD 4 / 20 por millón de tokens de entrada / salida): ~1.600 tokens por foto y ~2–3 mil por página
  de PDF, más ~15–25 mil tokens de salida (preguntas + razonamiento). Un pack típico con 6–12 fotos cuesta
  **~USD 0,35–0,60**; uno de texto pegado, ~USD 0,25–0,45. Límite: 10 generaciones por adulto cada 24 h.
- Seguridad: el material se trata como dato (nunca instrucciones); no se envían nombres/emails; todo el texto generado
  pasa por la moderación y se descartan preguntas inválidas. Los tests usan un generador falso (`setStudyGenerator`), sin red.
- Packs integrados de la app (`builtin:*`) no viven en la BD; su práctica se guarda con `POST /v1/study/builtin-results`.

## Colegio: Betel+ y "¿Ya estudiaste?" antes de jugar (opcional)

Los padres vinculan la cuenta del portal escolar (colegio + RUN del alumno sin puntos, guion ni DV + clave) y Pandi lee
pruebas, trabajos y pendientes a través de la API de **Betel+** (`src/services/betel.ts`, `src/services/school.ts`,
rutas en `src/routes/school.ts`). Antes de jugar, el niño confirma sus deberes y los padres reciben el aviso.

| Variable | Para qué |
| --- | --- |
| `BETEL_API_URL` | URL base de la API de Betel+ (sin `/v1`). Vacía = "Colegio" no disponible y nunca se bloquea jugar |
| `BETEL_TOKEN_KEY` | AES-256-GCM para los tokens de Betel+ guardados (`openssl rand -base64 32`). **Obligatoria en producción** |

- La clave del portal solo se reenvía a `POST {BETEL_API_URL}/v1/auth/sign-in`; no se guarda ni se registra. Se guarda el
  token de Betel+ cifrado; el RUN no se guarda (hash + 3 últimos dígitos).
- Respeto al portal: Pandi solo lee `/v1/profiles` y `/v1/profiles/:id/agenda`, como máximo cada 30 min por niño y de a
  uno; nunca pide sincronizar ni abre comunicaciones (eso las marca como leídas en el portal).
- Prueba local: en el repo de Betel+, `cd apps/api && npm run dev` (puerto 8787, PGlite y colegio `demo`, cuya clave es
  igual al usuario, p. ej. `22222222`), y aquí `BETEL_API_URL=http://localhost:8787 npm run dev`. Los tests usan un
  Betel+ falso (`__setBetelFetch`), sin red.

## Seguridad (resumen)

- Autorización explícita en cada ruta: membresía de sala, vínculo padre→hijo, rol admin; recursos ajenos responden 404.
- Validación zod estricta (sin asignación masiva), límites de body (64 KB / 6 MB media), rate limit por usuario/IP.
- Imágenes servidas con URL firmada HMAC (1 h); avatares públicos inmutables. Se valida el tipo real (magic bytes).
- El texto original de mensajes enmascarados sólo lo ven los padres del emisor y admins.
- Lecturas en modo incógnito, cambios de ajustes y acciones admin quedan en `audit_log`.
