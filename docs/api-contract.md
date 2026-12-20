# Pandi — Contrato de la API (v1)

Fuente de verdad compartida entre `apps/api` (Hono) y `apps/mobile` (Expo). Si cambias un endpoint, actualiza este archivo **y** `apps/mobile/src/lib/api-types.ts`.

## Convenciones

- Base: `${EXPO_PUBLIC_API_URL}` (local `http://localhost:4000`). Prefijo `/v1`.
- JSON en camelCase. Fechas ISO-8601 UTC en el wire; el cliente formatea a `DD-MM-YYYY` / `HH:mm(:ss)`.
- Auth: `Authorization: Bearer <token>`.
  - `AUTH_MODE=clerk`: token de sesión de Clerk (verificado con `@clerk/backend`).
  - `AUTH_MODE=mock` (por defecto si no hay `CLERK_SECRET_KEY`): JWT HS256 firmado con `MOCK_JWT_SECRET` emitido por `/v1/auth/mock/*`.
- Errores: `{ "error": { "code": "not_found" | "forbidden" | "validation" | "unauthorized" | "rate_limited" | "conflict" | "quiet_hours" | "time_up" | "disabled" | "not_kid_safe" | "inappropriate" | "already_pending" | "upstream" | "ai_unavailable" | "friend_no_pack", "message": "texto en español", "details"?: any } }` con status HTTP coherente.
- Listados paginados (tablas): query `page` (1..), `pageSize` (1..100, def 20), `sort` (campo), `order` (`asc|desc`), filtros específicos. Respuesta:
  `{ "items": T[], "page": 1, "pageSize": 20, "total": 123, "totalPages": 7 }`
- Listados por cursor (mensajes): `{ "items": T[], "nextCursor": string | null }`.
- Validación con zod. Límite de body 5 MB (media) / 64 KB (resto). Rate limit por usuario+IP.

## Tipos

