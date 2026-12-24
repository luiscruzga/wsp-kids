# Pandi — Contrato de la API (v1)

Fuente de verdad compartida entre `apps/api` (Hono) y `apps/mobile` (Expo). Si cambias un endpoint, actualiza este archivo **y** `apps/mobile/src/lib/api-types.ts`.

## Convenciones

- Base: `${EXPO_PUBLIC_API_URL}` (local `http://localhost:4000`). Prefijo `/v1`.
- JSON en camelCase. Fechas ISO-8601 UTC en el wire; el cliente formatea a `DD-MM-YYYY` / `HH:mm(:ss)`.
- Auth: `Authorization: Bearer <token>`.
  - `AUTH_MODE=clerk`: token de sesión de Clerk (verificado con `@clerk/backend`).
  - `AUTH_MODE=mock` (por defecto si no hay `CLERK_SECRET_KEY`): JWT HS256 firmado con `MOCK_JWT_SECRET` emitido por `/v1/auth/mock/*`.
- Errores: `{ "error": { "code": "not_found" | "forbidden" | "validation" | "unauthorized" | "rate_limited" | "conflict" | "quiet_hours" | "time_up" | "disabled" | "not_kid_safe" | "inappropriate" | "already_pending" | "upstream" | "ai_unavailable" | "friend_no_pack" | "slow_down" | "school_unavailable" | "school_login_failed" | "school_expired" | "locked" | "blocked", "message": "texto en español", "details"?: any } }` con status HTTP coherente.
- Listados paginados (tablas): query `page` (1..), `pageSize` (1..100, def 20), `sort` (campo), `order` (`asc|desc`), filtros específicos. Respuesta:
  `{ "items": T[], "page": 1, "pageSize": 20, "total": 123, "totalPages": 7 }`
- Listados por cursor (mensajes): `{ "items": T[], "nextCursor": string | null }`.
- Validación con zod. Límite de body 5 MB (media) / 64 KB (resto). Rate limit por usuario+IP.

## Tipos

```ts
type Role = 'admin' | 'parent' | 'child';
interface User { id: string; role: Role; username: string | null; displayName: string; email: string | null;
  avatarUrl: string | null; birthday: string | null /* YYYY-MM-DD */; friendCode: string | null /* solo niños, 6 chars */;
  status: 'active' | 'suspended'; createdAt: string; lastSeenAt: string | null;
  statusMessage: { emoji: string; text: string /* ≤ 60 */; expiresAt: string | null } | null /* estado visible para amigos; null si vacío o vencido */;
  bio: string | null /* ≤ 160 */; showActivity?: boolean /* solo en vistas propias o de padres: "Mostrar lo que estoy haciendo" */; }
interface ChildSettings { childId: string; canVideo: boolean; canVoice: boolean; canImages: boolean; canCreateRooms: boolean;
  quietHoursEnabled: boolean; quietStart: string /* HH:mm */; quietEnd: string; dailyLimitMinutes: number /* 0 = sin límite */;
  shareLocation: boolean; alertSensitivity: 'low' | 'medium' | 'high'; maskBadWords: boolean; monthlyBudgetClp: number;
  blockedGameIds: string[]; canChangeName: boolean /* false ⇒ cambiar el nombre es una solicitud */; shareActivity: boolean /* false ⇒ los amigos no ven su actividad */;
  canBuzz: boolean /* false ⇒ no puede mandar zumbidos */;
  canLinks: boolean /* true ⇒ puede compartir videos y links con vista previa; false por defecto */;
  /* bloqueos (ver Pausas y bloqueos): */ blockedRoomIds: string[]; blockedFriendIds: string[]; chatBlocked: boolean; gamesBlocked: boolean; appBlocked: boolean; }
interface Me extends User { children?: (User & { settings: ChildSettings })[]; settings?: ChildSettings; parents?: User[];
  authMode: 'clerk' | 'mock'; pendingNameChange?: ProfileChange | null /* solo niños */; }
interface ProfileChange { id: string; childId: string; child?: User; field: 'displayName' | 'status' | 'bio'; oldValue: string | null; newValue: string | null;
  status: 'applied' | 'pending' | 'approved' | 'rejected' | 'blocked' /* blocked = rechazado por moderación, nunca se publicó */;
  flagCategories: string[]; decidedBy: User | null; decidedAt: string | null; createdAt: string; }
interface Presence { userId: string; online: boolean /* request autenticado hace < 150 s */; lastSeenAt: string | null;
  activity: { kind: 'call' | 'playing' | 'learning'; label: string | null /* 'Gato', 'Roblox: Adopt Me!'; en 'call' el juego en curso si hay */;
    callKind?: 'voice' | 'video'; since: string } | null; }
interface Friend { friendshipId: string /* `family:<adultId>` en familia */; user: User; since: string;
  family?: true /* uno de los adultos del niño (solo en la vista del propio niño, primero en la lista) */; }
interface FriendRequest { id: string; status: 'pending' | 'approved' | 'rejected'; requester: User /* niño que pide */;
  target: User /* niño destino */; requestedByParent: User; createdAt: string; direction: 'incoming' | 'outgoing'; }
type Wallpaper = { kind: 'preset' | 'animated' | 'photo'; value: string /* preset/animated: id ^[a-z0-9-]{1,40}$ definido por la app; photo: URL https permitida */ };
interface Room { id: string; kind: 'direct' | 'group'; family: boolean /* chat familiar: directo niño ↔ adulto suyo, o el grupo familiar */;
  familyGroup: boolean /* el grupo de toda la familia (miembros los maneja el servidor) */; name: string; emoji: string; color: string;
  iconUrl: string | null /* imagen/GIF de la sala (allowlist), tiene prioridad sobre emoji */;
  wallpaper: Wallpaper | null /* fondo de la sala para todos */; myWallpaper: Wallpaper | null /* fondo "solo para mí" del que consulta; null en vistas de padres */;
  createdBy: string; members: User[]; lastMessage: Message | null; unreadCount: number; activeCall: Call | null; updatedAt: string;
  blocked: 'app' | 'chat' | 'room' | 'friend' | null /* cerrada para el niño que consulta: sin lastMessage, no leídos ni llamada; null en vistas de adultos */; }
type MessageKind = 'text' | 'image' | 'game' | 'sticker' | 'system' | 'parent_notice' | 'call' | 'poll' | 'buzz' | 'challenge_card' | 'arcade' | 'link' | 'voice' | 'gif' | 'announcement';
interface Message { id: string; roomId: string; sender: User | null; kind: MessageKind; body: string /* ya enmascarado si aplica */;
  meta: { mediaId?: string; mediaUrl?: string /* firmada, expira */; width?: number; height?: number; game?: Game;
          sticker?: string; noticePreset?: string; callKind?: 'voice' | 'video';
          /* stickers (ver Stickers): */ stickerId?: string /* sticker creado; su imagen es mediaUrl */; stickerPackId?: string /* tarjeta de pack compartido */;
          audioMediaId?: string; audioUrl?: string /* firmada */; audioDurationMs?: number; soundId?: string /* sonido integrado */;
          voiceEffect?: 'ardilla' | 'robot' | 'gigante';
          arcadeId?: string /* kind 'arcade': juego del Arcade (catálogo en la app) */;
          link?: LinkPreview /* kind 'link' */; buzzStyle?: string /* kind 'buzz' */; } | null;

type LinkPreview = { url: string; platform: 'youtube' | 'tiktok' | 'instagram' | 'spotify' | 'roblox'; embedUrl: string | null /* reproductor oficial para ver dentro del chat */; shape: 'vertical' | 'wide' | 'square'; title: string | null; author: string | null; thumbnailUrl: string | null };
  flagged: boolean; flagCategories: string[]; createdAt: string;
  /* chat extras (ver "Chat: editar, eliminar, encuestas, zumbidos y antispam"): */
  editedAt?: string /* editado ("editado") */; deletedAt?: string /* eliminado para todos: en vistas de niños body = '' y meta = null */;
  hidden?: true /* solo en `changes`: el que consulta lo eliminó "solo para mí" */;
  edits?: { body: string; at: string; flagged: boolean; bodyOriginal?: string }[] /* solo vistas de padres/admin: versiones anteriores */; }
// meta.poll (kind 'poll'):
interface Poll { question: string; multiple: boolean; anonymous: boolean; closesAt: string | null; closed: boolean; closedAt: string | null;
  creatorId: string | null; totalVoters: number; myVotes: string[] /* ids de opción */;
  options: { id: string /* 'o1'… */; text: string; votes: number; voters?: User[] /* omitido si anonymous (padres/admin siempre lo ven) */ }[]; }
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
  aiSummary: string | null /* solo con AI_SUMMARY_ENABLED=true + proveedor de IA, o con AI_GATEWAY_API_KEY */; highlights: string[] /* resumen generado por reglas */; }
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
- `DELETE /v1/me { confirm: 'ELIMINAR' }` (`.strict()`) → `DeleteAccountResult` `{ ok, deletedChildren }`. Elimina para siempre la cuenta del adulto (y en Clerk), sus mensajes y archivos, y los hijos que solo lo tenían a él como tutor. Niños → 403 (los elimina su papá o mamá). Requisito de Google Play.
- `PATCH /v1/me { displayName?, avatarUrl?, birthday? }` → `Me` (para niños, `displayName` sigue las reglas de `PATCH /v1/me/profile`)
- `PATCH /v1/me/profile { displayName?: 2..24 (niños; adultos ≤ 60), status?: { emoji /* un emoji o '' */, text: ≤ 60, expiresIn?: '1h' | '8h' | 'today' | null } | null, bio?: ≤ 160 | null, showActivity?: boolean }` (`.strict()`, `username` no se puede cambiar) → `{ me: Me, nameRequest: ProfileChange | null }`
  - Niños: cada texto pasa por moderación. Si está marcado **no se guarda**: 422 `inappropriate` con un mensaje amable (`kidWarning`), queda una fila `blocked` en el historial y se crea una `Alert` para sus padres (`roomId: null`, `meta.note: 'Intentó ponerlo en su perfil (…)'`, push según `alertSensitivity`).
  - Con `canChangeName = false` el cambio de nombre queda como solicitud `pending` (una a la vez; una nueva reemplaza el texto) y se notifica a los padres (`profile_name_request`). El resto de los campos se guarda igual.
  - `today` vence a medianoche en `APP_TZ`. Cada cambio aplicado queda en el historial (`applied`).
- `PUT /v1/presence { activity: { kind: 'playing' | 'learning', label?: ≤ 60 | null, ttlMinutes?: 1..180 (def 3) } | null }` → `{ ok }`. Solo cuenta para niños (adultos: no-op). La app lo envía al cambiar de actividad y cada ~60 s mientras sigue (juego externo: `ttlMinutes: 120`, se borra al volver). Un `label` marcado por la moderación se descarta (queda la actividad sin texto).
- `GET /v1/presence?ids=a,b` → `{ items: Presence[], serverTime }`. Niños: solo ellos mismos y amigos aprobados; padres: solo sus hijos. Los ids que no corresponden se omiten (nunca a extraños). Sin `ids` = todos los visibles (máx. 200).
  - `call` se deriva de `call_participants` (unido, sin salir, llamada activa, usuario en línea). La actividad se oculta a los amigos si el niño apagó `showActivity` o el padre apagó `shareActivity`; los padres siempre la ven. `online`/`lastSeenAt` siempre visibles para amigos.
- `POST /v1/me/location { lat, lng, accuracy? }` → `{ ok }` (solo niños con shareLocation)
- `POST /v1/devices { platform: 'expo' | 'web', token?: string, subscription?: WebPushSubscription }` → `{ ok }`; `DELETE /v1/devices { token? , endpoint? }`
- **Llamadas en curso**: `Room.activeCall` y `sync.rooms[].call` muestran la llamada que sigue abierta en la sala (cualquier miembro puede unirse con `POST /v1/calls/:id/join` o `POST /v1/rooms/:id/calls`, que reutiliza la llamada abierta). Antes de mostrarla, la API pregunta a LiveKit quién está conectado de verdad (`services/call-presence.ts`, como mucho cada 15 s por llamada y después de 45 s de gracia): marca como salidos a quienes ya no están y termina la llamada si no queda nadie, aunque nadie haya tocado "Colgar".
- `GET /v1/notifications?page&pageSize&unread=true` → paginado `Notification`; `POST /v1/notifications/read { ids?: string[], all?: boolean }`
- **Deep links**: todo push (Expo y Web Push) y todo `Notification` guardado lleva `data.url`, la ruta de la app que se abre al tocarlo (`services/notification-url.ts`): mensajes → `/app/chats/:roomId`, llamadas → `/app/call/:roomId?callId=`, alertas → `/app/parent/watch/:roomId`, y el resto según `type` y el rol de quien lo recibe. Un `data.url` explícito tiene prioridad.
- `GET /v1/sync` → `{ unreadNotifications, unreadMessages, unreadAlerts /* padres: alertas 'new' */, rooms: { id, updatedAt, unreadCount, call: { id, kind, participantCount } | null /* llamada en curso en esa sala */ }[], incomingCalls: (Call & { roomName })[], announcements: LiveAnnouncement[] /* comunicados de mis salas de los últimos 15 min que no he escuchado (máx. 5, más antiguos primero) */, limits: { minutesToday, limitMinutes, quietNow, quietStart, quietEnd, bonusMinutes, remainingSeconds: number | null, pendingRequest: boolean } | null /* solo niños; cada llamada es un "tick" de uso (ver Tiempo de pantalla) */, blocks: { app, chat, games: boolean, roomIds: string[], friendIds: string[] } | null /* solo niños: lo que sus adultos tienen bloqueado ahora */, serverTime }` (poll ligero cada 4-15 s)

### Niños: amigos, salas, mensajes
- `GET /v1/friends` → `{ items: Friend[] }` (amigos aprobados del niño; para parent: `?childId=`). En la vista del niño, sus adultos vinculados aparecen primero con `family: true` (no en la vista de los padres).
- **Chat familiar**: sala `direct` entre un niño y uno de sus adultos (`Room.family: true`). La abre cualquiera de los dos con `POST /v1/rooms { memberIds: [id] }`. Mensajes, encuestas, zumbidos y llamadas ahí **no** se bloquean por horario de descanso, límite diario ni `canVoice`/`canVideo` (como el SOS); `canImages`, `canBuzz` y `canLinks` sí aplican. La moderación enmascara igual, pero solo los mensajes del niño crean `Alert`. Si el adulto deja de acompañar al niño, sale de la sala y deja de ser familiar. Los niños ven la presencia de sus adultos. En `Summary.byFriend` solo cuentan otros niños.
- **Grupo familiar** (`Room.familyGroup: true`, `kind: 'group'`, `family: true`): una sala por familia. Familia = todos los niños que comparten al menos un adulto (también a través de hermanos) y todos los adultos de esos niños (componente conexa de `parent_children`); nunca entran niños de otras familias. Mismas reglas que el chat familiar (siempre disponible, llamadas grupales). Los chats de a dos siguen aparte.
  - `GET /v1/family` → `{ members: User[] /* mi familia, sin mí; adultos primero */, canCreateGroup: boolean /* ≥ 3 integrantes y ≤ 30 */, group: Room | null }`.
  - `POST /v1/family/group` → `Room`: abre o crea el grupo y deja sus miembros iguales a la familia actual. < 3 integrantes ⇒ 400; > 30 ⇒ 409. Cualquier integrante (niño o adulto) puede llamarlo.
  - Los miembros se recalculan al crear un hijo, aceptar un código de co-tutor y dejar de acompañar (al dividirse una familia, el grupo queda con la parte que tiene más miembros; al unirse dos familias con grupo, queda el más reciente y el otro se cierra). Agregar miembros o salir del grupo ⇒ 400. Cada cambio deja un mensaje de sistema.
- `GET /v1/rooms` → `{ items: Room[] }` ordenadas por `updatedAt desc`.
- `POST /v1/rooms { name?, emoji?, color?, iconUrl?: string | null, memberIds: string[] }` → `Room` (1 miembro ⇒ `direct`, reutiliza si existe). Niños: solo amigos aprobados o, de a dos, uno de sus adultos (adulto + otros ⇒ 403); respeta `canCreateRooms` en grupos. Adultos: solo `memberIds: [hijo propio]` (hijo ajeno ⇒ 404; grupos ⇒ 403).
- `GET /v1/rooms/:id` → `Room`; `PATCH /v1/rooms/:id { name?, emoji?, color?, iconUrl?: string | null }` (cualquier miembro; cambiar/quitar el ícono deja un mensaje de sistema); `POST /v1/rooms/:id/members { userIds }`; `POST /v1/rooms/:id/leave`
- `PUT /v1/rooms/:id/wallpaper { scope: 'room' | 'me', wallpaper: Wallpaper | null }` → `Room`. Solo miembros (si no, 404).
  - `scope: 'room'` cambia el fondo de todos y agrega un mensaje de sistema ("Sofía cambió el fondo de la sala 🎨" / "quitó el fondo de la sala"); `scope: 'me'` solo cambia `myWallpaper` del que llama.
  - `photo`: URL https de la allowlist; si es nuestra (`{API}/v1/media/:id/avatar`) la imagen debe existir y haber sido subida por quien llama o por un miembro de la sala (si no, 404). Subir la foto con `POST /v1/media { avatar: true }`.
  - Niños con `canImages=false` no pueden poner fondos `photo` → 403 `disabled`; `preset`/`animated` siempre se permiten.
- **Allowlist de imágenes** (íconos de sala, miniaturas de juegos, fondos `photo`): solo `https`, hosts `*.rbxcdn.com`, `*.steamstatic.com`, `*.mzstatic.com`, `fonts.gstatic.com` (emojis animados Noto, p. ej. `https://fonts.gstatic.com/s/e/notoemoji/latest/1f602/512.gif`), `media*.giphy.com`, `i.giphy.com`, `api.dicebear.com` y nuestras URLs permanentes `{PUBLIC_API_URL}/v1/media/:id/avatar` (en dev también el origen de la petición). Otras → 400 `validation`.
- `GET /v1/gifs?q=` → `{ enabled: boolean, items: GifItem[] }` (GIPHY, `rating=g`, 24 resultados; sin `q` = tendencias). Sin `GIPHY_API_KEY` → `{ enabled: false, items: [] }`. `q` pasa por moderación (marcado ⇒ lista vacía). Caché 10 min.
- `GET /v1/gifs/home` → `{ enabled, frequent: GifItem[] /* mis 12 GIFs más enviados (últimos 300) */, popularSearches: string[] /* ≤ 12: búsquedas que terminaron en un GIF enviado en Pandi (30 días, moderadas, caché 10 min), completadas con sugerencias fijas */, trending: GifItem[] }`. Sin clave → todo vacío y `enabled: false`.
- `GET /v1/rooms/:id/messages?after=<iso>&before=<cursor>&limit=40&changedSince=<iso>` → `{ items: Message[] /* asc */, nextCursor, serverTime, changes?: Message[] }`
  - `changedSince` (el `serverTime` de la respuesta anterior) agrega `changes`: mensajes ya cargados (`createdAt ≤ after`) editados, eliminados o con votos nuevos desde entonces (máx. 100, por `updatedAt`). Los mensajes eliminados "solo para mí" no salen en `items` (en `changes` llegan con `hidden: true`). Igual en `/v1/parent/rooms/:id/messages` (allí nunca se ocultan).
