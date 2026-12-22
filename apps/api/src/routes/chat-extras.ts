import { Hono } from 'hono';
import { z } from 'zod';
import { body, param, query } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { BUZZ_STYLE_IDS, closePoll, createPoll, deleteMessage, editMessage, POLL_LIMITS, removeReaction, sendBuzz, setReaction, votePoll } from '../services/chat-extras.js';
import { verifyGif } from './gifs.js';
import { zEmoji } from '../services/filters.js';
import { badRequest } from '../lib/errors.js';
import { unfurl } from '../services/links.js';
import type { AppEnv } from '../types.js';

/** Chat extras: edit/delete messages, polls and buzz. Every route checks room membership (404 otherwise). */
export const chatExtrasRoutes = new Hono<AppEnv>();

chatExtrasRoutes.patch('/rooms/:id/messages/:messageId', rateLimit('msg-edit', 30, 60_000), async (c) => {
  const input = await body(c, z.object({ body: z.string().max(2000) }).strict());
  const res = await editMessage(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId'), input.body, { origin: c.get('origin') });
  return c.json(res);
});

chatExtrasRoutes.delete('/rooms/:id/messages/:messageId', rateLimit('msg-delete', 60, 60_000), async (c) => {
  const q = query(c, z.object({ scope: z.enum(['all', 'me']).default('me') }).strict());
  const res = await deleteMessage(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId'), q.scope, { origin: c.get('origin') });
  return c.json(res);
});

/** Reactions: one per person (a new one replaces the previous). Emoji, built-in sticker or GIF (Giphy id). */
chatExtrasRoutes.put('/rooms/:id/messages/:messageId/reaction', rateLimit('msg-react', 60, 60_000), async (c) => {
  const input = await body(
    c,
    z
      .discriminatedUnion('kind', [
        z.object({ kind: z.literal('emoji'), value: zEmoji }).strict(),
        z.object({ kind: z.literal('sticker'), value: z.string().regex(/^[a-z]{2,12}$/) }).strict(),
        z.object({ kind: z.literal('gif'), value: z.string().regex(/^[A-Za-z0-9]{5,40}$/) }).strict(),
      ]),
  );
  return c.json(await setReaction(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId'), input, { origin: c.get('origin'), verifyGif }));
});

chatExtrasRoutes.delete('/rooms/:id/messages/:messageId/reaction', async (c) => {
  return c.json(await removeReaction(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId'), { origin: c.get('origin') }));
});

chatExtrasRoutes.post('/rooms/:id/polls', rateLimit('poll-create', 10, 60_000), async (c) => {
  const input = await body(
    c,
    z
      .object({
        question: z.string().trim().min(1).max(POLL_LIMITS.questionMax),
        options: z.array(z.string().trim().min(1).max(POLL_LIMITS.optionMax)).min(POLL_LIMITS.minOptions).max(POLL_LIMITS.maxOptions),
        multiple: z.boolean().default(false),
        anonymous: z.boolean().default(false),
        closesAt: z.iso.datetime({ offset: true }).optional(),
        clientId: z.string().max(64).optional(),
      })
      .strict(),
  );
  const res = await createPoll(c.get('db'), c.get('user'), param(c, 'id'), input, { origin: c.get('origin') });
  return c.json(res, 201);
});

chatExtrasRoutes.post('/rooms/:id/polls/:messageId/vote', rateLimit('poll-vote', 60, 60_000), async (c) => {
  const input = await body(c, z.object({ optionIds: z.array(z.string().max(8)).max(POLL_LIMITS.maxOptions) }).strict());
  return c.json(await votePoll(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId'), input.optionIds, { origin: c.get('origin') }));
});

chatExtrasRoutes.post('/rooms/:id/polls/:messageId/close', async (c) => {
  return c.json(await closePoll(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId'), { origin: c.get('origin') }));
});

chatExtrasRoutes.post('/rooms/:id/buzz', async (c) => {
  const input = await body(c, z.object({ clientId: z.string().max(64).optional(), style: z.enum(BUZZ_STYLE_IDS).optional() }).strict());
  const res = await sendBuzz(c.get('db'), c.get('user'), param(c, 'id'), input.clientId, { origin: c.get('origin') }, input.style);
  return c.json(res, 201);
});

/** Preview of a video/link before sharing it (same rules as the 'link' message: allowed platforms only). */
chatExtrasRoutes.get('/links/preview', rateLimit('link-preview', 30, 60_000), async (c) => {
  const { url } = query(c, z.object({ url: z.string().url().max(600) }).strict());
  const preview = await unfurl(url);
  if (!preview) throw badRequest('Solo se pueden compartir videos de TikTok, Instagram, YouTube, Spotify o Roblox');
  return c.json(preview);
});
