<p align="center">
  <img src="apps/mobile/assets/brand/logo-wordmark.svg" alt="Pandi" height="72" />
</p>

<h3 align="center">El chat de la pandilla. Sin desconocidos.</h3>

<p align="center">
Mensajes, llamadas y videollamadas para niñas y niños (7–12 años) que juegan juntos en línea,<br/>
con amigos que <b>solo los papás aprueban</b>, moderación automática y un panel parental de verdad.
</p>

---

## ¿Qué es Pandi?

Pandi es una especie de "WhatsApp para peques". No necesita número de teléfono: cada adulto crea la cuenta de sus hijos (usuario + contraseña) y decide con quién pueden hablar.

### Para los peques
- **Chats y salas**: chats 1 a 1 y salas grupales con emoji y color. Los peques pueden crear salas (si sus papás lo permiten).
- **Llamadas y videollamadas** (LiveKit) dentro de cada sala.
- **Recomendar juegos**: catálogo curado, buscador de **Roblox** en vivo o escribirlo a mano. Tarjetas con botón "Jugar".
- **Compartir capturas**: galería, cámara o desde Android con *Compartir → Pandi* (por ejemplo, tras una captura de Roblox). La pantalla "Compartir rápido" muestra primero la sala con **llamada en curso**.
- **Stickers**, avatares divertidos (más de 190 en 12 estilos) y una interfaz grande, colorida y fácil.
- **Botón "Necesito ayuda" (SOS)**: avisa al instante a sus papás con un motivo y su ubicación.
- **Pedir permiso para comprar** (Robux, pases…), con el monto en pesos chilenos.

### Para mamás y papás
- **Solo amigos aprobados**: los amigos se agregan con un *código de amistad* y **ambas familias** deben aprobar. Entre hermanos se aprueba solo.
- **Moderación automática**: malas palabras (español de Chile, español neutro e inglés, incluso escritas `w3ón`, `p.u.t.a`), bullying, datos personales (teléfono, dirección, "¿dónde vives?"), contacto sospechoso ("no le digas a tus papás"), estafas de Roblox ("robux gratis") y contenido adulto.
- **Alertas push** en el teléfono (Expo) y en el navegador (Web Push), con **quién lo dijo**, en qué sala y con qué severidad.
- **Resumen** por peque: actividad por día, mapa de calor horario, con quién habla más, quién dijo malas palabras, juegos más comentados y un resumen opcional con IA.
- **Modo incógnito**: leer cualquier sala de sus hijos y **escuchar llamadas** sin aparecer ni poder hablar (participante oculto de LiveKit).
- **Avisos a la sala** desde la misma sala: "🙊 Sin malas palabras", "🔞 Tema de grandes", "🔒 Datos personales", "🌙 A dormir" o un texto propio.
- **Controles** por peque: voz, video, imágenes, crear salas, enmascarar malas palabras, horario de descanso, límite diario, presupuesto mensual, juegos bloqueados, ubicación.
- **Varios hijos por adulto** y **co-papá/mamá** mediante un código de invitación.
- Registros (actividad y alertas) en **tablas paginadas con filtros, columnas ordenables y redimensionables**.

### Administración
Estadísticas globales, gestión de usuarios y roles (sincronizados con Clerk `publicMetadata.role`), catálogo de juegos y lista de palabras moderadas.

---

## Arquitectura

```
wsp-kids/
├── apps/
│   ├── mobile/   Expo SDK 58 · React Native 0.88 · expo-router → Android (APK) + web responsive (Vercel)
│   └── api/      Hono 5 · Drizzle · Neon Postgres (o PGlite local) → Vercel Functions
├── docs/api-contract.md   contrato único entre app y API
└── .github/workflows/     CI + build del APK con EAS y GitHub Release por tag
```

| Pieza | Tecnología |
| --- | --- |
| UI | React Native + react-native-web, Reanimated 4, Gesture Handler, SVG; diseño propio "sticker pop" ([STYLES.md](STYLES.md)) |
| Navegación | expo-router (rutas tipadas, carga diferida por ruta en web) |
| Datos | TanStack Query; sincronización con polling liviano (`/v1/sync` cada 5 s; mensajes cada 2,5 s solo con la app en primer plano) |
| Auth | **Clerk** (login, registro, recuperación, verificación con código de 6 dígitos) o **mock** local sin cuentas externas |
| BD | Neon (Vercel Marketplace) con migraciones Drizzle y seeds; **PGlite** en local |
| Llamadas | LiveKit (`livekit-client` en web, `@livekit/react-native` en Android) |
| Push | expo-notifications (Android) + Web Push con service worker (`public/sw.js`) |
| Imágenes | Vercel Blob (o la BD en local); URLs firmadas con HMAC |

## Arranque rápido (sin cuentas externas)

Requisitos: Node 22+.

```bash
# 1) API (PGlite + usuarios demo)
cd apps/api
npm install
npm run db:seed
npm run dev                 # http://localhost:4000

# 2) App
cd ../mobile
npm install
cp .env.example .env
npm run web                 # http://localhost:8081  (o: npm run android)
```

> Detrás de un proxy corporativo con TLS interceptado, antepón `NODE_TLS_REJECT_UNAUTHORIZED=0` a los comandos de npm, npx, expo, eas o vercel.