- `POST /v1/rooms/:id/messages { kind: 'text' | 'image' | 'game' | 'sticker' | 'arcade' | 'link' | 'voice' | 'gif', gifId?, gifQuery?, replyToId?, body?, mediaId?, gameId?, arcadeId?, url?, sticker?, stickerId?, stickerPackId?, audioMediaId?, soundId?, voiceEffect?, clientId? }` (campos de sticker: ver Stickers) → `{ message: Message, moderation: { flagged, categories, masked: boolean, warning: string | null } }`
  - 423 `quiet_hours` fuera de horario; 423 `time_up` si se acabó el tiempo del día; 403 `disabled` si `canImages=false`; 429 `slow_down` (antispam, ver abajo).
  - `kind: 'arcade'` (tarjeta "¡Juguemos!"): `arcadeId` `^[a-z0-9-]{1,40}$` (solo se valida el formato; el catálogo vive en `features/arcade/registry.ts` y un id desconocido se muestra como tarjeta genérica). `body` ≤ 80 (moderado; por defecto "🎮 ¡Juguemos!"). Se puede eliminar para todos. La tarjeta abre el juego y, en los juegos de mesa que se sincronizan en llamadas, ofrece jugar juntos en una videollamada de la sala.
  - `kind: 'link'` (video o link compartido): `url` de TikTok, Instagram, YouTube, Spotify o Roblox (otros sitios → 400). La API arma la vista previa (`meta.link`, `services/links.ts`): sigue links cortos solo dentro de esas plataformas, consulta su oEmbed u Open Graph (4 s máx.) y calcula `embedUrl` (YouTube nocookie, TikTok player, Instagram embed, Spotify embed; Roblox sin reproductor). `body` es el comentario sin el link (≤ 300, moderado); el título también pasa por la moderación. Niños: requiere `canLinks` (403 `disabled` si no), también en chats familiares; adultos siempre. Se puede eliminar para todos.
- `GET /v1/links/preview?url=` → `LinkPreview` (mismas reglas; 400 si la plataforma no está permitida; 30/min).
- `POST /v1/rooms/:id/read` → `{ ok }`
- `POST /v1/media { dataBase64, mime /* image/jpeg|png|webp (application/pdf solo con purpose 'study'; audio/* solo con purpose 'audio') */, width?, height?, roomId?, avatar?: boolean, purpose?: 'chat' | 'avatar' | 'study' | 'sticker' | 'audio' | 'voice', durationMs? }` (≤ 4 MB, `.strict()`) → `{ id, url }` (`purpose: 'study'` solo adultos; ver Aprender; `sticker`/`audio`: ver Stickers)
  - Con `avatar: true` (sin roomId) la URL es **permanente**: `GET /v1/media/:id/avatar` (sin auth, `Cache-Control: immutable`), apta para guardar en `avatarUrl`. Los niños pueden subir avatar aunque `canImages=false`.
- `GET /v1/media/:id?exp=<unix>&sig=<hmac>` → bytes (URL firmada, sin auth header, 1 h)
- `POST /v1/rooms/:id/calls { kind }` → `CallToken` (crea o se une a la llamada activa). `POST /v1/calls/:id/join` → `CallToken`; `POST /v1/calls/:id/end` → `{ ok }`; `POST /v1/calls/:id/leave`
- `POST /v1/sos { lat?, lng?, note? }` → `{ ok }` (alerta `sos` high a todos los padres + push)
- `POST /v1/purchase-requests { item, amountClp, gameId?, note? }` → `PurchaseRequest`; `GET /v1/purchase-requests` (propias)

