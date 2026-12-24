import { useMe } from '@/hooks/queries';

/** Screens that count as "los juegos" (Aprender stays open). */
export const GAME_PATHS = /^\/app\/(arcade|games|taller|mundo|club|desfile|mascotas|tiendita)(\/|$)/;

/**
 * What the kid's adults paused (all false for adults). It comes from my own settings, so it also works offline;
 * `useSync` refreshes them within seconds when something changes. With the app paused, chat and games are too.
 */
export function useKidBlocks() {
  const me = useMe();
  const s = me.data?.role === 'child' ? me.data.settings : undefined;
  const app = !!s?.appBlocked;
  const chat = app || !!s?.chatBlocked;
  return {
    app,
    chat,
    games: app || !!s?.gamesBlocked,
    /** Messages and calls with this friend are paused. */
    friend: (id: string) => chat || !!s?.blockedFriendIds?.includes(id),
  };
}
