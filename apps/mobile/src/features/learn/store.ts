/**
 * Local (device) storage for Aprender: downloaded packs, offline results queue, local progress,
 * chosen grade, Leitner boxes, missed questions and Aventura cosmetics. JSON in `prefs`.
 * Each pack lives in its own key (AsyncStorage entries on Android should stay small).
 */
import type { StudyPack, StudyPackSummary, StudyProgress, StudyQuestion, StudyResultInput } from '@/lib/api-types';
import { prefs } from '@/lib/storage';
import { LEITNER_EMPTY, markMissed, type LeitnerData } from './logic/leitner';

const K = {
  grade: 'learn:grade',
  index: 'learn:downloads',
  pack: (id: string) => `learn:pack:${id}`,
  queue: 'learn:queue',
  progress: 'learn:progress',
  wallet: 'learn:wallet',
  leitner: (id: string) => `learn:leitner:${id}`,
  missed: (id: string) => `learn:missed:${id}`,
  seen: (id: string) => `learn:seen:${id}`,
  bank: (id: string) => `learn:bank:${id}`,
};

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await prefs.get(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  try {
    await prefs.set(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: the game still works, it just isn't remembered */
  }
}

// ---------- Grade ----------
export const getGrade = () => read<number | null>(K.grade, null);
export const setGrade = (g: number) => write(K.grade, g);

// ---------- Downloads ----------
export interface DownloadEntry {
  summary: StudyPackSummary;
  downloadedAt: string;
}

export async function listDownloads(): Promise<DownloadEntry[]> {
  return read<DownloadEntry[]>(K.index, []);
}

export async function getDownloadedPack(id: string): Promise<StudyPack | null> {
  return read<StudyPack | null>(K.pack(id), null);
}

export async function saveDownload(pack: StudyPack): Promise<void> {
  const { questions: _q, vocabulary: _v, ...summary } = pack;
  await write(K.pack(pack.id), pack);
  const list = (await listDownloads()).filter((d) => d.summary.id !== pack.id);
  list.unshift({ summary, downloadedAt: new Date().toISOString() });
  await write(K.index, list);
}

/** Refreshes a downloaded copy (only if it was downloaded before). */
export async function refreshDownload(pack: StudyPack): Promise<void> {
  const list = await listDownloads();
  if (list.some((d) => d.summary.id === pack.id)) await saveDownload(pack);
}

export async function removeDownload(id: string): Promise<void> {
  await prefs.del(K.pack(id)).catch(() => {});
  await write(K.index, (await listDownloads()).filter((d) => d.summary.id !== id));
}

// ---------- Offline results queue ----------
export interface QueuedResult {
  packId: string;
  input: StudyResultInput;
  at: string;
}

export const getQueue = () => read<QueuedResult[]>(K.queue, []);

export async function enqueueResult(packId: string, input: StudyResultInput): Promise<void> {
  const q = await getQueue();
  q.push({ packId, input, at: new Date().toISOString() });
  await write(K.queue, q.slice(-200));
}

/**
 * Sends queued results. `send` should throw an error with `status` (ApiError):
 * status 0 (sin red) or >= 500 keeps the item; other errors drop it (pack deleted, etc).
 */
export async function flushQueue(send: (item: QueuedResult) => Promise<unknown>): Promise<number> {
  const q = await getQueue();
  if (!q.length) return 0;
  const keep: QueuedResult[] = [];
  let sent = 0;
  let offline = false;
  for (const item of q) {
    if (offline) {
      keep.push(item);
      continue;
    }
    try {
      await send(item);
      sent++;
    } catch (e) {
      const status = (e as { status?: number })?.status ?? 0;
      if (status === 0 || status >= 500) {
        keep.push(item);
        offline = status === 0;
      }
    }
  }
  await write(K.queue, keep);
  return sent;
}

// ---------- Local progress (built-in packs + offline copy of the rest) ----------
export const getLocalProgress = () => read<Record<string, StudyProgress>>(K.progress, {});

export async function recordLocalProgress(packId: string, score: number, stars: 0 | 1 | 2 | 3): Promise<StudyProgress> {
  const all = await getLocalProgress();
  const prev = all[packId];
  const next: StudyProgress = {
    packId,
    plays: (prev?.plays ?? 0) + 1,
    bestScore: Math.max(prev?.bestScore ?? 0, score),
    stars: Math.max(prev?.stars ?? 0, stars) as 0 | 1 | 2 | 3,
    lastPlayedAt: new Date().toISOString(),
  };
  all[packId] = next;
  await write(K.progress, all);
  return next;
}

export function mergeProgress(a: StudyProgress | null | undefined, b: StudyProgress | null | undefined): StudyProgress | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return {
    packId: a.packId,
    plays: Math.max(a.plays, b.plays),
    bestScore: Math.max(a.bestScore, b.bestScore),
    stars: Math.max(a.stars, b.stars) as 0 | 1 | 2 | 3,
    lastPlayedAt: [a.lastPlayedAt, b.lastPlayedAt].filter(Boolean).sort().pop() ?? null,
  };
}

// ---------- Missed questions & Leitner ----------
export const getMissed = (packId: string) => read<string[]>(K.missed(packId), []);

export async function updateMissed(packId: string, missed: string[], answeredRight: string[] = []): Promise<void> {
  const prev = await getMissed(packId);
  const right = new Set(answeredRight);
  const next = [...new Set([...missed, ...prev])].filter((id) => !right.has(id) || missed.includes(id)).slice(0, 100);
  await write(K.missed(packId), next);
  if (missed.length) await setLeitner(packId, markMissed(await getLeitner(packId), missed));
}

export const getLeitner = (packId: string) => read<LeitnerData>(K.leitner(packId), LEITNER_EMPTY);
export const setLeitner = (packId: string, data: LeitnerData) => write(K.leitner(packId), data);

// ---------- Questions already seen + shared bank (built-in packs) ----------
export const getSeen = (packId: string) => read<string[]>(K.seen(packId), []);

export async function addSeen(packId: string, ids: string[]): Promise<string[]> {
  const prev = await getSeen(packId);
  const next = [...new Set([...prev, ...ids])].slice(-1500);
  await write(K.seen(packId), next);
  return next;
}

/** Offline copy of the AI-made questions that extend a built-in pack. */
export const getBankCache = (packId: string) => read<StudyQuestion[]>(K.bank(packId), []);
export const setBankCache = (packId: string, list: StudyQuestion[]) => write(K.bank(packId), list.slice(-400));

// ---------- Wallet (Aventura cosmetics, local only) ----------
export interface Wallet {
  coins: number;
  owned: string[];
  hat: string | null;
  color: string | null;
}

export const WALLET_EMPTY: Wallet = { coins: 0, owned: [], hat: null, color: null };
export const getWallet = () => read<Wallet>(K.wallet, WALLET_EMPTY);
export const setWallet = (w: Wallet) => write(K.wallet, w);

export async function addCoins(n: number): Promise<Wallet> {
  const w = await getWallet();
  const next = { ...w, coins: w.coins + Math.max(0, Math.round(n)) };
  await setWallet(next);
  return next;
}

// ---------- Pet ("Mi mascota sabia", local only) ----------
export interface PetData {
  xp: number;
  color: string | null;
  name: string;
  fed: number;
}

export const PET_EMPTY: PetData = { xp: 0, color: null, name: 'Bolita', fed: 0 };
export const getPet = () => read<PetData>('learn:pet', PET_EMPTY);
export const setPet = (p: PetData) => write('learn:pet', p);