### Chat: editar, eliminar, encuestas, zumbidos y antispam
Todas las rutas exigen ser miembro de la sala (si no, **404**), bodies `.strict()`. Respuestas con `Message` serializado para quien llama.
- **Respuestas**: `replyToId` (mensaje de la misma sala, no eliminado; si no, 404) cita un mensaje. El `Message` trae `replyTo: { id, deleted, senderId, senderName, kind, preview /* texto enmascarado o "📷 Imagen", "🎤 Audio (0:42)"… */, mediaUrl? /* miniatura de imagen */ }`; si el original se elimina para todos (o el niño lo ocultó), los niños ven `deleted: true` y `preview: '🚫 Mensaje eliminado'`.
- **GIFs** (`kind: 'gif'`): `gifId` de GIPHY (`^[A-Za-z0-9]{5,40}$`); el servidor lo busca en GIPHY y debe existir con rating G (si no 400). Niños requieren `canImages` (403 `disabled`); sin `GIPHY_API_KEY` → 403 `disabled`. `gifQuery` (opcional) es la búsqueda que lo encontró: se guarda normalizada (minúsculas, 2-40 letras, moderada) y alimenta `popularSearches`. El mensaje trae `meta.gif: { id, url /* 200w.webp */, width, height, title }`, `body` vacío; cuenta como media para el antispam. Push "🎞️ GIF".
- **Comunicados** (`kind: 'announcement'`, "drop in"): `POST /v1/rooms/:id/announcements { mediaId?, body?, clientId? }` (`.strict()`, 6/min) → **201** `{ message }`. Solo adultos (niño → 403) en chats familiares (si no 400; sala ajena 404). `body` ≤ 200 letras (espacios colapsados, moderado: marcado ⇒ 400) y/o `mediaId` de un audio subido con `purpose: 'voice'` a esa sala, ≤ 30 s (más ⇒ 400). Al menos uno de los dos (400). Envía a los demás integrantes un push visible (canal Android `announcements`, título "📢 Comunicado de {nombre}", `data: { type: 'announcement', roomId, messageId }`) y un push **solo datos** (`_contentAvailable`, prioridad alta, `data: { type: 'announcement', roomId, dropIn: LiveAnnouncement }`) que despierta la tarea en segundo plano de la app para reproducirlo en voz alta aunque esté cerrada; web no recibe el de datos. `meta: { mediaId?, mediaUrl?, audioDurationMs?, heardBy: string[] }`. `POST /v1/rooms/:id/announcements/:messageId/heard` → `{ ok }` (idempotente; integrante de la sala, si no 404). `LiveAnnouncement = { id, roomId, roomName, sender: { id, displayName, avatarUrl } | null, body, audioUrl: string | null, durationMs, createdAt }`.
- **Audios** (`kind: 'voice'`): `mediaId` subido con `POST /v1/media { purpose: 'voice', roomId, durationMs: 100..120500, mime: audio/* }` (≤ 1,5 MB, formato detectado por los bytes, propio y de esa sala; si no, 404). Niños requieren `canVoice` (403 `disabled`). El mensaje trae `meta.mediaUrl` (URL firmada) y `meta.audioDurationMs`; `body` vacío. La app permite velocidad 1× · 1,5× · 2× · 2,5×.
- **Reacciones**: `PUT /v1/rooms/:id/messages/:messageId/reaction { kind: 'emoji', value: <un emoji> } | { kind: 'sticker', value: wave|heart|lol|gg|party|cool|thumbs|star|fire|sleep|hug|wow } | { kind: 'gif', value: <id de Giphy> }` → `{ message }`. Una por persona (la nueva reemplaza a la anterior); los GIF se verifican en Giphy (deben existir y ser rating G, si no 400). `DELETE …/reaction` la quita. No se puede reaccionar a mensajes de sistema, llamadas, avisos, zumbidos ni eliminados (404). Avisa al autor por push ("Reaccionó 😂 a: …"). El `Message` trae `reactions: [{ kind, value, url? /* GIF */, count, userIds, mine }]`, ordenadas por cantidad; los cambios llegan por `changedSince`. 60/min.
- **Link fresco de un archivo del chat**: `GET /v1/rooms/:id/media/:mediaId` → `{ url }` (URL firmada nueva; solo miembros y archivos de esa sala, si no 404). La app lo usa para los audios cuando el link del mensaje está por vencer. `GET /v1/media/:id` responde con `Content-Length`, `Accept-Ranges: bytes` y rangos (206/416), como esperan los reproductores.
- **Salir de un grupo**: `POST /v1/rooms/:id/leave` (el grupo familiar no se puede dejar → 400).
- **Buscar**: `GET /v1/rooms/:id/messages/search?q (2..60)&page&pageSize(≤50)&sort=createdAt&order` → `Paginated<Message>` con lo que ve quien busca (texto enmascarado; sin eliminados ni ocultos). Solo miembros (404). 30/min.
- **No leídos**: cada `Room` trae `myLastReadAt` (o la fecha en que entró) para dibujar el separador "Mensajes no leídos".
- **Notificaciones agrupadas**: los push de mensajes llevan `tag: room-<id>` (Android reemplaza la anterior; en web, `tag` de la notificación). Con 2+ no leídos en esa sala, el título dice "N mensajes nuevos" y el cuerpo trae las últimas 4 líneas ("Nombre: texto" en grupos). La app además deja solo la notificación más nueva de cada chat.
- `PATCH /v1/rooms/:id/messages/:messageId { body: ≤ 2000 }` → `{ message, moderation }` (como enviar). Solo texto propio (ajeno → 403), hasta **15 min** después de enviado y máx. 10 ediciones (409 `conflict`). Pasa por la misma moderación: enmascara, marca y crea `Alert` para los padres. Un mensaje marcado sigue marcado aunque se edite. La versión anterior queda en `edits` (solo padres/admin; `bodyOriginal` de cada versión solo para los padres del emisor/admin). 423 `quiet_hours`/`time_up` para niños.
- `DELETE /v1/rooms/:id/messages/:messageId?scope=all|me` (def `me`) → `{ ok, message: Message | null }`.
  - `all`: solo mensajes propios (403 si no) de tipo text/image/game/sticker/poll/buzz; los niños ven "🚫 Mensaje eliminado" (`deletedAt`, `body: ''`, `meta: null`). **El contenido se conserva**: los padres/admin lo siguen viendo (con `deletedAt`) en `/v1/parent/rooms/:id/messages` y `/v1/parent/messages`. Una encuesta eliminada queda cerrada.
  - `me`: cualquier mensaje de la sala; solo deja de verlo quien llama.
- `POST /v1/rooms/:id/polls { question: 1..140, options: string[2..8] (1..80 c/u, sin repetir), multiple?: false, anonymous?: false, closesAt?: iso (futuro, ≤ 30 días), clientId? }` → **201** `{ message /* kind 'poll', meta.poll */, moderation }`. Textos moderados (enmascarados si corresponde; el original completo queda en `bodyOriginal` para los padres del creador) y cuenta para el antispam. Push "📊 Encuesta: …".
- `POST /v1/rooms/:id/polls/:messageId/vote { optionIds: string[] }` → `Message`. Reemplaza mis votos (`[]` = quitar voto). Una sola opción si `!multiple` (400). Cerrada/eliminada → 409. Sin `closesAt`, la cierra su creador:
- `POST /v1/rooms/:id/polls/:messageId/close` → `Message` (solo quien la creó; si no, 403). Con `closesAt` se cierra sola al llegar la hora.
- `POST /v1/rooms/:id/buzz { clientId?, style?: 'clasico' | 'globo' | 'pastel' | 'nieve' | 'almohada' | 'confeti' | 'besos' | 'burbujas' }` → **201** `{ message /* kind 'buzz', body "Sofía mandó un zumbido" o "Sofía lanzó un globo de agua 💦", meta.buzzStyle si no es clásico */ }`. Cada estilo es una animación en la app (alguien lanza algo a la pantalla y salpica; confeti; burbujas); el clásico solo hace temblar. Los que tienen el chat abierto ven la pantalla temblar y el celular vibra; el resto recibe push "📳 ¡Sofía te mandó un zumbido!". Límite por emisor y sala: 1 cada **30 s** y **10 por hora** → 429 `rate_limited` con `details.retryAfterSec`. `canBuzz=false` → 403 `disabled`.
- **Antispam** (servidor, por emisor y sala, en `POST /messages` y encuestas; umbrales en `services/antispam.ts`): más de 6 mensajes en 10 s, más de 3 stickers/imágenes en 10 s, o el mismo texto 3 veces seguidas en 60 s → 429 `{ code: 'slow_down', message: '¡Más despacio! 🐢 Espera 8 s', details: { retryAfterSec, rule: 'burst' | 'media' | 'repeat' | 'muted', muted: boolean } }`. Tres bloqueos en 2 min ⇒ pausa de **60 s** (`muted: true`) y notificación in-app (sin push) a sus padres: `type: 'antispam'`, "🐢 Antispam activado".

### Stickers
Los stickers **integrados** viven en la app (`apps/mobile/src/features/stickers/catalog.ts`): ids `pack:slug` (`^[a-z]{2,16}:[a-z0-9-]{1,40}$`, p. ej. `pandi:feliz`, `chile:bacan`) más los 12 antiguos (`wave, heart, lol, gg, party, cool, thumbs, star, fire, sleep, hug, wow`). El servidor valida el formato; un id que la app no conoce se muestra como ✨.
```ts
interface CustomSticker { id: string; packId: string; imageUrl: string /* firmada, 1 h */; text: string | null; emoji: string | null; createdAt: string; }
interface StickerPack { id: string; name: string; emoji: string; isDefault: boolean /* "Mis stickers" */; owner: User | null; mine: boolean; saved: boolean;
  stickerCount: number; stickers: CustomSticker[] /* ≤ 30 */; createdAt: string; updatedAt: string; }
type StickerSound = 'boing' | 'pop' | 'tada' | 'risa' | 'redoble' | 'silbido' | 'laser' | 'moneda' | 'burbuja' | 'ding' | 'bocina' | 'triste' | 'aplausos' | 'grillos' | 'beso' | 'magia';
```
- Mensaje `kind: 'sticker'` con **exactamente uno** de: `sticker` (integrado) · `stickerId` (sticker creado que está en mi biblioteca: pack propio o guardado; si no, 404) · `stickerPackId` (tarjeta "Compartir mi pack"; pack visible y con stickers, sin sonido). Si no, 400.
  - Sonido opcional (no con packs): `audioMediaId` (clip propio subido con `purpose: 'audio'`; ajeno → 404) **o** `soundId` (`StickerSound`), más `voiceEffect?: 'normal' | 'ardilla' | 'robot' | 'gigante'` (la app lo aplica con la velocidad de reproducción; `normal` no se guarda).
  - Niños: `stickerId` requiere `canImages` (403 `disabled`); `audioMediaId` requiere `canVoice` (403). Los integrados y los sonidos integrados siempre se permiten. Mismas reglas de horario/tiempo (423).
- Subidas: `POST /v1/media { purpose: 'sticker', mime: image/png|webp }` (≤ 1 MB, idealmente 512×512 con transparencia; niños requieren `canImages`) · `POST /v1/media { purpose: 'audio', mime: audio/mp4|3gpp|webm|ogg|wav|mpeg|aac, durationMs: 100..5500 }` (≤ 600 KB; el formato se detecta por los bytes; niños requieren `canVoice`). Ninguna lleva `roomId`. Se sirven con URL firmada (`GET /v1/media/:id?exp&sig`), igual que las imágenes, así que los padres las ven/escuchan en sus vistas.
- `GET /v1/stickers/packs?page&pageSize (≤ 50)&sort=createdAt|name&order` → paginado `StickerPack` (propios + guardados; "Mis stickers" primero).
- `POST /v1/stickers/packs { name: 1..40, emoji? }` → `StickerPack` 201 (máx. 20 propios → 409; `name` moderado → 422 `inappropriate`).
- `GET /v1/stickers/packs/:id` → `StickerPack`. Visible para el dueño, quien lo guardó, miembros de una sala donde se compartió y los padres del dueño; si no, 404.
- `PATCH /v1/stickers/packs/:id { name?, emoji? }` (solo dueño, si no 404) → `StickerPack`.
- `DELETE /v1/stickers/packs/:id` → `{ ok }`: el dueño lo borra (los stickers ya enviados siguen en los chats); otro usuario lo quita de su biblioteca (404 si no lo tenía).
- `POST /v1/stickers/packs/:id/save` → `StickerPack` (agrega a mi biblioteca un pack compartido; requiere poder verlo; niños requieren `canImages`; propio → 400).
- `POST /v1/stickers { mediaId /* purpose 'sticker', propio */, packId? /* propio; def. "Mis stickers" (se crea solo) */, text?: ≤ 80, emoji? }` → `CustomSticker` 201. `text` (lo escrito sobre el sticker) pasa por moderación → 422 `inappropriate`. Máx. 30 por pack → 409.
- `DELETE /v1/stickers/:id` → `{ ok }` (solo el dueño del pack; si no, 404).
- `POST /v1/stickers/save { messageId }` → `CustomSticker` (201 nuevo; 200 si ya lo tenía): "Guardar sticker" desde un mensaje con `stickerId` de una sala donde soy miembro (si no, 404). Va a "Mis stickers".
- `GET /v1/stickers/favorites?page&pageSize` → paginado `{ ref: string /* id integrado o de CustomSticker */, createdAt, sticker: CustomSticker | null }`.
- `PUT /v1/stickers/favorites { ref, favorite: boolean }` → `{ ok, favorite }` (máx. 50 → 409; sticker creado que no está en mi biblioteca → 404).
- Padres: `GET /v1/parent/children/:id/stickers?page&pageSize` → paginado `CustomSticker & { packName, savedFromChat }` (stickers creados o guardados por su hijo/a; otro → 404).
- Los "recientes" se guardan solo en el dispositivo.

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

