/**
 * Builds `src/db/catalog.generated.json` from the official stores (Roblox, Steam, App Store).
 * Every game goes through the same kid-safety filter as the API; images come only from store CDNs.
 *
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 npx tsx scripts/build-catalog.ts   (behind a corporate proxy)
 *
 * The JSON is committed; `npm run db:seed` upserts it (no network needed at seed time).
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchExternalGame,
  mapLimit,
  resolveRobloxUniverse,
  setGameSourceFetch,
  type ExternalGame,
  type ExternalSource,
  type Platform,
} from '../src/services/game-sources.js';
import type { CatalogEntry } from '../src/db/catalog.js';

interface Curated {
  name: string; // display name in Pandi
  query?: string; // search term (defaults to name)
  placeId?: string; // Roblox: known root place
  id?: string; // known store id (Steam appid / App Store trackId)
  platform?: Platform; // override (e.g. Minecraft on App Store → 'minecraft')
  legacyNames?: string[]; // names of rows seeded before sources existed
  minAge?: number;
  genre?: string;
  /** App Store: kids' apps listed under Education (Toca Boca, Sago Mini) — rating filter still applies. */
  education?: boolean;
}

const ROBLOX: Curated[] = [
  { name: 'Adopt Me!', placeId: '920587237' },
  { name: 'Brookhaven RP', placeId: '4924922222' },
  { name: 'Blox Fruits', placeId: '2753915549' },
  { name: 'Murder Mystery 2', placeId: '142823291' },
  { name: 'Tower of Hell', placeId: '1962086868' },
  { name: 'Piggy', placeId: '4623386862' },
  { name: 'Doors', placeId: '6516141723' },
  { name: 'Natural Disaster Survival', placeId: '189707' },
  { name: 'Work at a Pizza Place', placeId: '192800' },
  { name: 'MeepCity', placeId: '370731277' },
  { name: 'Royale High', placeId: '735030788' },
  { name: 'Bee Swarm Simulator', placeId: '1537690962' },
  { name: 'Theme Park Tycoon 2', placeId: '69184822' },
  { name: 'Grow a Garden', placeId: '126884695634066' },
  { name: 'Dress to Impress', placeId: '15101393044' },
  { name: 'Pet Simulator 99', placeId: '8737899170' },
  { name: 'Jailbreak', placeId: '606849621' },
  { name: 'Speed Run 4', placeId: '183364845' },
  { name: 'Arsenal', placeId: '286090429' },
  { name: 'Welcome to Bloxburg' },
  { name: 'Livetopia' },
  { name: 'Berry Avenue RP', query: 'Berry Avenue' },
  { name: 'Flee the Facility' },
  { name: 'Hide and Seek Extreme' },
  { name: 'Epic Minigames' },
  { name: 'Super Golf' },
  { name: 'Islands' },
  { name: 'Restaurant Tycoon 2' },
  { name: 'Lumber Tycoon 2' },
  { name: 'Build a Boat for Treasure' },
  { name: 'Dragon Adventures' },
  { name: 'Wacky Wizards' },
  { name: 'Ninja Legends' },
  { name: 'Bubble Gum Simulator INFINITY' },
  { name: 'Steal a Brainrot' },
  { name: 'Fisch' },
  { name: "Obby but you're on a bike", query: 'Obby but youre on a bike' },
  { name: 'Mega Easy Obby' },
  { name: 'Twilight Daycare' },
  { name: 'Overlook Bay' },
  { name: 'Car Dealership Tycoon' },
  { name: 'Zoo Tycoon' },
  { name: 'Funky Friday' },
  { name: 'Tower Defense Simulator' },
];