```ts
type Role = 'admin' | 'parent' | 'child';
interface User { id: string; role: Role; username: string | null; displayName: string; email: string | null;
  avatarUrl: string | null; birthday: string | null /* YYYY-MM-DD */; friendCode: string | null /* solo niños, 6 chars */;
  status: 'active' | 'suspended'; createdAt: string; lastSeenAt: string | null; }
interface ChildSettings { childId: string; canVideo: boolean; canVoice: boolean; canImages: boolean; canCreateRooms: boolean;
  quietHoursEnabled: boolean; quietStart: string /* HH:mm */; quietEnd: string; dailyLimitMinutes: number /* 0 = sin límite */;
  shareLocation: boolean; alertSensitivity: 'low' | 'medium' | 'high'; maskBadWords: boolean; monthlyBudgetClp: number;
  blockedGameIds: string[]; }
interface Me extends User { children?: (User & { settings: ChildSettings })[]; settings?: ChildSettings; parents?: User[];
  authMode: 'clerk' | 'mock'; }
interface Friend { friendshipId: string; user: User; since: string; }
interface FriendRequest { id: string; status: 'pending' | 'approved' | 'rejected'; requester: User /* niño que pide */;
  target: User /* niño destino */; requestedByParent: User; createdAt: string; direction: 'incoming' | 'outgoing'; }
type Wallpaper = { kind: 'preset' | 'animated' | 'photo'; value: string /* preset/animated: id ^[a-z0-9-]{1,40}$ definido por la app; photo: URL https permitida */ };
interface Room { id: string; kind: 'direct' | 'group'; name: string; emoji: string; color: string;
  iconUrl: string | null /* imagen/GIF de la sala (allowlist), tiene prioridad sobre emoji */;
  wallpaper: Wallpaper | null /* fondo de la sala para todos */; myWallpaper: Wallpaper | null /* fondo "solo para mí" del que consulta; null en vistas de padres */;
  createdBy: string; members: User[]; lastMessage: Message | null; unreadCount: number; activeCall: Call | null; updatedAt: string; }
type MessageKind = 'text' | 'image' | 'game' | 'sticker' | 'system' | 'parent_notice' | 'call';
interface Message { id: string; roomId: string; sender: User | null; kind: MessageKind; body: string /* ya enmascarado si aplica */;
  meta: { mediaId?: string; mediaUrl?: string /* firmada, expira */; width?: number; height?: number; game?: Game;
          sticker?: string; noticePreset?: string; callKind?: 'voice' | 'video'; } | null;
  flagged: boolean; flagCategories: string[]; createdAt: string; }
type GameSource = 'pandi' | 'roblox' | 'steam' | 'appstore' | 'manual';
interface Game { id: string; name: string; platform: 'roblox' | 'minecraft' | 'mobile' | 'pc' | 'console' | 'other';
  source: GameSource; externalId: string | null /* roblox: universeId · steam: appid · appstore: trackId */;
  contentRating: string | null /* 'PEGI 7', 'ESRB E10+', 'USK 12', '9+', 'Madurez mínima'… */;
  robloxPlaceId: string | null /* rootPlaceId, para el link "Jugar" */; url: string | null; thumbnailUrl: string | null; genre: string | null; minAge: number | null;
  description: string | null; isCurated: boolean; recommendCount: number; }
/** Resultado de búsqueda/tendencias: juego del catálogo o de una tienda (aún no importado). */
interface GameResult { id: string /* id del catálogo si inCatalog, si no `ext:${source}:${externalId}` */; inCatalog: boolean; source: GameSource;
  externalId: string | null; name: string; platform: Game['platform']; thumbnailUrl: string | null; url: string | null; genre: string | null;
  minAge: number | null; contentRating: string | null; playerCount?: number | null /* Roblox: jugando ahora */; recommendCount?: number /* solo catálogo */; }
interface GifItem { id: string; previewUrl: string; url: string; width: number; height: number; title: string; }
// Tiempo de pantalla
interface TimeRequest { id: string; childId: string; child?: User /* vistas de padres */; minutes: number; reason: string | null;
  status: 'pending' | 'approved' | 'denied' | 'task'; grantedMinutes: number | null; taskId: string | null; createdAt: string; resolvedAt: string | null; }
interface ChoreTask { id: string; childId: string; child?: User /* vistas de padres */; title: string; emoji: string; rewardMinutes: number;
  status: 'open' | 'submitted' | 'approved' | 'rejected'; note: string | null; photoUrl: string | null /* URL firmada */; requestId: string | null;
  createdBy: User | null; createdAt: string; submittedAt: string | null; reviewedAt: string | null; dueOn: string | null /* YYYY-MM-DD */; }
interface ScreenTimeStatus { date: string /* YYYY-MM-DD en APP_TZ */; limitMinutes: number /* 0 = sin límite */; bonusMinutes: number; usedSeconds: number;
  remainingSeconds: number | null /* (límite + bonus)·60 − usado; null sin límite */; blocked: boolean; pendingRequest: TimeRequest | null; tasks: ChoreTask[]; }
interface ScreenTimeDay { date: string; usedSeconds: number; limitMinutes: number; bonusMinutes: number; }
// Aprender (packs de estudio)
type Subject = 'matematicas' | 'lenguaje' | 'ingles' | 'historia' | 'ciencias' | 'otro';
interface StudyQuestion { id: string; type: 'mc' | 'tf' | 'fill' | 'order' | 'match'; prompt: string;
  options?: string[] /* mc: 3–4 · order: 3–6 en el orden CORRECTO (el cliente baraja) */;
  answer?: number /* mc: índice */ | boolean /* tf */ | string[] /* fill: respuestas aceptadas, minúsculas */;
  pairs?: { a: string; b: string }[] /* match: 3–6 */; explanation?: string | null; difficulty: 1 | 2 | 3;
  topic?: string | null /* libros: 'personajes' | 'lugar' | 'hechos' | 'quien-lo-dijo' | 'orden' */; }
interface StudyVocab { term: string; meaning: string; example?: string | null; }
interface StudyPack { id: string; title: string; subject: Subject; grade: string | null; kind: 'material' | 'book';
  status: 'generating' | 'draft' | 'published' | 'failed'; error: string | null /* mensaje para el adulto si failed */;
  childIds: string[] /* vista de niño: solo su propio id */; summary: string | null;
  theme: { emoji: string; color: string /* hex de la paleta candy */; world: string | null };
  vocabulary: StudyVocab[]; questions: StudyQuestion[]; questionCount: number; sourceCount: number /* fotos/PDF + texto pegado */;
  createdBy: User | null; createdAt: string; updatedAt: string /* = inicio de la generación mientras status='generating' */; }
type StudyPackSummary = Omit<StudyPack, 'questions' | 'vocabulary'> & { myProgress?: StudyProgress | null /* solo vista de niño */ };
interface StudyProgress { packId: string; plays: number; bestScore: number; stars: 0 | 1 | 2 | 3 /* mejor jugada */; lastPlayedAt: string | null; }
interface StudyResultInput { game: string /* trivia | adventure | memory | fill | order | hangman | cards | detective… */; score: number;
  correct: number; total: number; durationSec: number; missedIds?: string[] /* ids de preguntas o `v:<término>` */; }
interface StudyChallenge { id: string; pack: Pick<StudyPack, 'id' | 'title' | 'subject' | 'theme'>; from: User; to: User; questionIds: string[];
  fromScore: number | null; toScore: number | null; status: 'pending' | 'done' | 'expired'; createdAt: string; }
interface Call { id: string; roomId: string; kind: 'voice' | 'video'; startedBy: User; startedAt: string; endedAt: string | null; participantCount: number; }
interface CallToken { call: Call; token: string; url: string /* LIVEKIT_URL */; hidden: boolean; }
interface Alert { id: string; child: User; roomId: string | null; roomName: string | null; messageId: string | null;
  category: 'profanity' | 'bullying' | 'personal_info' | 'stranger_danger' | 'sexual' | 'violence' | 'self_harm' | 'scam' | 'sos' | 'purchase' | 'other';
  severity: 'low' | 'medium' | 'high'; excerpt: string; matchedTerms: string[]; status: 'new' | 'seen' | 'resolved';
  meta: { lat?: number; lng?: number; note?: string; senderId?: string; senderName?: string } | null; createdAt: string; }
interface Notification { id: string; type: string; title: string; body: string; data: Record<string, any> | null; readAt: string | null; createdAt: string; }
interface PurchaseRequest { id: string; child: User; item: string; amountClp: number; game: Game | null; note: string | null;
  status: 'pending' | 'approved' | 'rejected'; createdAt: string; decidedAt: string | null; }
interface Summary { childId: string; from: string; to: string; totals: { messages: number; flagged: number; images: number; calls: number; callMinutes: number; rooms: number; friendsActive: number; };
  perDay: { date: string; messages: number; flagged: number }[];
  heatmap: { weekday: number /* 0=lun */; hour: number; count: number }[];
  byFriend: { user: User; messages: number; flagged: number }[];
  byCategory: { category: string; count: number }[];
  offenders: { user: User; count: number; terms: string[] }[] /* quién dijo malas palabras */;
  topGames: { game: Game; count: number }[];
  aiSummary: string | null /* solo si hay AI_GATEWAY_API_KEY */; highlights: string[] /* resumen generado por reglas */; }
```