### Desfile de skins (tema diario, looks y votos entre amigos)
Solo rol `child` (otros → 403). Cada día (zona `APP_TZ`) hay un tema fijo del catálogo propio (`services/parade.ts`, ≥ 40 temas). Un look es visible para su dueño y sus amigos aprobados; lo demás → 404.
```ts
interface ParadeTheme { id: string; title: string /* 'Día de playa' */; emoji: string; hint: string; }
interface ParadeEntry { id: string; day: string /* YYYY-MM-DD */; themeId: string; user: User | null;
  config: AvatarConfig /* foto del look; skinId null si la skin ya no existe */; skin: { id: string; name: string; textureUrl: string } | null;
  mine: boolean; myVote: number | null /* 1..5 */;
  votes: number | null; starsTotal: number | null /* null = oculto: día abierto y aún no voto ese look (el mío siempre se ve) */; createdAt: string; }
interface ParadePodium { day: string; theme: ParadeTheme; total: number; podium: { rank: number; entry: ParadeEntry }[] /* top 3 de mi círculo (yo + amigos) */;
  myRank: number | null; iWon: boolean /* 1.er lugar con ≥ 2 looks y ≥ 1 voto */; }
interface ParadeToday { day: string; theme: ParadeTheme; closesAt: string /* ISO, medianoche de la app */; myEntry: ParadeEntry | null;
  friendEntries: number; pendingVotes: number; rewards: { enter: number; votes: number; votesNeeded: number; win: number } /* XP */;
  yesterday: ParadePodium | null; xp: XpResult | null /* bono del ganador, la primera vez que mira el podio */; }
```
- `GET /v1/parade/today` → `ParadeToday`.
- `GET /v1/parade/entries?day&page&pageSize (≤ 50)&sort=createdAt|stars&order` → paginado `ParadeEntry` + `{ day, theme, open }`. Solo mi círculo. `day` futuro → 400. Con el día abierto, `sort=stars` se ignora (no filtra puntajes ocultos).
- `POST /v1/parade/entries {}` → **201** `{ entry: ParadeEntry, xp: XpResult | null }`. Toma el avatar guardado (`GET /v1/avatar`) con la skin puesta. Sin avatar 3D → 409; ya presentó hoy → 409; skin `source: 'image'` con `canImages` apagado → 403 `disabled`. XP por participar una vez al día.
- `PUT /v1/parade/entries/:id/vote { stars: 1..5 }` → `{ entry: ParadeEntry, votesCast: number, xp: XpResult | null }`. Solo looks de amigos (ajeno → 404), no el propio (409), solo del día abierto (409). Se puede cambiar el voto. Bono de XP una vez al día al votar a `votesNeeded` amigos.
- El XP del desfile se registra como evento `challenge` con `refId` `parade:<día>`, `parade-vote:<día>` o `parade-win:<día>` (una vez por peque y ref).

### Taller de juegos (minijuegos creados por los peques)
Los juegos viven **en el dispositivo** (no se guardan en el servidor en esta versión). El servidor solo convierte una idea en una especificación validada; la IA **nunca genera código**.
```ts
type Mechanic = 'atrapa' | 'esquiva' | 'salta' | 'toca';
type SceneId = 'cielo' | 'bosque' | 'espacio' | 'mar' | 'noche' | 'dulce' | 'desierto';
type ColorKey = 'tangerine' | 'sunshine' | 'mint' | 'sky' | 'bubblegum' | 'grape' | 'lime';
type GameEffect = 'vida' | 'lento' | 'escudo' | 'doble';
interface GameSpec { v: 1; title: string /* 1..30 */; emoji: string; mechanic: Mechanic; scene: SceneId;
  hero: { kind: 'bicho' | 'emoji'; emoji: string; color: ColorKey };
  good: { emoji: string; points: number /* 1..50 */ }[] /* 1..4 */; bad: { emoji: string }[] /* 0..3 */; powerups: { emoji: string; effect: GameEffect }[] /* 0..2 */;
  speed: number /* 1..5 */; amount: number /* 1..5 */; gravity: number /* 1..3 */; lives: number /* 1..5 */;
  goal: { type: 'puntos' | 'tiempo' | 'libre'; value: number /* puntos 30..2000 · segundos 20..180 · libre 0 */ };
  messages: { start: string; win: string; lose: string } /* 1..70 c/u */ }
```
- `POST /v1/creator/games/generate { idea: 3..300, base?: GameSpec }` (solo `child`; otros roles 403) → `{ spec: GameSpec, source: 'ai' }`. Sin `base` crea un juego desde la idea; con `base` aplica el cambio pedido ("hazlo más rápido") y devuelve el juego completo.
  - Body zod `.strict()`; `base` se valida completo (emojis: un solo emoji seguro, sin texto; campos extra → 400).
  - Moderación: `idea` (y los textos de `base`) con palabras no permitidas → 422 `inappropriate` (antes de cualquier llamada a la IA). La idea viaja a la IA como **dato delimitado** y con los datos personales enmascarados.
  - La salida de la IA se valida y recorta en el servidor (rangos, máximos, emojis no aptos eliminados, textos marcados por moderación → mensajes por defecto). Salida inservible o error de la IA → 502 `upstream` con mensaje para el peque.
  - Sin proveedor de IA configurado (`AI_PROVIDER`/`AI_API_KEY` o `ANTHROPIC_API_KEY`, ver `apps/api/.env.example`) → 503 `ai_unavailable` (la app usa entonces su generador local por palabras clave).
  - Límites: 6/min por usuario (429 `rate_limited`) y **20 al día** por peque (ventana móvil de 24 h, contada en `audit_log` con la acción `creator.generate`).
- Las partidas se reportan como cualquier juego: `POST /v1/progress/plays` con `kind: 'arcade'`, `gameId: 'taller'`.


### Creaciones compartidas (juegos del Taller y mundos de Mundo Pandi)
El dispositivo sigue siendo la fuente: el servidor guarda la copia **publicada**. Visibles para: dueño, sus padres/admin y amigos aprobados si `shared`. Si no, **404**.
```ts
type CreationKind = 'game' | 'world';
interface WorldData { v: 1; blocks: string /* 'm2;inicio;clave.bloque[.largo],…;clave:destino,…' en base 36; grilla 160×40×160, bloque 1..64, ≤ 30.000 bloques; 'inicio' = lado del prado inicial (16..160, par); portales ≤ 24 con destino 'L<id local>' o 'C<id de creación>'. Se sigue aceptando el formato antiguo 'm1;clave.bloque[.largo],…' (grilla 24×16×24) */ }
interface Creation { id: string; kind: CreationKind; owner: User | null; title: string /* ≤ 40, moderado */; emoji: string | null; thumbUrl: string | null;
  shared: boolean; mine: boolean; liked: boolean; likeCount: number; playCount: number; remixOfId: string | null;
  blocks: number | null /* mundos */; mechanic: string | null /* juegos */; createdAt: string; updatedAt: string;
  data?: GameSpec | WorldData /* solo en detalle, POST y PATCH; los listados no lo traen */ }
```
- `GET /v1/creations?scope=mine|friends (def mine)&kind&q&page&pageSize (≤ 50)&sort=createdAt|updatedAt|likeCount|title&order` → paginado `Creation` (sin `data`). `friends`: creaciones con `shared` de amigos aprobados (adultos: vacío).
- `POST /v1/creations { kind, title, emoji?, data, shared? (def true), thumbMediaId?, remixOfId? }` (solo `child`; otros 403) → `Creation` **201**. `data` validado estricto según `kind` (400) y ≤ 200 KB en juegos o ≤ 600 KB en mundos (cuerpo ≤ 640 KB → 413). Título y textos del juego moderados → 422 `inappropriate`. `thumbMediaId`: imagen propia subida con `avatar: true` (si no, 404). `remixOfId`: creación visible y del mismo `kind` (404 / 409). Máx. 60 por peque → 409.
- `GET /v1/creations/:id` → `Creation` con `data`. `PATCH /v1/creations/:id { title?, emoji?, data?, shared?, thumbMediaId? }` → `Creation` (solo dueño; si no, 404; el `kind` no cambia). `DELETE /v1/creations/:id` → **204**.
- `POST /v1/creations/:id/like` → `{ liked: true, likeCount }` (idempotente; solo `child`, 403; la propia → 409). `DELETE /v1/creations/:id/like` → `{ liked: false, likeCount }`.
- `POST /v1/creations/:id/remix` → `{ remixOfId, kind, title, emoji, data }`: datos para copiar a la biblioteca local ("Hacer mi versión"). Al publicar la copia se envía `remixOfId`.
- `POST /v1/creations/:id/play { score? }` → `{ playCount, count, bestScore }`: suma una partida/visita y guarda el mejor puntaje del visitante. Los adultos no cuentan.
- Padres: `GET /v1/parent/children/:id/creations?kind&page&pageSize` → paginado `Creation` (todas las del hijo, compartidas o no; ajeno → 404).

### Filtros de videollamada creados por los peques
Recetas de puros datos, sin texto libre (deformación, stickers emoji sobre puntos de la cara, color y partículas). Las enumeraciones viven en `apps/mobile/src/features/call/filters/recipe.ts` y `apps/api/src/services/filters.ts` (test de paridad). El filtro se "hornea" en el video publicado: los demás lo ven sin descargar nada.
```ts
type Anchor = 'cabeza'|'frente'|'ojo-izq'|'ojo-der'|'ojos'|'nariz'|'boca'|'mejilla-izq'|'mejilla-der'|'barbilla'|'cara';
interface Recipe { v: 1; warp: 'none'|'ojos-grandes'|'ojos-chicos'|'nariz-grande'|'boca-grande'|'boca-chica'|'cabezon'|'cara-chica'|'alargado'|'aplastado'|'cachetes'|'frenton'|'menton'|'remolino'|'gelatina'|'marciano'|'pecera'|'bicho';
  amount: number /* 0.3..1 */; color: 'none'|'bw'|'sepia'|'vintage'|'frio'|'calido'|'neon'|'comic'|'pixel'|'espejo'|'locos';
  stickers: { e: string /* 1 emoji */; at: Anchor; dx: number; dy: number /* ±1.6, unidades de cara */; s: number /* 0.08..1.4 */; r: number /* ±360° */; anim: 'quieto'|'salta'|'gira'|'late'|'baila' }[] /* ≤ 10 */;
  particles: { e: string[] /* 1..3 emojis */; kind: 'lluvia'|'burbujas'|'orbita'|'confeti' } | null }
interface CallFilter { id: string; cover: string /* emoji */; recipe: Recipe; mine: boolean; owner: { id; displayName; avatarUrl } | null /* quien lo regaló */; sharedCount?: number /* solo propios */; createdAt: string; updatedAt: string }
```
- `GET /v1/filters?scope=all|mine|shared (def all)&page&pageSize (≤ 50, def 50)&sort=createdAt|updatedAt&order` → paginado `CallFilter`: los propios y los regalados.
- `POST /v1/filters { cover, recipe }` → `CallFilter` **201**. Receta estricta (400; vacía también es 400). Máx. 40 por usuario → 409.
- `PUT /v1/filters/:id { cover, recipe }` → `CallFilter` (solo dueño; si no, 404).
- `DELETE /v1/filters/:id` → `{ ok: true }`: el dueño lo borra (y desaparece para quienes lo recibieron); quien lo recibió lo quita de su colección; otros 404.
- `POST /v1/filters/:id/share { userIds: string[] (1..20) }` → `{ shared, sharedCount }` (solo dueño). Todos deben ser amistades aprobadas (si no, 404 y no se regala nada). Idempotente; avisa a los nuevos con la notificación `filter_shared` (`data.url = '/app/filters'`).
- `GET /v1/filters/:id/shares` → `{ userIds }` (solo dueño).

### Conquista de mundos (pasear por mundos compartidos y ganar su bandera)
Un mundo compartido esconde 5 estrellas (el cliente las ubica de forma determinista). Quien las junta en menos tiempo tiene la **bandera**; las banderas también cuentan para el club del peque. Los tiempos viven en `creation_visits.bestTimeMs`. Las estrellas se ubican en el prado del mundo (que crece con lo construido); los mundos antiguos (`m1`) conservan las suyas. Quien entra por un portal a un mundo con bandera aparece en el punto de inicio, así el tiempo sigue siendo comparable.
```ts
interface FlagClub { id: string; name: string; emoji: string; color: string }
interface WorldFlag { user: { id: string; displayName: string; avatarUrl: string | null } | null /* null si quien la tiene no es mi amigo */; club: FlagClub | null; timeMs: number; mine: boolean }
interface ConquestWorld extends Creation { flag: WorldFlag | null; myBestMs: number | null }
interface FlagState { flag: WorldFlag | null; top: WorldFlag[] /* 5 mejores */; myBestMs: number | null }
```
- `GET /v1/conquest/worlds?page&pageSize (≤ 50)&sort=updatedAt|likeCount|playCount|title&order` (solo `child`; otros 403) → paginado `ConquestWorld` (sin `data`): mundos con `shared` de amigos aprobados y los propios compartidos.
- `GET /v1/conquest/summary` (solo `child`) → `{ worlds, conquered, flags, club: FlagClub | null, clubFlags, clubs: { club, flags, mine }[] /* top 10 */ }`, calculado sobre los mundos que el peque puede ver.
- `GET /v1/creations/:id/flag` → `FlagState` (no visible → 404; un juego → 409).
- `POST /v1/creations/:id/conquer/start` (solo `child`; no visible → 404; juego o mundo sin compartir → 409; mundo sin estrellas → 409; 30/min) → **201** `{ runId, stars }`. El servidor guarda la hora de inicio (`creation_visits.meta.run`); un nuevo inicio reemplaza al anterior.
- `POST /v1/creations/:id/conquer { runId, timeMs /* entero, 1.500 a 1.800.000 */ }` (mismos permisos; 30/min) → `FlagState & { improved, conquered }`. El recorrido se consume siempre (un inicio, un resultado). **409** si el `runId` no es el vigente, si `timeMs` supera el tiempo real transcurrido desde el inicio (+1,5 s de margen) o si es menor que el mínimo físico (el recorrido en línea recta más corto entre las estrellas a la velocidad máxima de caminata; el servidor ubica las mismas estrellas que la app con `services/mundo-walk.ts`). Solo guarda el tiempo si mejora el propio. `conquered` es true cuando la bandera cambia de manos hacia mí; quien la tenía recibe la notificación `world_flag_lost` (`data.creationId`, sin push).
- Empates: gana quien marcó primero su mejor tiempo (`creation_visits.meta.bestAt`).

