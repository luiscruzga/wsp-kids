import 'dotenv/config';

const bool = (v: string | undefined, def = false) => (v === undefined || v === '' ? def : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()));
const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';

const authMode: 'clerk' | 'mock' =
  process.env.AUTH_MODE === 'mock' ? 'mock' : process.env.AUTH_MODE === 'clerk' || process.env.CLERK_SECRET_KEY ? 'clerk' : 'mock';

function secret(name: string, devFallback: string): string {
  const v = process.env[name];
  if (v && v.length >= 16) return v;
  if (isProd && authMode === 'mock' && name === 'MOCK_JWT_SECRET' && !v) {
    console.warn(`[env] ${name} no definido en producción: usando valor derivado (configúralo!).`);
  }
  return v || devFallback;
}

export const env = {
  isProd,
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT || 4000),
  version: process.env.APP_VERSION || process.env.npm_package_version || '1.0.0',
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  pgliteDir: process.env.PGLITE_DIR || './.data/pglite',
  authMode,
  clerkSecretKey: process.env.CLERK_SECRET_KEY || '',
  clerkPublishableKey: process.env.CLERK_PUBLISHABLE_KEY || '',
  clerkWebhookSecret: process.env.CLERK_WEBHOOK_SECRET || '',
  clerkAuthorizedParties: (process.env.CLERK_AUTHORIZED_PARTIES || '').split(',').map((s) => s.trim()).filter(Boolean),
  mockJwtSecret: secret('MOCK_JWT_SECRET', 'pandi-dev-mock-secret-change-me-please'),
  mockShowCodes: bool(process.env.MOCK_SHOW_CODES, !isProd),
  demo: bool(process.env.DEMO_MODE, authMode === 'mock'),
  mediaSigningSecret: secret('MEDIA_SIGNING_SECRET', 'pandi-dev-media-secret-change-me'),
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  livekitUrl: process.env.LIVEKIT_URL || '',
  livekitKey: process.env.LIVEKIT_API_KEY || '',
  livekitSecret: process.env.LIVEKIT_API_SECRET || '',
  vapidPublic: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivate: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:soporte@pandi.app',
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN || '',
  blobToken: process.env.BLOB_READ_WRITE_TOKEN || '',
  aiGatewayKey: process.env.AI_GATEWAY_API_KEY || '',
  /** Model for the summary when it goes through the Vercel AI Gateway (AI_GATEWAY_API_KEY). */
  aiSummaryModel: process.env.AI_SUMMARY_MODEL || 'anthropic/claude-haiku-5.5',
  /** Opt-in: send the kids' recent messages to the configured AI provider for the parents' summary. */
  aiSummaryEnabled: bool(process.env.AI_SUMMARY_ENABLED, false),
  tz: process.env.APP_TZ || process.env.TZ_APP || 'America/Santiago',
  giphyApiKey: process.env.GIPHY_API_KEY || '',
  pushEnabled: bool(process.env.PUSH_ENABLED, true),
  /** Base URL of the Betel+ API (school portal bridge), without /v1. Empty = "Colegio" not available. */
  betelApiUrl: (process.env.BETEL_API_URL || '').trim().replace(/\/+$/, ''),
  /** AES-256-GCM key for stored Betel+ tokens (`openssl rand -base64 32`). */
  betelTokenKey: process.env.BETEL_TOKEN_KEY || '',
};

export const livekitEnabled = () => Boolean(env.livekitUrl && env.livekitKey && env.livekitSecret);