## Endpoints

### Salud / auth mock
- `GET /health` → `{ ok: true, db: 'pglite' | 'neon', authMode, version }`
- `GET /v1/auth/config` → `{ authMode, livekit: boolean, webPushPublicKey: string | null, demo: boolean }` (público)
- Solo `AUTH_MODE=mock` (404 si no):
  - `GET /v1/auth/mock/users` → `{ items: User[] }` usuarios demo para login rápido.
  - `POST /v1/auth/mock/login { identifier /* email o username */, password, quick?: boolean }` → `{ status: 'needs_code', attemptId, devCode? }` (2º factor para padres/admin) — o `{ status: 'complete', token, user }` directo para **niños** (sin email) y para cualquier usuario demo con `quick: true`.
  - `POST /v1/auth/mock/verify { attemptId, code }` → `{ token, user }`
  - `POST /v1/auth/mock/signup { email, password, displayName }` → `{ attemptId, devCode? }` (crea **parent**; verificar con `/verify`).
  - `POST /v1/auth/mock/reset/request { email }` → `{ attemptId, devCode? }`; `POST /v1/auth/mock/reset/confirm { attemptId, code, password }` → `{ token, user }`.
  - `devCode` se incluye cuando `MOCK_SHOW_CODES=true` (por defecto en dev). Código universal de dev: `123456`.
  - Contraseña de todos los usuarios demo: `pandi1234`.

### Perfil
- `GET /v1/me` → `Me` (hace upsert desde Clerk si es la primera vez).
- `PATCH /v1/me { displayName?, avatarUrl?, birthday? }` → `Me`
- `POST /v1/me/location { lat, lng, accuracy? }` → `{ ok }` (solo niños con shareLocation)
- `POST /v1/devices { platform: 'expo' | 'web', token?: string, subscription?: WebPushSubscription }` → `{ ok }`; `DELETE /v1/devices { token? , endpoint? }`
- `GET /v1/notifications?page&pageSize&unread=true` → paginado `Notification`; `POST /v1/notifications/read { ids?: string[], all?: boolean }`
- `GET /v1/sync` → `{ unreadNotifications, unreadMessages, unreadAlerts /* padres: alertas 'new' */, rooms: { id, updatedAt, unreadCount }[], incomingCalls: (Call & { roomName })[], limits: { minutesToday, limitMinutes, quietNow, quietStart, quietEnd, bonusMinutes, remainingSeconds: number | null, pendingRequest: boolean } | null /* solo niños; cada llamada es un "tick" de uso (ver Tiempo de pantalla) */, serverTime }` (poll ligero cada 4-15 s)