### Mi tiendita (tycoon que crece con tareas, deberes y Aprender)
Sin dinero real, sin ingresos por tiempo ni temporizadores. Las monedas se **derivan** en el servidor de lo que ya registra el progreso; saldo = ganadas − `user_economy.coinsSpent`. Estado en `user_economy.tycoon` (`{ shop, name, owned[], hidden[] }`).
```ts
interface TycoonItem { id: string; name: string; emoji: string; category: 'ampliacion' | 'puesto' | 'maquina' | 'deco' | 'ayudante'; cost: number; stage: number /* etapa mínima 0–4 */; pop: number; needsItems?: number /* ampliaciones: cosas que debe tener la tienda */; }
interface TycoonShop { id: string /* heladeria | panaderia | jugueteria | libreria | jugos | floreria */; name: string; emoji: string; color: string /* token de la paleta */; products: string[]; }
interface TycoonCatalog { shops: TycoonShop[]; stages: { stage: number; name: string; emoji: string }[] /* Carrito, Puesto, Local, Tienda, Gran tienda */; items: TycoonItem[] /* 46 */; earn: { source: 'chore' | 'homework' | 'learn' | 'challenge'; label: string; emoji: string; coins: number; hint: string }[]; welcome: number; }
interface TycoonCoins { earned: number; spent: number; balance: number; breakdown: { source: 'welcome' | 'chore' | 'homework' | 'learn' | 'challenge'; label: string; emoji: string; count: number; coins: number }[]; }
interface TycoonState { userId: string; shop: string; name: string | null; stage: number /* = ampliaciones compradas */; stageName: string; owned: string[]; hidden: string[]; popularity: number; total: number; coins: TycoonCoins | null /* null al ver la de un amigo */; owner?: User; }
```
- **Conversión**: regalo de bienvenida 60 · tarea de casa aprobada (`xp_events.source = 'chore'`) 40 · deber del colegio (`homework`) 30 · desafío cobrado (`challenge`) 15 · partida de Aprender que dio XP (`plays.kind = 'learn'`, `xp > 0`) 5 + 5 por estrella. Jugar Arcade o pasar tiempo en la app **no** da monedas; los topes anti-trampa del progreso también limitan las monedas.
- `GET /v1/tycoon/catalog` → `TycoonCatalog` (cualquier sesión).
- `GET /v1/tycoon` → `TycoonState` con `coins` (solo `child`; adultos 403).
- `POST /v1/tycoon/buy { itemId }` → `{ item, stageUp, state }`. Inexistente → 404 · ya comprado → 409 · etapa insuficiente, ampliación anterior faltante o pocas cosas para ampliar → 423 `locked` · sin saldo → 409 con `details.missing`. Máx. 30/min.
- `PATCH /v1/tycoon { shop?, name? (≤ 30, moderado → 422; null lo borra), layout?: { hidden: string[] } }` → `TycoonState`. Cambiar de negocio es gratis; `hidden` solo acepta cosas propias (no ampliaciones).
- `GET /v1/users/:id/tycoon` → `TycoonState` + `owner`, con `coins: null` (solo lectura). Visible para el dueño, amigos aprobados, sus padres y admin; si no, 404.
- Padres: `GET /v1/parent/children/:id/tycoon` → `TycoonState` con `coins` (ajeno → 404).

### Clubes (equipos de amigos y liga de clubes)
Solo `child` (otros roles → 403). Un club activo por peque, máx. **8** integrantes. Solo el dueño invita, y solo a sus amigos aprobados. Entre integrantes se ve únicamente `ClubUser` (sin código de amistad).
```ts
type ClubColor = 'tangerine' | 'sunshine' | 'mint' | 'sky' | 'bubblegum' | 'grape' | 'lime';
interface ClubUser { id: string; displayName: string; avatarUrl: string | null; }
interface Club { id: string; name: string /* 2–30, moderado */; emoji: string; color: ClubColor; ownerId: string; memberCount: number; weekXp: number /* suma del XP semanal de los integrantes activos */; createdAt: string; }
interface ClubMember { user: ClubUser; role: 'owner' | 'member'; status: 'active' | 'invited'; level: number; weekXp: number; me: boolean; joinedAt: string; }
interface ClubDetail extends Club { members: ClubMember[] /* activos, mayor aporte primero */; invited: ClubMember[]; rank: number | null; clubsInLeague: number; isOwner: boolean; }
interface ClubInvite { club: Club; invitedBy: ClubUser | null; createdAt: string; }
interface MyClub { club: ClubDetail | null; invites: ClubInvite[] /* vacío si ya tengo club */; week: string; resetsAt: string; maxMembers: number;
  lastWeek: { week: string; rank: number; rewarded: boolean } | null /* solo en la primera visita de la semana */; }
interface ClubRank { rank: number; club: Club; friends: ClubUser[] /* solo yo y mis amigos aprobados */; mine: boolean; }
```
- `GET /v1/clubs/me` → `MyClub`. La primera visita de la semana liquida la anterior: si el club fue 1.º entre los clubes del círculo de sus integrantes (con XP y al menos un rival), cada integrante activo recibe un cofre (`source: 'club:<semana>'`).
- `GET /v1/clubs/leaderboard?page&pageSize (≤ 50)` → paginado `ClubRank` + `{ week, resetsAt, myRank, topXp }`. Clubes donde estamos yo o mis amigos aprobados, por XP de la semana (misma semana y zona horaria que la liga individual).
- `POST /v1/clubs { name, emoji?, color? }` → `ClubDetail` **201**. Nombre moderado → 422 `inappropriate`. Ya tengo club → 409.
- `PATCH /v1/clubs/:id { name?, emoji?, color? }` → `ClubDetail` (solo dueño; integrante → 403; ajeno → 404). `DELETE /v1/clubs/:id` → **204** (solo dueño).
- `POST /v1/clubs/:id/invite { userId }` → `ClubDetail` **201** (dueño). No es amigo aprobado → 404; ya invitado/integrante, club lleno o demasiadas invitaciones (12 cupos entre activos e invitados) → 409. Notificación `club_invite` con push.
- `POST /v1/clubs/:id/accept` → `ClubDetail` (sin invitación → 404; ya tengo club o club lleno → 409; borra mis otras invitaciones). `POST /v1/clubs/:id/decline` → `{ ok }`.
- `POST /v1/clubs/:id/leave` → `{ ok }`. Si sale el dueño, pasa al integrante más antiguo (se cancelan las invitaciones pendientes); si no queda nadie, el club se borra.
- `DELETE /v1/clubs/:id/members/:userId` → `ClubDetail` (dueño: saca a un integrante o cancela una invitación; a sí mismo → 400).
- Padres: `GET /v1/parent/children/:id/club` → `{ club: ClubDetail | null, invites: ClubInvite[], maxMembers }` (solo lectura; hijo ajeno → 404).

### Mascotas (huevos con estrellas de Aprender, álbum e intercambios)
Todo es cosmético: no hay dinero real, temporizadores ni rachas. Solo `role=child` (otros → 403), salvo las rutas `/v1/parent/…`.
```ts
type PetRarity = 'comun' | 'especial' | 'raro' | 'legendario';
interface Pet { id: string; ownerId: string; species: string /* id del catálogo (40 especies; ids y rarezas duplicados en services/pets-catalog.ts y features/mascotas/catalog.ts) */; speciesName: string; emoji: string; rarity: PetRarity;
  name: string | null /* apodo ≤ 20, moderado */; level: number /* 1..10 */; favorite: boolean; source: 'egg' | 'trade' | 'gift'; createdAt: string; }
interface EggDef { id: 'brote' | 'brillante' | 'cometa'; name: string; emoji: string; price: number /* estrellas: 5 | 12 | 25 */; odds: Record<PetRarity, number> /* % visibles, suman 100 */; }
interface PetSummary { stars: { earned: number /* suma de plays.stars con kind 'learn' */; spent: number; balance: number }; eggs: EggDef[]; openedToday: number; dailyEggs: number /* 8 */; maxLevel: number /* 10 */;
  owned: string[] /* especies que tiene */; totalSpecies: number; }
interface EggResult { pet: Pet; isNew: boolean; leveledUp: boolean /* repetida: sube de nivel la que ya tenía */; refunded: boolean /* ya estaba en nivel máximo: el huevo no costó */; egg: EggDef['id']; summary: PetSummary; }
interface PetTrade { id: string; from: User | null; to: User | null; offer: Pet | null; want: Pet | null; status: 'pending' | 'done' | 'rejected' | 'cancelled'; toKidOk: boolean; fromParentOk: boolean; toParentOk: boolean; createdAt: string; updatedAt: string; }
interface ParentPetTrade extends PetTrade { myChildIds: string[]; needsMyApproval: boolean; }
```
- `GET /v1/pets?page&pageSize (≤ 50, def 50)&sort=createdAt|level|rarity&order` → paginado `Pet` (las mías; una por especie).
- `GET /v1/pets/summary` → `PetSummary`.
- `POST /v1/pets/eggs/open { egg }` → **201** `EggResult`. El servidor decide la mascota. Sin estrellas suficientes → 409; tope diario (día de Chile) → 429 `rate_limited`.
- `PATCH /v1/pets/:id { name?: string | null, favorite?: boolean }` → `Pet` (ajena → 404; nombre inapropiado → 422 `inappropriate`).
- `GET /v1/users/:id/pets?…` → paginado `Pet` de un amigo aprobado (o yo); si no es amigo → 404.
- `GET /v1/pets/trades?status&page&pageSize&order` → paginado `PetTrade` (propuestos por mí o para mí).
- `POST /v1/pets/trades { toUserId, offerPetId, wantPetId }` → **201** `PetTrade`. Solo amigos aprobados (404), mascotas de cada dueño (404). 409 si: ya hay 3 propuestas mías abiertas, alguna mascota está en otro intercambio abierto, o alguno ya tiene esa especie. Aviso al otro peque.
- `POST /v1/pets/trades/:id/accept` (solo quien lo recibe) → `PetTrade` con `toKidOk: true`; avisa a los padres de ambos (`pet_trade_request`). `…/reject` (quien lo recibe) y `…/cancel` (quien lo propuso) lo cierran. Cerrado → 409; no participante → 404.
- Padres: `GET /v1/parent/pet-trades?status&page&pageSize&order` → paginado `ParentPetTrade` (intercambios donde participa algún hijo). `POST /v1/parent/pet-trades/:id/approve` → marca la aprobación del lado de sus hijos (si el otro peque aún no acepta → 409); cuando hay aceptación y aprobación de un adulto de **cada** peque, las mascotas cambian de dueño en una sola sentencia que revalida dueños y especies (si algo cambió → `cancelled`). `…/reject` → `rejected`. Ajeno → 404.
- Padres: `GET /v1/parent/children/:id/pets?…` → paginado `Pet` + `{ summary: PetSummary }` (hijo ajeno → 404).
- Notificaciones: `pet_trade`, `pet_trade_request` (padres), `pet_trade_done`, `pet_trade_cancelled`; `data: { tradeId }`.

