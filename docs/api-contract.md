# Pandi — Contrato de la API (v1)

Fuente de verdad compartida entre `apps/api` (Hono) y `apps/mobile` (Expo). Si cambias un endpoint, actualiza este archivo **y** `apps/mobile/src/lib/api-types.ts`.

## Convenciones

- Base: `${EXPO_PUBLIC_API_URL}` (local `http://localhost:4000`). Prefijo `/v1`.
- JSON en camelCase. Fechas ISO-8601 UTC en el wire; el cliente formatea a `DD-MM-YYYY` / `HH:mm(:ss)`.
- Auth: `Authorization: Bearer <token>`.
  - `AUTH_MODE=clerk`: token de sesión de Clerk (verificado con `@clerk/backend`).
  - `AUTH_MODE=mock` (por defecto si no hay `CLERK_SECRET_KEY`): JWT HS256 firmado con `MOCK_JWT_SECRET` emitido por `/v1/auth/mock/*`.
- Errores: `{ "error": { "code": "not_found" | "forbidden" | "validation" | "unauthorized" | "rate_limited" | "conflict" | "quiet_hours" | "disabled", "message": "texto en español", "details"?: any } }` con status HTTP coherente.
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
interface Room { id: string; kind: 'direct' | 'group'; name: string; emoji: string; color: string; createdBy: string;
  members: User[]; lastMessage: Message | null; unreadCount: number; activeCall: Call | null; updatedAt: string; }
type MessageKind = 'text' | 'image' | 'game' | 'sticker' | 'system' | 'parent_notice' | 'call';
interface Message { id: string; roomId: string; sender: User | null; kind: MessageKind; body: string /* ya enmascarado si aplica */;
  meta: { mediaId?: string; mediaUrl?: string /* firmada, expira */; width?: number; height?: number; game?: Game;
          sticker?: string; noticePreset?: string; callKind?: 'voice' | 'video'; } | null;
  flagged: boolean; flagCategories: string[]; createdAt: string; }
interface Game { id: string; name: string; platform: 'roblox' | 'minecraft' | 'mobile' | 'pc' | 'console' | 'other';
  robloxPlaceId: string | null; url: string | null; thumbnailUrl: string | null; genre: string | null; minAge: number | null;
  description: string | null; isCurated: boolean; recommendCount: number; }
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
- `GET /v1/sync` → `{ unreadNotifications, unreadMessages, unreadAlerts /* padres: alertas 'new' */, rooms: { id, updatedAt, unreadCount }[], incomingCalls: (Call & { roomName })[], limits: { minutesToday, limitMinutes, quietNow, quietStart, quietEnd } | null /* solo niños; además suma tiempo de uso */, serverTime }` (poll ligero cada 4-15 s)

### Niños: amigos, salas, mensajes
- `GET /v1/friends` → `{ items: Friend[] }` (amigos aprobados del niño; para parent: `?childId=`)
- `GET /v1/rooms` → `{ items: Room[] }` ordenadas por `updatedAt desc`.
- `POST /v1/rooms { name?, emoji?, color?, memberIds: string[] }` → `Room` (1 miembro ⇒ `direct`, reutiliza si existe). Solo amigos aprobados; respeta `canCreateRooms`.
- `GET /v1/rooms/:id` → `Room`; `PATCH /v1/rooms/:id { name?, emoji?, color? }`; `POST /v1/rooms/:id/members { userIds }`; `POST /v1/rooms/:id/leave`
- `GET /v1/rooms/:id/messages?after=<iso>&before=<cursor>&limit=40` → `{ items: Message[] /* asc */, nextCursor }`
- `POST /v1/rooms/:id/messages { kind: 'text' | 'image' | 'game' | 'sticker', body?, mediaId?, gameId?, sticker?, clientId? }` → `{ message: Message, moderation: { flagged, categories, masked: boolean, warning: string | null } }`
  - 423 `quiet_hours` fuera de horario; 403 `disabled` si `canImages=false`.
- `POST /v1/rooms/:id/read` → `{ ok }`
- `POST /v1/media { dataBase64, mime /* image/jpeg|png|webp */, width?, height?, roomId?, avatar?: boolean }` (≤ 4 MB) → `{ id, url }`
  - Con `avatar: true` (sin roomId) la URL es **permanente**: `GET /v1/media/:id/avatar` (sin auth, `Cache-Control: immutable`), apta para guardar en `avatarUrl`. Los niños pueden subir avatar aunque `canImages=false`.
- `GET /v1/media/:id?exp=<unix>&sig=<hmac>` → bytes (URL firmada, sin auth header, 1 h)
- `POST /v1/rooms/:id/calls { kind }` → `CallToken` (crea o se une a la llamada activa). `POST /v1/calls/:id/join` → `CallToken`; `POST /v1/calls/:id/end` → `{ ok }`; `POST /v1/calls/:id/leave`
- `POST /v1/sos { lat?, lng?, note? }` → `{ ok }` (alerta `sos` high a todos los padres + push)
- `POST /v1/purchase-requests { item, amountClp, gameId?, note? }` → `PurchaseRequest`; `GET /v1/purchase-requests` (propias)

### Juegos
- `GET /v1/games?q&platform&page&pageSize&sort=name|recommendCount&order` → paginado `Game` (excluye bloqueados para el niño)
- `GET /v1/games/trending?limit=10` → `{ items: Game[] }`
- `GET /v1/games/roblox-search?q=` → `{ items: Game[] }` (proxy a búsqueda pública de Roblox; fallback catálogo local). Los resultados que no están en el catálogo vienen con `id: 'roblox-<placeId>'` y **no existen aún en la BD**: antes de enviarlos como mensaje, crear con `POST /v1/games { name, platform: 'roblox', robloxPlaceId, thumbnailUrl? }` (hace upsert y devuelve el `Game` real).
- `POST /v1/games { name, platform, url?, robloxPlaceId?, description?, thumbnailUrl? }` → `Game` (entrada manual; upsert por `robloxPlaceId` o nombre+plataforma)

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
- Horario de descanso / límite diario agotado → 423 `quiet_hours` (también al iniciar o unirse a llamadas).