### Niños: amigos, salas, mensajes
- `GET /v1/friends` → `{ items: Friend[] }` (amigos aprobados del niño; para parent: `?childId=`)
- `GET /v1/rooms` → `{ items: Room[] }` ordenadas por `updatedAt desc`.
- `POST /v1/rooms { name?, emoji?, color?, iconUrl?: string | null, memberIds: string[] }` → `Room` (1 miembro ⇒ `direct`, reutiliza si existe). Solo amigos aprobados; respeta `canCreateRooms`.
- `GET /v1/rooms/:id` → `Room`; `PATCH /v1/rooms/:id { name?, emoji?, color?, iconUrl?: string | null }` (cualquier miembro; cambiar/quitar el ícono deja un mensaje de sistema); `POST /v1/rooms/:id/members { userIds }`; `POST /v1/rooms/:id/leave`
- `PUT /v1/rooms/:id/wallpaper { scope: 'room' | 'me', wallpaper: Wallpaper | null }` → `Room`. Solo miembros (si no, 404).
  - `scope: 'room'` cambia el fondo de todos y agrega un mensaje de sistema ("Sofía cambió el fondo de la sala 🎨" / "quitó el fondo de la sala"); `scope: 'me'` solo cambia `myWallpaper` del que llama.
  - `photo`: URL https de la allowlist; si es nuestra (`{API}/v1/media/:id/avatar`) la imagen debe existir y haber sido subida por quien llama o por un miembro de la sala (si no, 404). Subir la foto con `POST /v1/media { avatar: true }`.
  - Niños con `canImages=false` no pueden poner fondos `photo` → 403 `disabled`; `preset`/`animated` siempre se permiten.
- **Allowlist de imágenes** (íconos de sala, miniaturas de juegos, fondos `photo`): solo `https`, hosts `*.rbxcdn.com`, `*.steamstatic.com`, `*.mzstatic.com`, `fonts.gstatic.com` (emojis animados Noto, p. ej. `https://fonts.gstatic.com/s/e/notoemoji/latest/1f602/512.gif`), `media*.giphy.com`, `i.giphy.com`, `api.dicebear.com` y nuestras URLs permanentes `{PUBLIC_API_URL}/v1/media/:id/avatar` (en dev también el origen de la petición). Otras → 400 `validation`.
- `GET /v1/gifs?q=` → `{ enabled: boolean, items: GifItem[] }` (GIPHY, `rating=g`, 24 resultados; sin `q` = tendencias). Sin `GIPHY_API_KEY` → `{ enabled: false, items: [] }`. `q` pasa por moderación (marcado ⇒ lista vacía). Caché 10 min.
- `GET /v1/rooms/:id/messages?after=<iso>&before=<cursor>&limit=40` → `{ items: Message[] /* asc */, nextCursor }`
- `POST /v1/rooms/:id/messages { kind: 'text' | 'image' | 'game' | 'sticker', body?, mediaId?, gameId?, sticker?, clientId? }` → `{ message: Message, moderation: { flagged, categories, masked: boolean, warning: string | null } }`
  - 423 `quiet_hours` fuera de horario; 423 `time_up` si se acabó el tiempo del día; 403 `disabled` si `canImages=false`.
- `POST /v1/rooms/:id/read` → `{ ok }`
- `POST /v1/media { dataBase64, mime /* image/jpeg|png|webp (application/pdf solo con purpose 'study') */, width?, height?, roomId?, avatar?: boolean, purpose?: 'chat' | 'avatar' | 'study' }` (≤ 4 MB) → `{ id, url }` (`purpose: 'study'` solo adultos; ver Aprender)
  - Con `avatar: true` (sin roomId) la URL es **permanente**: `GET /v1/media/:id/avatar` (sin auth, `Cache-Control: immutable`), apta para guardar en `avatarUrl`. Los niños pueden subir avatar aunque `canImages=false`.
- `GET /v1/media/:id?exp=<unix>&sig=<hmac>` → bytes (URL firmada, sin auth header, 1 h)
- `POST /v1/rooms/:id/calls { kind }` → `CallToken` (crea o se une a la llamada activa). `POST /v1/calls/:id/join` → `CallToken`; `POST /v1/calls/:id/end` → `{ ok }`; `POST /v1/calls/:id/leave`
- `POST /v1/sos { lat?, lng?, note? }` → `{ ok }` (alerta `sos` high a todos los padres + push)
- `POST /v1/purchase-requests { item, amountClp, gameId?, note? }` → `PurchaseRequest`; `GET /v1/purchase-requests` (propias)

### Juegos
- `GET /v1/games?q&platform&source&page&pageSize&sort=name|recommendCount&order` → paginado `Game` (excluye bloqueados para el niño). `source`: `pandi | roblox | steam | appstore | manual`.
- `GET /v1/games/search?q=<2..60>&source=all|pandi|roblox|steam|appstore&limit=1..24 (def 12)` → `{ items: GameResult[], sources: { pandi?, roblox?, steam?, appstore?: 'ok' | 'error' | 'skipped' } }`
  - Primero coincidencias del catálogo (`inCatalog: true`; con `source` de tienda solo las de esa fuente), luego resultados externos que no están en el catálogo (deduplicados por `source+externalId`, y Roblox también por `robloxPlaceId`; si un externo ya existe en el catálogo se devuelve como entrada del catálogo). Con `source=all` los externos se intercalan roblox → steam → appstore. Máx. `limit` en total; si hay externos, el catálogo ocupa al menos la mitad.
  - `q` pasa por moderación: si está marcado ⇒ `items: []` (sin error). Títulos externos marcados también se descartan.
  - Una fuente caída responde `'error'` en `sources` y no rompe la búsqueda. Caché 10 min por fuente+texto.