### Cuentas demo
En la pantalla de inicio de sesión hay **botones de acceso rápido**. También puedes escribirlas a mano:

| Rol | Usuario | Contraseña |
| --- | --- | --- |
| Admin | `admin@pandi.dev` | `pandi1234` |
| Papás | `papa.luis@`, `mama.carla@`, `papa.pedro@`, `mama.andrea@pandi.dev` | `pandi1234` |
| Peques | `sofia`, `emi`, `mati`, `valen`, `tomi`, `jose` | `pandi1234` |

Código de verificación universal en modo mock: **`123456`**.

## Variables de entorno

**App** (`apps/mobile/.env`, solo `EXPO_PUBLIC_*`: quedan dentro del bundle, así que **nunca pongas secretos aquí**):

| Variable | Uso |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | URL de la API |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Vacía → modo demo/mock. Con valor → Clerk |
| `EXPO_PUBLIC_GITHUB_REPO` | `owner/repo` cuyos Releases usa la auto-actualización del APK |
| `EXPO_PUBLIC_WEB_URL` | URL pública de la web |

**API**: ver [`apps/api/.env.example`](apps/api/.env.example) (Neon, Clerk, LiveKit, VAPID, Blob, AI Gateway, CORS…).

## Despliegue

### Vercel (dos proyectos independientes)
1. **API**: *Root Directory* `apps/api`. Agrega **Neon** desde el Marketplace (crea `DATABASE_URL`), luego ejecuta:
   ```bash
   cd apps/api && vercel env pull .env.production.local
   DATABASE_URL=... npm run db:migrate && DATABASE_URL=... npm run db:seed
   ```
   Define `MOCK_JWT_SECRET`, `MEDIA_SIGNING_SECRET`, `CORS_ORIGINS=https://<web>.vercel.app` y, cuando los tengas, las claves de Clerk, LiveKit, VAPID y Blob.
2. **Web**: *Root Directory* `apps/mobile` (usa `vercel.json`: `npm run build:web` → `dist`, SPA). Variables `EXPO_PUBLIC_*`.

### Clerk (cuando quieras dejar el modo demo)
1. Crea la app en Clerk y habilita **Email + Username + Password**, y la **verificación por código de email** (también como segundo factor).
2. API: `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_AUTHORIZED_PARTIES`, `CLERK_WEBHOOK_SECRET` (webhook `POST /v1/webhooks/clerk`, eventos `user.*`).
3. App: `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.
4. Los roles viven en `publicMetadata.role` (`admin | parent | child`) y se editan desde **Admin → Usuarios**.

### LiveKit (llamadas)
Crea un proyecto en LiveKit Cloud (tiene plan gratuito) y define `LIVEKIT_URL`, `LIVEKIT_API_KEY` y `LIVEKIT_API_SECRET` en la API. Sin ellas el chat funciona igual y los botones de llamada avisan que no están configuradas.

### Web Push
`npx web-push generate-vapid-keys` → `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (mailto:) en la API.

### APK con EAS + GitHub Releases
`.github/workflows/android-apk.yml` se ejecuta con cada tag `v*`:
```bash
git tag v1.0.1 && git push origin v1.0.1
```
Compila el APK en EAS (perfil `preview`) y publica `pandi-vX.Y.Z.apk` en un **GitHub Release**. La app consulta la API pública de Releases al abrirse y ofrece descargar e instalar la nueva versión (se puede desactivar en *Perfil*). Por eso el repositorio debe ser **público** (o tendrías que exponer un token).

Secrets del repositorio:
- `EXPO_TOKEN`: token de expo.dev.
- `APP_DOTENV`: el contenido del `.env` de la app, solo con `EXPO_PUBLIC_*`.
- `GOOGLE_SERVICES_JSON` (opcional): para push nativo con FCM.

## Formatos y convenciones
- Fechas `DD-MM-YYYY`; horas `HH:mm:ss` en 24 h, o `HH:mm` donde los segundos no aportan.
- Números con separador de miles (`12.345`) y dinero en pesos chilenos (`$12.345`).
- Sin `alert`/`confirm` del navegador: todo usa modales propios (`useDialog`).
- Calendario y selector de hora propios con el estilo de la app.

## Seguridad y privacidad
- Autorización explícita en cada endpoint (membresía de sala, vínculo padre→hijo, rol), validación estricta con zod, límites de tamaño y *rate limit*.
- Los peques **no pueden** agregar amigos: solo sus papás, y ambas familias deben aprobar.
- El texto original de un mensaje enmascarado solo lo ven los papás de quien lo escribió y los admins.
- Las lecturas en modo incógnito y los cambios de controles quedan en `audit_log`.
- `DEMO_MODE`/`MOCK_SHOW_CODES` exponen cuentas y códigos de prueba: **desactívalos** en un despliegue con familias reales (o usa Clerk).

## Documentación
- [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md): guía para agentes y colaboradores.
- [STYLES.md](STYLES.md): sistema de diseño.
- [docs/api-contract.md](docs/api-contract.md): contrato de la API.
- [apps/api/README.md](apps/api/README.md): detalles del backend.

## Créditos
Avatares por [DiceBear](https://www.dicebear.com) (CC0 / CC BY 4.0, según el estilo). Iconos de [Lucide](https://lucide.dev). Tipografías Bricolage Grotesque y Nunito (OFL).
