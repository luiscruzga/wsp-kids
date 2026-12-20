import { AccessToken, TrackSource } from 'livekit-server-sdk';
import { env, livekitEnabled } from '../env.js';
import { disabled } from './errors.js';

export async function livekitToken(opts: { identity: string; name: string; room: string; hidden?: boolean; canPublishVideo?: boolean; metadata?: string }) {
  if (!livekitEnabled()) throw disabled('Las llamadas no están configuradas en este servidor (LiveKit)', 503);
  const at = new AccessToken(env.livekitKey, env.livekitSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl: '2h',
    metadata: opts.metadata,
  });
  const hidden = Boolean(opts.hidden);
  at.addGrant({
    room: opts.room,
    roomJoin: true,
    canSubscribe: true,
    canPublish: !hidden,
    canPublishData: !hidden,
    // lets kids publish their call frame/sticker via participant attributes
    canUpdateOwnMetadata: !hidden,
    hidden,
    // Kids without video permission may only publish microphone
    ...(hidden ? {} : opts.canPublishVideo === false ? { canPublishSources: [TrackSource.MICROPHONE] } : {}),
  });
  return at.toJwt();
}