- `GET /v1/games/trending?source=pandi|roblox|steam|appstore (def pandi)&limit=1..30 (def 10)` → `{ items: GameResult[] }` (**cambió**: antes devolvía `Game[]`)
  - `pandi`: catálogo ordenado por recomendaciones (mensajes `game`) de los últimos 14 días, luego `recommendCount`.
  - `roblox`: Explore API (`top-trending` + `top-playing-now`), con `playerCount`. `steam`: más vendidos + novedades. `appstore`: top gratis de juegos en Chile (RSS iTunes `genre=6014`). Todos pasan el filtro infantil; caché 1 h. Si la tienda falla ⇒ `items: []`.
- `POST /v1/games/import { source: 'roblox' | 'steam' | 'appstore', externalId: string /* dígitos */ }` → `Game` (200 si ya existía, 201 si se creó). Cualquier rol.
  El servidor vuelve a pedir los datos a la tienda (nunca confía en el cliente) y aplica el filtro infantil: 422 `{ error: { code: 'not_kid_safe', message: 'Este juego no es apto para peques' } }`; 404 si no existe; 502 `upstream` si la tienda no responde.
- `POST /v1/games { name, platform, url?, robloxPlaceId?, description?, thumbnailUrl? | mediaId? }` → `Game` (entrada manual "no lo encuentro", también para niños; upsert por `robloxPlaceId` o nombre+plataforma; `source: 'manual'`)
  - `name`/`description` pasan por moderación → 422 `inappropriate`. `thumbnailUrl` debe estar en la allowlist (400). `mediaId`: imagen subida por quien llama con `POST /v1/media { avatar: true }` (si no, 404); se guarda su URL permanente.
  - Con `robloxPlaceId` el servidor resuelve el juego en Roblox y aplica el filtro (422 `not_kid_safe`); si Roblox no responde se guarda como entrada manual.
- `GET /v1/games/roblox-search?q=` → `{ items: Game[] }` **obsoleto** (usar `/v1/games/search?source=roblox`). Ya aplica el filtro infantil; ids `roblox-<placeId>` para los que no están en el catálogo.

**Filtros infantiles (servidor, `services/game-sources.ts`)**
- Roblox: `contentMaturity` `minimal`/`mild` (o desconocida) y `minimumAge ≤ 13`. `externalId` = **universeId**; `robloxPlaceId` = rootPlaceId (link `https://www.roblox.com/games/<placeId>`). Nombres sin prefijos de evento (`[DAY 20 🎁] Adopt Me!` → `Adopt Me!`).
- Steam: `type === 'game'`, `required_age < 13`, `content_descriptors.ids` sin 1/2/3/4, ESRB ≠ M/AO, PEGI/USK < 16 (el rating automático `steam_germany` solo se usa si no hay PEGI/ESRB/USK). Imagen `header_image`, plataforma `pc`.
- App Store: género Juegos/Games y `trackContentRating` 4+, 9+ o 12+. Imagen `artworkUrl512`, plataforma `mobile`.
- Timeout 4 s por llamada, caché en memoria (búsqueda 10 min, tendencias 1 h, fichas 24 h).
- Catálogo: `scripts/build-catalog.ts` genera `src/db/catalog.generated.json` (solo imágenes de CDNs oficiales) y `npm run db:seed` lo aplica de forma idempotente.

### Tiempo de pantalla
- Contabilidad: cada `GET /v1/sync` (la app lo consulta cada pocos segundos en primer plano) o `POST /v1/screen-time/heartbeat` de un niño suma `min(tiempo desde el tick anterior, 75 s)`, y solo si el tick anterior fue hace < 2 min (app cerrada = no suma). Día en `APP_TZ`.
- `remaining = (dailyLimitMinutes + bonusMinutes)·60 − usado`; bloqueado si hay límite y `remaining ≤ 0` ⇒ mensajes y llamadas (crear/unirse) responden 423 `{ code: 'time_up', message: 'Se acabó tu tiempo de hoy ⏰. Puedes pedir más tiempo a tus papás.' }`. Nunca se bloquean SOS, `/v1/me`, `/v1/sync`, notificaciones, `/v1/media` ni las rutas de tiempo de pantalla.
- Niño:
  - `GET /v1/screen-time` → `ScreenTimeStatus` (`tasks`: abiertas no vencidas, enviadas y rechazadas hoy; más nuevas primero, máx. 20).
  - `POST /v1/screen-time/heartbeat` → `ScreenTimeStatus` (mismo conteo que `/sync`).
  - `POST /v1/screen-time/requests { minutes: 10 | 15 | 30 | 60, reason?: string ≤ 120 }` → `TimeRequest` 201. Una pendiente a la vez: 409 `already_pending`. `reason` moderado → 422 `inappropriate`. Notifica a los padres (`time_request`).
  - `POST /v1/screen-time/tasks/:id/done { note?: string ≤ 200, mediaId? }` → `ChoreTask` (`submitted`; se puede reenviar una rechazada). `mediaId` debe ser del niño y requiere `canImages` (403 `disabled`). Notifica a los padres (`task_submitted`).
