import { Webhook } from 'svix';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { env } from '../src/env.js';

const app = createApp();
const secret = `whsec_${Buffer.from('pandi-test-secret-pandi-test-secret').toString('base64')}`;
const saved = { mode: env.authMode, secret: env.clerkWebhookSecret };

async function send(payload: string, sign = true) {
  const id = 'msg_test';
  const ts = new Date();
  const signature = sign ? new Webhook(secret).sign(id, ts, payload) : 'v1,bad';
  const res = await app.request('/v1/webhooks/clerk', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': String(Math.floor(ts.getTime() / 1000)), 'svix-signature': signature },
    body: payload,
  });
  return res.status;
}

beforeAll(() => {
  Object.assign(env, { authMode: 'clerk', clerkWebhookSecret: secret });
});
afterAll(() => {
  Object.assign(env, { authMode: saved.mode, clerkWebhookSecret: saved.secret });
});

describe('Clerk webhook', () => {
  it('reads the event after checking the signature (svix 2 verify returns nothing)', async () => {
    expect(await send(JSON.stringify({ type: 'user.deleted', data: { id: 'user_nobody', deleted: true } }))).toBe(200);
    expect(await send(JSON.stringify({ type: 'session.created', data: { id: 'sess_1' } }))).toBe(200);
  });
  it('refuses a bad signature', async () => {
    expect(await send(JSON.stringify({ type: 'user.deleted', data: { id: 'x' } }), false)).toBe(400);
  });
});