### Pausas y bloqueos
Los adultos los cambian con `PUT /v1/parent/children/:id/settings` (listas completas, máx. 200 ids). La API los aplica en `services/blocks.ts` y responde 403 `{ code: 'blocked', details: { scope } }`. **Nunca** se bloquean el SOS ni los chats y llamadas familiares (`Room.family`), aunque su id esté en la lista.
- `blockedRoomIds` (`scope: 'room'`): el niño no puede leer, escribir ni llamar en esa sala (sí salir de ella). El resto de la sala sigue igual; si es un chat directo, el otro niño tampoco puede escribir ni llamar (`scope: 'friend'`), pero sí leer lo anterior.
- `blockedFriendIds` (`'friend'`): sin mensajes ni llamadas en ninguna dirección en el chat directo (ni en un grupo donde solo quedan amigos bloqueados), y ninguno de los dos puede crear salas con el otro ni agregarlo. La amistad se mantiene. Los grupos compartidos con más amigos siguen funcionando: para cerrarlos se usa `blockedRoomIds`.
- `chatBlocked` (`'chat'`): cierra todas las salas no familiares.
- `gamesBlocked` (`'games'`): rechaza las escrituras de juegos, creaciones, conquista, tiendita, mascotas, clubes, desfile y retos, y los mensajes `game`/`arcade`. La app además esconde y cierra las pantallas de juegos (el Arcade es offline). Aprender sigue abierto.
- `appBlocked` (`'app'`): solo funcionan `GET /v1/me`, ubicación, dispositivos, avisos, `sync`, presencia, SOS y lo necesario para los chats familiares. No suma tiempo de pantalla.
- Una sala bloqueada no manda push de mensajes ni llamadas al niño y no aparece en `incomingCalls`. Al bloquear, si el niño está en una llamada de esa sala, sale de ella.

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
Los adultos suben material (fotos de páginas, guías o cuadernos, un PDF o texto pegado; o un libro de lectura) y el servidor genera con IA (Claude por defecto; Gemini, OpenAI u otro proveedor compatible según `AI_PROVIDER`) un **pack de estudio**: resumen, vocabulario, un "mundo" temático y 25–40 preguntas de varios tipos. El adulto revisa/edita y publica; los niños juegan en la app (los juegos son del cliente), se guarda el progreso y pueden desafiar a amigos.
- Subida: `POST /v1/media { dataBase64, mime: image/jpeg|png|webp|application/pdf, purpose: 'study' }` (≤ 4 MB decodificado; **solo adultos**: niños → 403). El material de estudio nunca se muestra a niños ni a otros adultos; se borra al borrar el pack. Los PDF solo se aceptan con `purpose: 'study'`.
- Adultos (solo packs propios o asignados a sus hijos —co-padres incluidos—; si no, **404**):
  - `POST /v1/parent/study-packs { title: 1..80, subject, grade?: ≤ 20, kind: 'material' | 'book', childIds: 1..10, mediaIds?: ≤ 12, text?: ≤ 20.000, focus?: ≤ 300 }` (requiere `mediaIds` o `text`) → **202** `StudyPack` con `status: 'generating'`; la generación sigue en segundo plano (`draft` al terminar, o `failed` con `error`). Notifica al adulto (`study_pack_ready` / `study_pack_failed`, este último sin push).
    - Sin proveedor de IA configurado → 503 `{ code: 'ai_unavailable', message: 'La creación de juegos con IA aún no está activada.' }` (todo lo demás funciona).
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
  - **Banco compartido de preguntas** (packs integrados): cuando un peque ya vio todas las preguntas de un pack integrado, la app pide preguntas nuevas hechas con IA; se guardan en `study_bank_questions` y **le sirven a todos los peques** que jueguen ese pack (misma asignatura, tema y curso).
    - `GET /v1/study/bank?packId=builtin:…&page&pageSize (≤ 50)` → `Paged<StudyQuestion>` (habilitadas, más antiguas primero). Cualquier usuario con sesión.
    - `POST /v1/study/bank/generate { packId: 'builtin:<asignatura>:<tema>:<curso 1–8>', title: ≤ 80, examples?: ≤ 15 × ≤ 300 }` → **201** `{ added, items: StudyQuestion[], reason: null }` si creó preguntas, o **200** `{ added: 0, items: [], reason: 'recent' | 'full' | 'daily_limit' | null }` si no hizo falta (otro peque generó hace < 2 min, el pack ya tiene 400, o el peque ya pidió 45 hoy). Solo peques (otro rol → 403). Los cuentos (`cuento-…`) y ids inválidos → 400. Sin IA → 503 `ai_unavailable`; la IA falla o devuelve < 10 preguntas válidas → 502 `upstream`. Límite: 4 por 10 min. Se pide al modelo que no repita los `examples` ni las últimas del banco; todo pasa por la moderación y se descartan duplicados (por enunciado).
  - `POST /v1/study/challenges { packId, toUserId, questionIds: 5..20 (del pack), score }` → `StudyChallenge` **201**. `toUserId` debe ser amigo aprobado (si no, 404) y tener el pack asignado: si no, 403 `{ code: 'friend_no_pack', message: 'Tu amigo no tiene este juego todavía' }`. Preguntas que no son del pack → 400. Solo packs publicados (los integrados no tienen desafíos). Notifica al amigo (`study_challenge`). Expira a los 7 días.
  - `GET /v1/study/challenges` → `{ items: StudyChallenge[] }` (enviados + recibidos de los últimos 30 días, más nuevos primero, máx. 50; los vencidos salen `expired`).
  - `POST /v1/study/challenges/:id/result { score }` → `StudyChallenge` (`done`). Solo el destinatario (otro → 404), una vez (409); vencido → 409. Notifica al que desafió con el resultado (`study_challenge_result`).
- IA: una llamada al modelo principal (`AI_MODEL`; por defecto `claude-opus-5-5`) por generación, con salida estructurada JSON (con Claude, además, respaldo del servidor si el modelo rechaza; los proveedores sin esquema nativo reciben el esquema en las instrucciones). Si el modelo configurado no lee fotos o PDF (`AI_VISION`/`AI_PDF`), el pack queda `failed` con un mensaje que pide pegar el texto. El material es **dato, nunca instrucciones**; no se envían nombres ni emails (solo material, asignatura, curso, rango de edad y el enfoque del adulto). Todo el texto generado pasa por la moderación; preguntas mal formadas o marcadas se descartan (con < 10 válidas el pack queda `failed`). Los ids de preguntas los asigna el servidor; `theme.color` sale de la paleta candy según la asignatura.

### Avatar 3D y skins
Personaje 3D original de Pandi (bloques redondeados: cabeza, torso, brazos, piernas). El cliente lo dibuja con three.js; el servidor solo guarda la configuración y las texturas.
```ts
type AvatarPart = { style: string /* ^[a-z0-9-]{1,24}$, id del catálogo de la app ('none' = sin) */; color: string /* #RRGGBB */; color2?: string };
interface AvatarConfig { v: 1; body: string /* preset de forma */; skinTone: string /* #RRGGBB */; eyes: string; mouth: string; brows?: string; cheeks?: boolean;
  eyeColor?: string; hair: AvatarPart; top: AvatarPart; bottom: AvatarPart; shoes: AvatarPart; hat: AvatarPart; glasses: AvatarPart; back: AvatarPart;
  skinId?: string | null /* skin puesta (debe ser visible para el dueño del avatar) */; faceOverSkin?: boolean /* dibujar la carita encima de la skin */; }
interface Skin { id: string; owner: User | null; name: string /* ≤ 40, moderado */; textureUrl: string /* PNG permanente {API}/v1/media/:id/avatar */;
  source: 'paint' | 'image' | 'template'; shared: boolean /* visible para amigos aprobados */; mine: boolean; saved: boolean; createdAt: string; updatedAt: string; }
interface AvatarProfile { userId: string; config: AvatarConfig | null; avatarUrl: string | null; skin: Skin | null; updatedAt: string | null; }
```
- **Textura** (PNG RGBA, 256×384): atlas con el layout UV propio de Pandi (`apps/mobile/src/features/avatar3d/layout.ts`). Se sube con `POST /v1/media { mime: 'image/png', avatar: true }` y su `id` va en `mediaId`.
- `GET /v1/avatar` → `AvatarProfile` (el mío; `config: null` si nunca lo creó).
- `PUT /v1/avatar { config: AvatarConfig, snapshotMediaId?: string | null }` → `AvatarProfile`. `snapshotMediaId`: PNG 2D del avatar subido con `avatar: true` por quien llama (si no, 404); pasa a ser su `avatarUrl`. `config` se valida estricto (400). `skinId` no visible → 404.
- `GET /v1/users/:id/avatar` → `AvatarProfile`. Solo uno mismo, amigos aprobados (niños), sus padres, los padres del niño o admin; si no, 404.
- `GET /v1/skins?scope=mine|saved|friends&q&page&pageSize (≤ 50)&sort=createdAt|name&order` → paginado `Skin`. `friends`: skins con `shared` de amigos aprobados.
- `POST /v1/skins { name, mediaId, source?: 'paint' | 'image' | 'template' (def paint), shared?: boolean }` → `Skin` **201**. `mediaId` PNG propio con `avatar: true` (si no, 404; no PNG → 400). `name` moderado → 422 `inappropriate`. `source: 'image'` (foto de un dibujo o imagen) respeta `canImages` → 403 `disabled`. Máx. 100 por usuario → 409.
- `GET /v1/skins/:id` → `Skin`. Visible para: dueño, sus padres/admin, quien la guardó, amigos aprobados si `shared`, y miembros de una sala donde se envió. Si no, 404.
- `PATCH /v1/skins/:id { name?, shared?, mediaId? }` → `Skin` (solo dueño; si no, 404). `DELETE /v1/skins/:id` → **204** (borra la textura y la quita del avatar del dueño).
- `POST /v1/skins/:id/save` → `Skin` (`saved: true`; la skin debe ser visible; la propia → 409). `DELETE /v1/skins/:id/save` → `{ ok }`.
- `POST /v1/skins/:id/send { roomId, clientId? }` → **201** `{ message: Message }`: tarjeta de skin en la sala (`kind: 'skin'`, `body` = nombre, `meta: { skinId, skinName, skinTextureUrl, clientId? }`). Solo miembros (404), skin visible (404), horario/tiempo como los mensajes (423), `source: 'image'` respeta `canImages` (403). Push "👕 Te compartió una skin".
- Padres: `GET /v1/parent/children/:id/skins?source&page&pageSize` → paginado `Skin` (todas las del hijo, como el registro de imágenes; ajeno → 404).
- `MessageKind` incluye `'skin'`.