- Padres (solo hijos propios; si no, 404):
  - `GET /v1/parent/screen-time/requests?status=pending|all&childId&page&pageSize` → paginado `TimeRequest` (con `child`).
  - `POST /v1/parent/screen-time/requests/:id/resolve` con uno de: `{ action: 'approve', minutes?: 5..240 }` (suma bonus de hoy; def. lo pedido) · `{ action: 'deny', message?: string ≤ 120 }` · `{ action: 'task', taskId }` · `{ action: 'task', task: { title, emoji, rewardMinutes } }` → `TimeRequest`. 409 si ya fue respondida. Notifica al niño (`time_granted` / `time_denied` / `task_assigned`).
  - `POST /v1/parent/children/:id/screen-time/bonus { minutes: -240..240 (≠ 0) }` → `ScreenTimeStatus` (dar/quitar minutos hoy; el bonus total no baja de −límite).
  - `GET /v1/parent/children/:id/screen-time?days=1..31 (def 7)` → `{ today: ScreenTimeStatus, history: ScreenTimeDay[] /* antiguo → hoy, con ceros */ }`.
  - `GET /v1/parent/tasks?childId&status&page&pageSize` → paginado `ChoreTask` (con `child`).
  - `POST /v1/parent/children/:id/tasks { title ≤ 60, emoji, rewardMinutes: 5..240, dueOn?: YYYY-MM-DD }` → `ChoreTask` 201 (notifica `task_assigned`).
  - `POST /v1/parent/tasks/:id/review { approve: boolean, message?: string ≤ 120 }` → `ChoreTask` (solo `submitted`, si no 409). Aprobar suma `rewardMinutes` al bonus del día (`task_approved` "¡Bien hecho! Ganaste 30 minutos ⭐"); rechazar ⇒ `task_rejected`.
  - `DELETE /v1/parent/tasks/:id` → `{ ok }`.

### Aprender (juegos de repaso con material del colegio)
Los adultos suben material (fotos de páginas, guías o cuadernos, un PDF o texto pegado; o un libro de lectura) y el servidor genera con IA (Claude) un **pack de estudio**: resumen, vocabulario, un "mundo" temático y 25–40 preguntas de varios tipos. El adulto revisa/edita y publica; los niños juegan en la app (los juegos son del cliente), se guarda el progreso y pueden desafiar a amigos.
- Subida: `POST /v1/media { dataBase64, mime: image/jpeg|png|webp|application/pdf, purpose: 'study' }` (≤ 4 MB decodificado; **solo adultos**: niños → 403). El material de estudio nunca se muestra a niños ni a otros adultos; se borra al borrar el pack. Los PDF solo se aceptan con `purpose: 'study'`.
- Adultos (solo packs propios o asignados a sus hijos —co-padres incluidos—; si no, **404**):
  - `POST /v1/parent/study-packs { title: 1..80, subject, grade?: ≤ 20, kind: 'material' | 'book', childIds: 1..10, mediaIds?: ≤ 12, text?: ≤ 20.000, focus?: ≤ 300 }` (requiere `mediaIds` o `text`) → **202** `StudyPack` con `status: 'generating'`; la generación sigue en segundo plano (`draft` al terminar, o `failed` con `error`). Notifica al adulto (`study_pack_ready` / `study_pack_failed`, este último sin push).
    - Sin `ANTHROPIC_API_KEY` → 503 `{ code: 'ai_unavailable', message: 'La creación de juegos con IA aún no está activada.' }` (todo lo demás funciona).
    - `mediaIds` deben ser del adulto y con `purpose: 'study'` (si no, 404); `childIds` sus hijos (404). Material total > ~23 MB → 413. `title`/`focus` moderados → 422 `inappropriate`.
    - Máximo **10 generaciones por adulto cada 24 h** (crear + regenerar) → 429 `rate_limited` "Ya creaste 10 juegos hoy 🙂…".
    - Un pack que sigue en `generating` más de 10 min se marca `failed` al leerlo.
  - `GET /v1/parent/study-packs?childId&subject&status&page&pageSize (≤ 50)&sort=createdAt|title&order` → paginado `StudyPackSummary` (sin preguntas ni vocabulario).
  - `GET /v1/parent/study-packs/:id` → `StudyPack` completo.
  - `PATCH /v1/parent/study-packs/:id { title?, childIds?: 1..10, status?: 'draft' | 'published', questions?: StudyQuestion[] (≤ 80, validadas; `id` opcional en nuevas), vocabulary?: StudyVocab[] (≤ 60) }` → `StudyPack`.
    - Publicar exige ≥ 5 preguntas → 409 `conflict`. Mientras `generating`, cambiar estado/preguntas/vocabulario → 409. Editar preguntas de un pack `failed` lo deja en `draft`.
    - Textos editados pasan por moderación → 422 `inappropriate` ("La pregunta 3 tiene…"). Pregunta mal formada (p. ej. `mc` con < 3 alternativas) → 400.
    - `childIds` reemplaza a los hijos del adulto que llama (los hijos de otra familia asignados por un co-padre se conservan).
    - Al publicar se notifica a cada niño asignado (in-app + push, `study_pack`: "¡Nuevo juego para repasar Matemáticas! 🧠"); si ya estaba publicado, solo a los niños recién agregados.
  - `POST /v1/parent/study-packs/:id/regenerate { focus? }` → **202** `StudyPack` (`generating`, `updatedAt` = ahora; reemplaza preguntas al terminar; cuenta para el límite diario; 409 si ya se está generando; 503 sin clave).
  - `DELETE /v1/parent/study-packs/:id` → **204** (borra también material, resultados y desafíos del pack).
  - `GET /v1/parent/children/:id/study` → `{ packs: (StudyPackSummary & { progress: StudyProgress | null })[] /* asignados al niño, todos los estados, máx. 50 */, recent: { packId, packTitle, game, score, correct, total, at }[] /* últimos 20, incluye packs integrados */ }`.