const STEAM: Curated[] = [
  { name: 'Stardew Valley' },
  { name: 'Terraria' },
  { name: 'Among Us' },
  { name: 'Fall Guys', id: '1097150', legacyNames: ['Fall Guys'] },
  { name: 'Rocket League', id: '252950' },
  { name: 'Portal 2' },
  { name: 'Human Fall Flat' },
  { name: 'Overcooked! 2' },
  { name: 'Moving Out' },
  { name: 'Unrailed!' },
  { name: 'PlateUp!' },
  { name: 'Slime Rancher' },
  { name: 'Slime Rancher 2' },
  { name: 'Untitled Goose Game' },
  { name: 'Ultimate Chicken Horse' },
  { name: 'Pummel Party' },
  { name: 'Stumble Guys' },
  { name: 'PICO PARK' },
  { name: 'A Short Hike' },
  { name: 'Celeste' },
  { name: 'Ori and the Will of the Wisps' },
  { name: 'Rayman Legends' },
  { name: 'Sonic Mania' },
  { name: 'Unpacking' },
  { name: 'Townscaper' },
  { name: 'Dorfromantik' },
  { name: 'PowerWash Simulator' },
  { name: 'Planet Zoo' },
  { name: 'Planet Coaster' },
  { name: 'Kerbal Space Program' },
  { name: 'Totally Accurate Battle Simulator' },
  { name: 'LEGO Star Wars: The Skywalker Saga', id: '920210' },
  { name: 'LEGO Batman: The Videogame' },
  { name: 'Grounded' },
  { name: 'Spiritfarer', id: '972660' },
  { name: 'Cuphead' },
  { name: 'Hollow Knight' },
  { name: 'Brawlhalla' },
  { name: 'Super Bunny Man' },
  { name: 'Golf With Your Friends' },
  { name: 'Party Animals' },
  { name: 'Tiny Glade' },
  { name: 'PAW Patrol Grand Prix', id: '1770490' },
  { name: 'Minecraft Dungeons' },
  { name: 'Lonely Mountains: Downhill' },
];

const APPSTORE: Curated[] = [
  { name: 'Minecraft', platform: 'minecraft', legacyNames: ['Minecraft'] },
  { name: 'Toca Boca World', id: '1208138685', education: true, genre: 'Creatividad', legacyNames: ['Toca Boca World'] },
  { name: 'Among Us!', query: 'Among Us', legacyNames: ['Among Us'] },
  { name: 'Subway Surfers' },
  { name: 'Pokémon GO', legacyNames: ['Pokémon GO'] },
  { name: 'Brawl Stars' },
  { name: 'Clash Royale' },
  { name: 'Stumble Guys', legacyNames: ['Stumble Guys'] },
  { name: 'Candy Crush Saga' },
  { name: 'Angry Birds 2' },
  { name: 'Cut the Rope Remastered' },
  { name: 'Monument Valley' },
  { name: 'Hay Day' },
  { name: 'Sonic Dash' },
  { name: 'Temple Run 2' },
  { name: 'My Talking Tom 2' },
  { name: 'Mario Kart Tour' },
  { name: 'Super Mario Run' },
  { name: 'Crossy Road' },
  { name: 'Fruit Ninja' },
  { name: 'Plants vs. Zombies 2', query: 'Plants vs Zombies 2' },
  { name: 'Asphalt Legends', id: '805603214' },
  { name: 'Geometry Dash Lite' },
  { name: 'Hill Climb Racing' },
  { name: 'Roblox' },
  { name: 'Pokémon Café ReMix', query: 'Pokemon Cafe ReMix' },
  { name: 'Pou' },
  { name: 'Talking Tom Gold Run', id: '1089336971' },
  { name: 'Bloons TD 6' },
  { name: 'Magic Tiles 3' },
  { name: 'Pokémon UNITE', query: 'Pokemon UNITE' },
  { name: 'Animal Crossing: Pocket Camp Complete', query: 'Animal Crossing Pocket Camp' },
  { name: 'Sago Mini World', id: '874425722', education: true, genre: 'Creatividad' },
  { name: 'LEGO Friends Heartlake Rush+', query: 'LEGO Friends Heartlake Rush' },
];