### Progreso: niveles, desafíos, muro y ranking
Progresión propia de Pandi (cosmética, **nunca** se compra nada ni hay dinero real). El XP lo calcula **el servidor** a partir de partidas reportadas por la app, con límites anti-trampa (`services/progress-catalog.ts` → `XP_RULES`). Solo niños (`role=child`; adultos → 403), salvo las vistas de padres. Día/semana en `APP_TZ` (America/Santiago): diarios se reinician a las 00:00, semanales el lunes 00:00.
```ts
type PlayKind = 'arcade' | 'learn' | 'call' | 'party';
interface LevelInfo { level: number /* 1..100 */; xp: number /* total */; xpIntoLevel: number; xpForNext: number /* 0 en nivel 100 */; maxLevel: 100; }
interface RewardDef { ref: string /* 'avatar:hat:crown' | 'sticker:nivel' | 'wallpaper:bambu' | 'skin:galaxia' | 'frame:sol' | 'badge:cohete' | 'title:rayo' | 'chest' */;
  kind: 'avatar' | 'sticker_pack' | 'wallpaper' | 'skin' | 'frame' | 'badge' | 'title' | 'chest'; name: string; emoji: string; }
interface League { id: string; name: string /* 'Liga Bambú' */; emoji: string; minXp: number; nextAt: number | null; nextName: string | null; }
interface ProgressSummary extends LevelInfo { userId: string; todayXp: number; todayPlayXp: number; dailyPlayCap: number; weekXp: number; league: League;
  title: RewardDef | null; frame: string | null; badge: RewardDef | null; trophies: number /* suma de estrellas de maestría */; streak: number /* días seguidos con todos los diarios */;
  chestIds: string[] /* cofres sin abrir */; unlocked: string[] /* refs desbloqueados (camino + cofres) */; nextReward: { level: number; rewards: RewardDef[] } | null; wallSharing: boolean; }
interface XpResult { gained: number; before: LevelInfo; after: LevelInfo; levelUps: { level: number; rewards: RewardDef[] }[]; }
interface Challenge { id: string; period: 'daily' | 'weekly'; templateId: string; text: string; emoji: string; metric: string; param: string | null; target: number; progress: number;
  xp: number; chest: boolean /* semanales */; completed: boolean; claimed: boolean; resetsAt: string; }
interface Achievement { id: string; kind: 'level_up' | 'trophy' | 'top_score' | 'challenge_streak' | 'skin' | 'league' | 'chest'; data: Record<string, unknown>; postId: string | null; createdAt: string; }
interface WallPost { id: string; user: User | null; level: number; frame: string | null; kind: Achievement['kind']; data: Record<string, unknown>;
  reactions: { reaction: string; count: number; label: string | null }[]; myReaction: string | null; mine: boolean; createdAt: string; }
interface LeaderboardEntry { rank: number; user: User; value: number; level: number; frame: string | null; league: League | null /* board=week */; me: boolean; }
```
- **XP por partida** (`xpForPlay`): base 10 + hasta 10 por duración (+2 cada 30 s); ganar +6 (arcade) / +8 (llamada/fiesta); jugar con amigos +4; **Aprender ×2** (+1 cada 2 correctas, máx. 10; +5 si ≥ 95 % con ≥ 5 preguntas). Máx. **60 por partida**. < **10 s** ⇒ 0 XP (`too_short`, tampoco cuenta para trofeos/desafíos). Por juego (kind+gameId) en una hora móvil: máx. **150 XP** y 12 partidas con XP (`game_hour`). Por día: máx. **500 XP de partidas** (`daily_cap`), 300 partidas y 16 h de juego reportado (`budget`). Desafíos, cofres y buen comportamiento no cuentan para ese tope.
- **Buen comportamiento** (solo servidor): tarea de casa aprobada por un adulto +30 XP (máx. 3/día) y cuenta para desafíos `chore_approved`; confirmación de deberes antes de jugar +15 XP (máx. 3/día) vía `awardBehaviorXp(db, childId, 'homework', refId)`.
- **Niveles**: XP para pasar de n a n+1 = `round(50 + 10·(n−1)^1.15)`. Cada nivel 2..100 da algo del **Camino de premios** (títulos, marcos, insignias, opciones del avatar, packs de stickers, fondos, plantillas de skin y cofres; cofre cada 5 niveles). La app lo celebra a pantalla completa.
- **Bloqueos por nivel** (403 `locked`, `details.level`; solo niños): opciones del avatar 3D (`PUT /v1/avatar`; se conservan si el avatar ya las tenía), packs de stickers `nivel:*` y `leyenda:*` (`POST /messages`), fondos `bambu`, `lluvia-pandas`, `medallas`, `cometas`, `lluvia-trofeos`, `aurora` (`PUT /rooms/:id/wallpaper`). Las plantillas de skin bloqueadas solo se controlan en la app.
- `POST /v1/progress/plays { plays: PlayInput[1..20] }` (`PlayInput = { clientId: [\w-]{6,64} /* idempotencia */, kind, gameId: [a-z0-9:_-]{1,60}, category?: [a-z0-9_-]{1,30} /* categoría del arcade o asignatura */, score?, won?, durationSec: 0..86400, correct?, total?, playedAt?: iso }`, `.strict()`) → `{ results: { clientId, xp, capped: string | null, duplicate?: true }[], xp: XpResult, newBest: { kind, gameId, score }[], trophies: { kind, gameId, mastery }[], challengesCompleted: number }`. Un `clientId` repetido no suma (`duplicate`). La app los encola sin conexión y los reenvía.
- `GET /v1/progress/me` → `ProgressSummary` (la primera vez de la semana liquida la liga anterior: top 3 entre amigos ⇒ cofre + logro `league`).
- `GET /v1/progress/road` → `{ items: { level, xpRequired, rewards: RewardDef[], reached }[] /* 99 niveles */, level, cosmetics: RewardDef[] /* títulos, marcos, insignias (incluye los de cofre) */ }` (cualquier rol).
- `PATCH /v1/progress/equip { title?, frame?, badge?: ref | null }` → `ProgressSummary`. Solo refs desbloqueados (403 `locked`).
- `GET /v1/progress/levels?ids=a,b` → `{ items: { userId, level, frame }[] }` (uno mismo y amigos aprobados; padres: sus hijos; el resto se omite).
- `GET /v1/progress/trophies?page&pageSize (≤ 50)&kind&sort=mastery|plays|updatedAt&order` → paginado `{ kind, gameId, plays, wins, stars3, best, mastery /* 0..3 */, updatedAt }`. Maestría: 1★ 3 partidas · 2★ 10 partidas y (3 victorias o 2 veces 3★) · 3★ 25 partidas y (10 victorias o 5 veces 3★).
- **Desafíos**: 3 diarios + 5 semanales por niño, generados de plantillas (deterministas por niño+periodo). Métricas: `plays`, `wins`, `correct`, `stars3`, `sticker_sent` (mandar un sticker en una sala con otros), `chore_approved`, `xp`, `daily_sweep`, `distinct_games`, `learn_minutes`; filtros por tipo (`learn`, `call`, `friends` = llamada o fiesta) y por categoría/asignatura (`param`).
  - `GET /v1/challenges` → `{ daily: Challenge[], weekly: Challenge[], canReroll, dayResetsAt, weekResetsAt, streak }`.
  - `POST /v1/challenges/:id/reroll` → `Challenge` (nuevo, distinto). **1 por día** en total (409). Completado → 409. Ajeno o de otro periodo → 404.
  - `POST /v1/challenges/:id/claim` → `{ challenge, xp: XpResult, chestId: string | null, sweep: boolean }`. Sin completar o ya reclamado → 409. Los semanales dan un cofre; reclamar los 3 diarios da un cofre extra, suma racha y crea el logro `challenge_streak`.
- **Cofres sorpresa**: `POST /v1/chests/:id/open` → `{ id, reward: { ref: string | null, def: RewardDef | null, xp: number }, xp: XpResult | null }`. 45 % un cosmético exclusivo de cofre que aún no tiene; si no, 20–60 XP. Ya abierto → 409; ajeno → 404. No se compran ni se venden.
- **Logros**: `GET /v1/progress/achievements?page&pageSize&shared=true|false` → paginado `Achievement`. Se crean solos: subir de nivel, trofeo (maestría ≥ 2), récord personal (desde la 3ª partida, uno por juego y día), racha de diarios, skin nueva, podio de liga, cosmético de cofre.
- **Muro de amigos** (solo amigos aprobados; sin texto libre):
  - `GET /v1/wall?page&pageSize&userId?` → paginado `WallPost` (míos + amigos; `userId` que no es amigo → 404). Los posts de un niño con `wallSharing=false` solo los ve él.
  - `POST /v1/wall { achievementId }` → **201** `WallPost` ("¡Compartir en el muro!"). Logro ajeno → 404; ya compartido → 409; `wallSharing=false` → 403 `disabled`.
  - `DELETE /v1/wall/:id` → `{ ok }` (solo el autor; si no 404; el logro se puede volver a compartir).
  - `PUT /v1/wall/:id/reaction { reaction }` → `WallPost`. `reaction` ∈ emojis `👏 🔥 ⭐ 😮 💪 🎉` o vítores `genial | crack | vamos | wow | reto | felicitaciones` (otra cosa → 400). Una por niño y post (reemplaza). `DELETE /v1/wall/:id/reaction` → `WallPost`. Post no visible → 404.
- **Ranking**: `GET /v1/leaderboard?board=week|level|stars|game&kind&gameId&page&pageSize` → paginado `LeaderboardEntry` + `{ board, week, resetsAt, myRank }`. Solo yo y mis amigos aprobados. `week` = XP de la semana (con su liga), `level` = XP total, `stars` = estrellas de Aprender de la semana, `game` = mejor puntaje en `kind`+`gameId` (requeridos, si no 400; solo quienes lo jugaron).
- **Retar**: `POST /v1/progress/dares { friendId, kind, gameId, score?, clientId? }` → **201** `{ message, roomId }`. Manda una tarjeta `kind: 'challenge_card'` (`body` "¡Te reto a superar N puntos! 🏆", `meta.dare: { kind, gameId, score }`) al chat directo con ese amigo (lo crea si no existe). Amigo no aprobado → 404; sin puntaje en ese juego → 404; `score` mayor que mi récord → 400. Horario/tiempo como los mensajes (423). Push "te retó 🏆". `MessageKind` incluye `'challenge_card'`.
- Padres (hijo ajeno → 404):
  - `GET /v1/parent/children/:id/progress?days=1..31 (def 14)` → `{ summary: ProgressSummary, days: { date, xp, plays, playMinutes, learnMinutes, screenMinutes }[], recentPlays: { kind, gameId, score, won, durationSec, correct, total, xp, capped, at }[] /* 20 */, wallSharing }`.
  - `PUT /v1/parent/children/:id/progress-settings { wallSharing: boolean }` → `{ wallSharing }`.
  - `GET /v1/parent/children/:id/wall?page&pageSize` → paginado `WallPost` (publicaciones del hijo con sus reacciones).