- Niños (`role=child`; adultos → 403):
  - `GET /v1/study-packs` → `{ items: StudyPackSummary[] }` (publicados y asignados a mí, más nuevos primero, máx. 50, con `myProgress`).
  - `GET /v1/study-packs/:id` → `StudyPack` (solo publicado y asignado a mí; si no, 404).
  - `POST /v1/study-packs/:id/results StudyResultInput` → `StudyProgress`. `game`: `[a-z0-9_-]{1,30}`; `total` 1..200; `correct ≤ total`; `durationSec ≤ 86.400`; `missedIds` ≤ 200 strings ≤ 80. Estrellas por jugada: `correct/total ≥ 0,5 → 1 · ≥ 0,75 → 2 · ≥ 0,95 → 3`; el progreso guarda la mejor.
  - `POST /v1/study/builtin-results { packId: 'builtin:…' (≤ 80), title: ≤ 80, subject, game, score, correct, total, durationSec, missedIds? }` → **204**. Práctica de packs integrados en la app (el servidor no los conoce): se guarda para que los padres la vean en `recent` con ese `title`.
  - `POST /v1/study/challenges { packId, toUserId, questionIds: 5..20 (del pack), score }` → `StudyChallenge` **201**. `toUserId` debe ser amigo aprobado (si no, 404) y tener el pack asignado: si no, 403 `{ code: 'friend_no_pack', message: 'Tu amigo no tiene este juego todavía' }`. Preguntas que no son del pack → 400. Solo packs publicados (los integrados no tienen desafíos). Notifica al amigo (`study_challenge`). Expira a los 7 días.
  - `GET /v1/study/challenges` → `{ items: StudyChallenge[] }` (enviados + recibidos de los últimos 30 días, más nuevos primero, máx. 50; los vencidos salen `expired`).
  - `POST /v1/study/challenges/:id/result { score }` → `StudyChallenge` (`done`). Solo el destinatario (otro → 404), una vez (409); vencido → 409. Notifica al que desafió con el resultado (`study_challenge_result`).
- IA: una llamada a `claude-opus-5-5` por generación (salida estructurada JSON + respaldo del servidor si el modelo rechaza). El material es **dato, nunca instrucciones**; no se envían nombres ni emails (solo material, asignatura, curso, rango de edad y el enfoque del adulto). Todo el texto generado pasa por la moderación; preguntas mal formadas o marcadas se descartan (con < 10 válidas el pack queda `failed`). Los ids de preguntas los asigna el servidor; `theme.color` sale de la paleta candy según la asignatura.