/** Console-only games: no store source, no image. */
const CONSOLE: CatalogEntry[] = [
  ['Mario Kart 8 Deluxe', 'Carreras', 6, 'Carreras con caparazones y plátanos.'],
  ['Animal Crossing: New Horizons', 'Simulación', 6, 'Arma tu isla, decora tu casa y visita a tus amigos.'],
  ['Super Mario Odyssey', 'Plataformas', 7, 'Viaja por reinos increíbles junto a Cappy.'],
  ['Super Mario Bros. Wonder', 'Plataformas', 6, 'Mario en 2D con flores maravilla que cambian todo el nivel.'],
  ['Splatoon 3', 'Acción', 10, 'Pinta el escenario con tinta en batallas por equipos.'],
  ['Kirby and the Forgotten Land', 'Plataformas', 7, 'Kirby explora un mundo misterioso tragándose todo.'],
  ['Pokémon Scarlet/Violet', 'Aventura', 7, 'Explora Paldea y atrapa Pokémon en mundo abierto.'],
  ['Super Smash Bros. Ultimate', 'Pelea', 10, 'Peleas locas con personajes de Nintendo y más.'],
  ["Luigi's Mansion 3", 'Aventura', 8, 'Luigi atrapa fantasmas en un hotel embrujado.'],
  ['Fortnite', 'Acción', 12, 'Construye, explora y juega con amigos (mejor con un adulto cerca).'],
].map(([name, genre, minAge, description]) => ({
  source: 'pandi' as const,
  externalId: null,
  name: name as string,
  platform: 'console' as const,
  thumbnailUrl: null,
  url: null,
  genre: genre as string,
  minAge: minAge as number,
  contentRating: null,
  robloxPlaceId: null,
  description: description as string,
}));

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[®™©]/g, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const skipped: string[] = [];
/**
 * Node's fetch gets ECONNRESET from some hosts (Roblox) behind corporate TLS proxies, while curl works.
 * The script therefore uses curl for every request (the API itself keeps using fetch).
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function curlFetch(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await curlOnce(url, init);
    if (res.status !== 429 || attempt >= 6) return res;
    await sleep(3000 * (attempt + 1)); // Roblox search rate-limits bursts
  }
}
function curlOnce(url: string, init: RequestInit = {}): Promise<Response> {
  const args = ['-sS', '--max-time', '15', '-w', '\n%{http_code}', '-X', init.method ?? 'GET'];
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') args.push('-k');
  for (const [k, v] of Object.entries((init.headers as Record<string, string>) ?? {})) args.push('-H', `${k}: ${v}`);
  if (init.body) args.push('--data-binary', String(init.body));
  args.push(url);
  return new Promise((resolve, reject) => {
    execFile('curl', args, { maxBuffer: 20 * 1024 * 1024 }, (err, stdout) => {
      if (err) return reject(err);
      const i = stdout.lastIndexOf('\n');
      const status = Number(stdout.slice(i + 1)) || 0;
      resolve(new Response(stdout.slice(0, i), { status: status || 500 }));
    });
  });
}
setGameSourceFetch(curlFetch);

const getJson = async <T>(url: string) => {
  const r = await curlFetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
};

async function resolveRoblox(c: Curated): Promise<string | null> {
  if (c.placeId) return resolveRobloxUniverse(c.placeId);
  const res = await getJson<{ searchResults?: { contentGroupType?: string; contents?: { universeId: number; name: string; playerCount?: number }[] }[] }>(
    `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(c.query ?? c.name)}&sessionId=${crypto.randomUUID()}&pageType=all`,
  );
  const hits = (res.searchResults ?? []).filter((g) => g.contentGroupType === 'Game').flatMap((g) => g.contents ?? []).slice(0, 8);
  const want = norm(c.query ?? c.name);
  const exact = hits.filter((h) => norm(h.name) === want || norm(h.name).replace(/ rp$/, '') === want.replace(/ rp$/, ''));
  const loose = hits.filter((h) => norm(h.name).includes(want));
  const pick = (exact.length ? exact : loose).sort((a, b) => (b.playerCount ?? 0) - (a.playerCount ?? 0))[0];
  return pick ? String(pick.universeId) : null;
}

async function resolveSteam(c: Curated): Promise<string | null> {
  if (c.id) return c.id;
  const res = await getJson<{ items?: { id: number; name: string }[] }>(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(c.query ?? c.name)}&l=spanish&cc=CL`,
  );
  const want = norm(c.query ?? c.name);
  const hit = (res.items ?? []).find((i) => norm(i.name) === want);
  return hit ? String(hit.id) : null;
}

async function resolveAppStore(c: Curated): Promise<string | null> {
  if (c.id) return c.id;
  const res = await getJson<{ results?: { trackId: number; trackName: string; primaryGenreName?: string; genres?: string[] }[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(c.query ?? c.name)}&entity=software&country=cl&lang=es_es&limit=10`,
  );
  const want = norm(c.query ?? c.name);
  const games = (res.results ?? []).filter((r) => r.primaryGenreName === 'Games' || (r.genres ?? []).includes('Juegos'));
  const hit =
    games.find((r) => norm(r.trackName) === want) ??
    games.find((r) => norm(r.trackName).startsWith(`${want} `)) ??
    games.slice(0, 3).find((r) => norm(r.trackName).includes(want));
  return hit ? String(hit.trackId) : null;
}

const RESOLVERS: Record<ExternalSource, (c: Curated) => Promise<string | null>> = { roblox: resolveRoblox, steam: resolveSteam, appstore: resolveAppStore };

async function build(source: ExternalSource, list: Curated[]): Promise<CatalogEntry[]> {
  const out = await mapLimit(list, source === 'roblox' ? 1 : 4, async (c): Promise<CatalogEntry | null> => {
    try {
      const id = await RESOLVERS[source](c);
      if (!id) {
        skipped.push(`${source}: ${c.name} (no encontrado / ambiguo)`);
        return null;
      }
      const r = await fetchExternalGame(source, id);
      if (!r) {
        skipped.push(`${source}: ${c.name} (id ${id} sin datos)`);
        return null;
      }
      const eduOk = c.education && ['4+', '9+'].includes(r.game.contentRating ?? '');
      if (!r.safe && !eduOk) {
        skipped.push(`${source}: ${c.name} (id ${id} NO apto: ${r.game.contentRating ?? 'sin rating'})`);
        return null;
      }
      const g: ExternalGame = r.game;
      if (!g.thumbnailUrl) console.warn(`  ⚠️  ${source}: ${c.name} sin imagen`);
      console.log(`  ✓ ${source}: ${c.name}  ←  "${g.name}" (${g.externalId}) ${g.contentRating ?? ''}`);
      return {
        source,
        externalId: g.externalId,
        name: c.name,
        platform: c.platform ?? g.platform,
        thumbnailUrl: g.thumbnailUrl,
        url: g.url,
        genre: c.genre ?? g.genre,
        minAge: c.minAge ?? g.minAge,
        contentRating: g.contentRating,
        robloxPlaceId: g.robloxPlaceId,
        description: g.description,
        ...(c.legacyNames ? { legacyNames: c.legacyNames } : {}),
      };
    } catch (e) {
      skipped.push(`${source}: ${c.name} (error: ${(e as Error).message})`);
      return null;
    }
  });
  return out.filter((e): e is CatalogEntry => Boolean(e));
}

const roblox = await build('roblox', ROBLOX);
const steam = await build('steam', STEAM);
const appstore = await build('appstore', APPSTORE);
const all = [...roblox, ...steam, ...appstore, ...CONSOLE];

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '../src/db/catalog.generated.json');
fs.writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`);
console.log(`\n📦 ${all.length} juegos → ${path.relative(process.cwd(), file)}  (roblox ${roblox.length}, steam ${steam.length}, appstore ${appstore.length}, consola ${CONSOLE.length})`);
if (skipped.length) console.log(`\nOmitidos (${skipped.length}):\n  - ${skipped.join('\n  - ')}`);
process.exit(0);