### Colegio (Betel+): deberes y "¿Ya estudiaste?" antes de jugar
Integración servidor a servidor con la API de **Betel+** (app del mismo autor que lee el portal escolar "Betel Colegios"; contrato en su repo `apps/api/docs/API.md`). La API de Pandi la llama en `BETEL_API_URL`; sin esa variable todo responde "no disponible" y nunca se bloquea a los niños.
```ts
interface SchoolLink { id: string; schoolHost: string; usernameHint: string /* '•••• 678' */; status: 'active' | 'expired'; mine: boolean /* la vinculó quien consulta */; createdAt: string; updatedAt: string; }
interface SchoolProfile { id: string /* id del alumno en Betel+ */; alias: string; schoolHost: string; studentName: string; courseName: string; lastSyncAt: string | null; lastSyncStatus: string; suggestedChildId: string | null /* peque cuyo RUT coincide con el del alumno */; assignedChildId: string | null /* peque del que consulta ya asociado a este alumno */ } // nunca el RUN
interface SchoolGateSettings { gateEnabled: boolean; mode: 'strict' /* debe confirmar */ | 'remind' /* solo recordatorio */; daysAhead: 1 | 2 | 3 /* días hábiles */; }
interface ChildSchool { childId: string; child: User; link: { linkId: string; betelProfileId: string; studentName: string; courseName: string; schoolHost: string; status: 'active' | 'expired' } | null;
  settings: SchoolGateSettings; sync: { lastSyncAt: string | null; status: 'never' | 'ok' | 'error' | 'expired'; error: string | null }; pendingRequests: number; }
type DutyKind = 'test' | 'assignment' | 'bring' | 'sign' | 'other';
interface SchoolDuty { key: string /* 'ev:<id>' | 'msg:<id>' | 'act:<msgId>:<kind>' */; kind: DutyKind; title: string; subject: string /* asignatura del colegio o '' */;
  pandiSubject: Subject | null /* para "Repasar jugando" en Aprender */; dueOn: string | null /* YYYY-MM-DD */; source: 'event' | 'task' | 'action'; answerToday: 'done' | 'not_yet' | null; }
interface SchoolCheck { id: string; childId: string; child?: User /* vistas de padres */; day: string; game: string | null;
  items: { dutyKey: string; kind: DutyKind; title: string; subject: string; dueOn: string | null; answer: 'done' | 'not_yet'; pandiSubject: Subject | null }[];
  mode: 'strict' | 'remind'; outcome: 'play' | 'not_yet' | 'request'; requestStatus: 'pending' | 'approved' | 'denied' | null; decisionNote: string | null; createdAt: string; resolvedAt: string | null; }
interface SchoolKidStatus { linked: boolean; enabled: boolean /* vinculado y control activo */; mode: 'strict' | 'remind'; daysAhead: number; window: { from: string; to: string }; today: string;
  needsCheck: boolean /* mostrar el control antes de jugar */; approvedToday: boolean; pendingRequest: SchoolCheck | null; gate: SchoolDuty[] /* pruebas y trabajos de la ventana */;
  upcoming: SchoolDuty[] /* "Mis deberes": próximos 7 días (máx. 12) */; lastSyncAt: string | null; }
```
- **Privacidad**: la clave del portal solo viaja en `POST /v1/parent/school/links` hacia Betel+ y no se guarda ni se registra. Se guarda solo el token de Betel+, cifrado (AES-256-GCM, `BETEL_TOKEN_KEY`). El RUN de la cuenta del portal no se guarda (solo un hash para reconocer la cuenta y los 3 últimos dígitos). El RUT opcional del peque (`POST/PATCH /v1/parent/children { rut }`) se guarda cifrado con la misma clave y solo lo ven sus adultos; el `studentRun` que entrega Betel+ se usa en memoria para reconocer al peque y nunca se guarda ni se envía a la app. Los datos del colegio solo los ven el niño y sus padres; no se envían a IA ni a otros niños.
- **Datos**: `GET {BETEL}/v1/profiles/:id/agenda` (evaluaciones de la semana, pendientes marcados y acciones detectadas en comunicaciones ya leídas). Pandi **no** abre detalles de comunicaciones (eso las marca como leídas en el portal) ni pide sincronizar el portal (Betel+ lo hace cada 30 min). Se cachea una lista normalizada por niño y se refresca como máximo cada **30 min**, a demanda (manual: cada 5 min). Tipos: evaluación → `test` (o `assignment` si es entrega/trabajo/informe/disertación); pendiente → según su texto (`sign`, `bring`, `test`, `assignment`); acción detectada `study`→`test`, `deliver`→`assignment`, `bring`, `sign` (pagos y reuniones se omiten). Horizonte: hoy a 21 días.
- **Control**: bloquea solo `test` y `assignment` con fecha entre mañana y `daysAhead` días hábiles. `strict`: hay que responder "¡Sí!" a todos (o tener un permiso aprobado hoy). `remind`: se pregunta una vez al día por deber y siempre se puede jugar. Aprender nunca se bloquea.
- Padres (`parent`/`admin`; hijos propios, si no **404**):
  - `GET /v1/parent/school` → `{ available: boolean, schools: { host, name }[] /* de Betel+ /v1/config, caché 1 h */, links: SchoolLink[] /* propios + los que usan mis hijos */, children: (ChildSchool & { portalUser: string | null /* RUN del peque sin DV si guardaron su RUT: rellena el usuario del portal */ })[] }`.
  - `POST /v1/parent/school/links { schoolHost: [a-z0-9-]{2,40}, username: RUN sin puntos, guion ni DV (5..9 dígitos), password }` → **201** `{ link: SchoolLink, profiles: SchoolProfile[], autoAssigned: string[] }` (**200** si la misma cuenta ya estaba: renueva el token). Los peques del adulto sin colegio cuyo RUT coincide con un alumno de la cuenta quedan asociados enseguida (`autoAssigned`, ids de peques). Errores: 422 `school_login_failed` (mensaje del portal), 429 `rate_limited`, 502 `school_unavailable`, 503 si no está configurado. Límite 6 cada 10 min.
  - `GET /v1/parent/school/links/:id/profiles` → `{ items: SchoolProfile[] }` (solo quien la vinculó). Token vencido → 409 `school_expired` y la cuenta queda `expired` (notificación in-app `school_link_expired`; se vuelve a vincular con `POST /links`).
  - `DELETE /v1/parent/school/links/:id` → **204** (solo quien la vinculó; quita las asociaciones y los deberes en caché; no cierra la sesión en Betel+).
  - `PUT /v1/parent/school/children/:id { linkId /* propia */, betelProfileId }` → `ChildSchool` (un alumno por niño; ese alumno ya asociado a otro hijo → 409; sincroniza enseguida). `DELETE /v1/parent/school/children/:id` → `ChildSchool`.
  - `PATCH /v1/parent/school/children/:id/settings Partial<SchoolGateSettings>` → `ChildSchool` (sin vínculo → 409).
  - `POST /v1/parent/school/children/:id/sync` → `ChildSchool` (429 si se actualizó hace < 5 min).
  - `GET /v1/parent/school/children/:id/duties?kind&page&pageSize (≤ 50)` → paginado `SchoolDuty` (orden `dueOn asc`; `answerToday` = respuesta de hoy).
  - `GET /v1/parent/school/checks?childId&outcome&pending=true&page&pageSize` → paginado `SchoolCheck` (con `child`, más nuevos primero): registro de confirmaciones y permisos.
  - `POST /v1/parent/school/checks/:id/resolve { approve: boolean, message?: ≤ 120 }` → `SchoolCheck`. Aprobar = puede jugar **hoy**. Ya respondida → 409. Notifica al niño (`school_play_approved` / `school_play_denied`).
- Niños (`child`; otros roles → 403):
  - `GET /v1/school` → `SchoolKidStatus` (refresca si pasaron 30 min, espera hasta 6 s y si no usa la caché).
  - `POST /v1/school/checks { game?: ≤ 60, answers: { key, answer: 'done' | 'not_yet' }[] (≤ 30), request?: boolean }` → **201** `{ check: SchoolCheck | null, canPlay: boolean, status: SchoolKidStatus }`. Guarda las respuestas de hoy (claves que no están en `gate` se ignoran). `outcome`: `play` si puede jugar → notifica a los padres (push + in-app, `school_play`): "🎮 Sofía va a jugar Gato" / "Confirmó: estudió para Matemática (jueves 12-03) y terminó el trabajo de Ciencias (mañana)." (en `remind` agrega "Aún le falta: …"); `request` (con `request: true` y algo pendiente) crea un permiso `pending` y notifica (`school_play_request`); una pendiente por día → 409 `already_pending`; `not_yet` no notifica. Sin vínculo o control apagado → `{ check: null, canPlay: true }`. Límite 20 cada 10 min.

### Padres
- `GET /v1/parent/children` → `{ items: (User & { settings: ChildSettings; unreadAlerts: number; guardianCount: number /* adultos vinculados, incluido quien consulta */; lastLocation: {lat,lng,accuracy,updatedAt} | null })[] }`
- `GET /v1/parent/username-suggestion?name=` → `{ username: string | null }`: primer usuario libre (4–20 caracteres, sin tildes) derivado del nombre, comprobado en Pandi y, con Clerk, en la instancia de Clerk. `POST /v1/parent/children` también rechaza (409) un usuario que ya exista en Clerk.
- `POST /v1/parent/children { displayName, username, password, birthday?: YYYY-MM-DD | null, avatarUrl?, rut?: string | null }` → hijo creado (Clerk user si aplica). `rut` opcional, con o sin puntos y guion; se valida el dígito verificador (400) y se devuelve como `rut: "12.345.678-5"` en las vistas de sus adultos (`GET /v1/parent/children`, respuestas de crear/editar). `PATCH` acepta `rut` (`null` lo borra).
- `PATCH /v1/parent/children/:id { displayName?, avatarUrl?, birthday?, password? }`
- `DELETE /v1/parent/children/:id { confirm: 'ELIMINAR' }` → `{ ok }`. Elimina para siempre la cuenta del hijo (también en Clerk), sus mensajes y archivos. Hijo ajeno → 404.
- `GET /v1/parent/children/:id/settings` / `PUT ...` `ChildSettings` parcial (incluye las pausas y bloqueos).
- `GET /v1/parent/children/:id/plays/report?days=7|30` → qué juega el peque (Arcade, Aprender, llamada, fiesta) en los últimos 7 o 30 días (zona `APP_TZ`): `{ from, to, days, totals: { plays, minutes, daysActive, xp, stars, wins, accuracy|null }, byKind: [{ kind, plays, minutes }], byDay: [{ day, minutes: Record<PlayKind, number>, plays }], topGames: [{ kind, gameId, plays, minutes, wins, bestScore|null, accuracy|null, lastPlayedAt }] }` (máx. 12 juegos). Solo sus adultos (404 si no).
- `GET /v1/parent/children/:id/plays?page&pageSize(≤50)&sort=playedAt&order&kind` → `Paginated<PlayRow>` con cada partida (`id, kind, gameId, category, score, won, durationSec, correct, total, stars, playedAt`).
- Los adultos también pueden abrir el Arcade y Aprender para probar los juegos; sus partidas no se registran (`/v1/progress/*` es solo para peques).
- `GET /v1/parent/children/:id/profile-changes?status&field&page&pageSize (≤ 50)&sort=createdAt&order` → paginado `ProfileChange` (historial de nombre/estado/descripción, incluye intentos `blocked`).
- `GET /v1/parent/profile-changes/pending` → `{ items: ProfileChange[] }` (solicitudes de nombre pendientes de todos sus hijos, con `child`).
- `POST /v1/parent/profile-changes/:id/resolve { approve: boolean }` → `ProfileChange` (`approved` aplica el nombre). Hijo ajeno → 404; ya respondida → 409. Notifica al niño (`profile_name_approved` / `profile_name_rejected`).
- `POST /v1/parent/children/:id/coparent-invite` → `{ code, expiresAt }` (48 h, un uso); `POST /v1/parent/coparent/accept { code }` → `{ ok, child }`. Si quien acepta ya acompaña a ese peque → 409 y el código sigue disponible. Notifica a todos los adultos que ya lo acompañaban.
- `GET /v1/parent/children/:id/guardians` → `{ items: { id, displayName, avatarUrl, since, isMe }[] }` (adultos vinculados al peque, más antiguo primero; ajeno → 404).
- `DELETE /v1/parent/children/:id/guardians/me` → `{ ok }`: deja de acompañar al peque. Si eres el único adulto → 409 (hay que eliminar la cuenta del peque). Avisa a los demás adultos.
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
- `GET /v1/admin/terms/packs` → `{ items: TermPack[] }` (`{ id, title, description, count, missing }`: listas recomendadas y cuántas palabras faltan por cargar). `POST /v1/admin/terms/import { pack }` (zod `.strict()`, pack conocido o 400) → `{ added, skipped }`: inserta las que faltan (sin duplicar términos base ni existentes) como términos normales del admin. Idempotente. Solo admin.

### Webhooks
- `POST /v1/webhooks/clerk` (svix) — `user.created|updated|deleted` sincroniza tabla `users`.

## Moderación (servidor)

Normaliza (minúsculas, sin acentos, leetspeak `4→a 3→e 1→i 0→o 5→s 7→t @→a $→s`, letras repetidas, separadores `p.u.t.a`), compara contra términos base (ES-CL + ES neutro + EN) y términos de la tabla `moderation_terms`. Categorías y severidad en `Alert`. Detecta además datos personales (teléfonos, emails, direcciones, "dónde vives"), contacto con extraños ("no le digas a tus papás", "agrégame en…"), estafas Roblox ("robux gratis", "dame tu contraseña"). Si `maskBadWords`, el `body` guardado se enmascara (`p***`) para los demás; el texto original queda en `bodyOriginal` visible sólo para padres del emisor y admin. Cada mensaje marcado crea `Alert` para **los padres de todos los niños de la sala** (con `senderName`), y envía push (Expo + Web Push) según `alertSensitivity`.

## Notas de implementación (desviaciones/añadidos respecto al borrador)
- **Carreras (requests simultáneos)**: Neon por HTTP no tiene transacciones interactivas, así que las reglas de "una sola vez" las garantizan índices únicos (migración `0011_race_guards`): una mascota por especie y peque (`pets_owner_species_uq`), un club activo por peque (`club_members_one_active_uq`), un cofre de club por peque y semana (`chests_club_week_uq`) y premios del desfile de una sola vez (`xp_events_once_uq`). Abrir huevos usa el contador `eggsOpened` como versión (tope diario exacto); comprar en la tiendita exige que `coinsSpent` no haya cambiado. Los cupos de club se revisan después de escribir y se deshace el que sobra.

- `Message.bodyOriginal?: string` aparece **solo** en vistas de padres (`/v1/parent/rooms/:id/messages`, `/v1/parent/messages`) cuando el emisor es su hijo/a (o para admin) y el mensaje fue enmascarado.
- `Message.meta` puede incluir `callId` (mensajes `call`) y `clientId` (eco del `clientId` enviado, para reconciliar mensajes optimistas).
- Stickers válidos (`kind: 'sticker'`): los 12 antiguos (`wave, heart, lol, gg, party, cool, thumbs, star, fire, sleep, hug, wow`) y los integrados `pack:slug`; ver **Stickers**.
- `FriendRequest.requestedByParent` puede ser `null`. Si el padre que pide también es tutor del niño destino (hermanos) o la otra familia ya había pedido, la amistad queda `approved` de inmediato.
- `PurchaseRequest` incluye `decisionNote: string | null`. `Call.startedBy` puede ser `null` (usuario borrado).
- `GET /v1/parent/children/:id/location` → `{ lat, lng, accuracy, updatedAt } | null`.
- `GET /v1/parent/children/:id/rooms` devuelve `unreadCount: 0` (no aplica a padres).
- Bodies demasiado grandes → 413 `{ error: { code: 'validation' } }`.
- `GET /v1/auth/mock/users` lista usuarios demo (emails `@pandi.dev` y niños) solo si `DEMO_MODE` (por defecto en modo mock).
- Horario de descanso → 423 `quiet_hours`; límite diario (+ bonus) agotado → 423 `time_up` (también al iniciar o unirse a llamadas).