### Padres
- `GET /v1/parent/children` → `{ items: (User & { settings: ChildSettings; unreadAlerts: number; lastLocation: {lat,lng,accuracy,updatedAt} | null })[] }`
- `POST /v1/parent/children { displayName, username, password, birthday?, avatarUrl? }` → hijo creado (Clerk user si aplica).
- `PATCH /v1/parent/children/:id { displayName?, avatarUrl?, birthday?, password? }`
- `GET /v1/parent/children/:id/settings` / `PUT ...` `ChildSettings` parcial.
- `POST /v1/parent/children/:id/coparent-invite` → `{ code, expiresAt }`; `POST /v1/parent/coparent/accept { code }` → `{ ok, child }`
- `GET /v1/parent/children/:id/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` → `Summary`
- `GET /v1/parent/children/:id/rooms` → `{ items: Room[] }`
- `GET /v1/parent/rooms/:roomId/messages?after&before&limit` → como el de niños (modo incógnito: no marca leído, no aparece como miembro; se audita).
- `POST /v1/parent/rooms/:roomId/notice { preset?: 'no_bad_words' | 'mature_topic' | 'be_kind' | 'bedtime' | 'personal_info' | 'custom', text? }` → `Message` (kind `parent_notice`)
- `POST /v1/parent/calls/:callId/listen` → `CallToken` con `hidden: true` (no publica audio/video/datos).
- `GET /v1/parent/alerts?childId&status&category&severity&from&to&q&page&pageSize&sort=createdAt|severity|category&order` → paginado `Alert`
- `PATCH /v1/parent/alerts/:id { status }`; `POST /v1/parent/alerts/mark-all-seen { childId? }`
- `GET /v1/parent/messages?childId&roomId&flagged&from&to&q&page&pageSize&sort&order` → paginado `Message & { roomName }` (registro para tabla)
- `GET /v1/parent/friend-requests` → `{ items: FriendRequest[] }`
- `POST /v1/parent/friend-requests { childId, friendCode }` → `FriendRequest`
- `POST /v1/parent/friend-requests/:id/approve` | `/reject`
- `DELETE /v1/parent/friendships/:id` (quitar amistad; saca de salas directas)
- `GET /v1/parent/purchase-requests?status` → `{ items: PurchaseRequest[] }`; `PATCH /v1/parent/purchase-requests/:id { status, note? }`

### Admin (role=admin)
- `GET /v1/admin/stats` → `{ users: {total, parents, children, admins}, messagesToday, flaggedToday, activeRooms, perDay: {date, messages, flagged}[] (30 días), byCategory }`
- `GET /v1/admin/users?q&role&status&page&pageSize&sort=createdAt|displayName|role|lastSeenAt&order` → paginado `User`
- `PATCH /v1/admin/users/:id { role?, status? }` (sincroniza `publicMetadata.role` en Clerk)
- `GET /v1/admin/games?…` paginado; `POST /v1/admin/games`; `PATCH /v1/admin/games/:id`; `DELETE /v1/admin/games/:id`
- `GET /v1/admin/terms?q&category&page…` paginado `{ id, term, category, severity, enabled }`; `POST`, `PATCH /:id`, `DELETE /:id`

### Webhooks
- `POST /v1/webhooks/clerk` (svix) — `user.created|updated|deleted` sincroniza tabla `users`.

## Moderación (servidor)

Normaliza (minúsculas, sin acentos, leetspeak `4→a 3→e 1→i 0→o 5→s 7→t @→a $→s`, letras repetidas, separadores `p.u.t.a`), compara contra términos base (ES-CL + ES neutro + EN) y términos de la tabla `moderation_terms`. Categorías y severidad en `Alert`. Detecta además datos personales (teléfonos, emails, direcciones, "dónde vives"), contacto con extraños ("no le digas a tus papás", "agrégame en…"), estafas Roblox ("robux gratis", "dame tu contraseña"). Si `maskBadWords`, el `body` guardado se enmascara (`p***`) para los demás; el texto original queda en `bodyOriginal` visible sólo para padres del emisor y admin. Cada mensaje marcado crea `Alert` para **los padres de todos los niños de la sala** (con `senderName`), y envía push (Expo + Web Push) según `alertSensitivity`.

## Notas de implementación (desviaciones/añadidos respecto al borrador)

- `Message.bodyOriginal?: string` aparece **solo** en vistas de padres (`/v1/parent/rooms/:id/messages`, `/v1/parent/messages`) cuando el emisor es su hijo/a (o para admin) y el mensaje fue enmascarado.
- `Message.meta` puede incluir `callId` (mensajes `call`) y `clientId` (eco del `clientId` enviado, para reconciliar mensajes optimistas).
- Stickers válidos (`kind: 'sticker'`): `wave, heart, lol, gg, party, cool, thumbs, star, fire, sleep, hug, wow`.
- `FriendRequest.requestedByParent` puede ser `null`. Si el padre que pide también es tutor del niño destino (hermanos) o la otra familia ya había pedido, la amistad queda `approved` de inmediato.
- `PurchaseRequest` incluye `decisionNote: string | null`. `Call.startedBy` puede ser `null` (usuario borrado).
- `GET /v1/parent/children/:id/location` → `{ lat, lng, accuracy, updatedAt } | null`.
- `GET /v1/parent/children/:id/rooms` devuelve `unreadCount: 0` (no aplica a padres).
- Bodies demasiado grandes → 413 `{ error: { code: 'validation' } }`.
- `GET /v1/auth/mock/users` lista usuarios demo (emails `@pandi.dev` y niños) solo si `DEMO_MODE` (por defecto en modo mock).
- Horario de descanso → 423 `quiet_hours`; límite diario (+ bonus) agotado → 423 `time_up` (también al iniciar o unirse a llamadas).
