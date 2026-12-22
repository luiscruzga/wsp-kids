import { Plus, Search, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AppModal, Button, Chip, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { AddGameModal } from '@/features/games/AddGameModal';
import { SOURCE_META, useEnsureGame, useGameSearch, useTrending, type SearchSource } from '@/features/games/api';
import { GameTile } from '@/features/games/GameTile';
import { errorMessage } from '@/lib/api';
import type { Game, GameResult } from '@/lib/api-types';
import { radius } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { CATEGORIES as ARCADE_CATEGORIES, GAMES as ARCADE_GAMES } from '@/features/arcade/registry';
import type { Category as ArcadeCategory, GameDef as ArcadeGame } from '@/features/arcade/types';
import { TABLETOP_IDS } from '@/features/call/games/logic/mesa';

/** Sticker library (packs, favorites, recents, Mis stickers, sounds). Lives in features/stickers. */
export { StickerPicker } from '@/features/stickers/StickerPicker';

/** Lowercase without accents, for forgiving search ("ahorcado" ≈ "Ahorcádo"). */
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Games for a chat: first the Pandi Arcade (played right away from a "¡Juguemos!" card, also together in a call),
 * then games from outside (Roblox, Steam, celular…) to recommend. Search and filters apply to both lists.
 */
export function GamePicker({ visible, onClose, onPick, onPickArcade }: { visible: boolean; onClose: () => void; onPick: (g: Game) => void; onPickArcade?: (g: ArcadeGame) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const ensure = useEnsureGame();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<ArcadeCategory | 'all'>('all');
  const [source, setSource] = useState<SearchSource>('all');
  const [adding, setAdding] = useState(false);
  const query = norm(q);
  const searching = query.length >= 2;
  const search = useGameSearch(q, source, visible && searching);
  // without a search the chips still filter: trending of the chosen store ("Todo" = the pandilla's favorites)
  const trending = useTrending(source === 'all' ? 'pandi' : source, 18);
  const items: GameResult[] = searching ? (search.data?.items ?? []) : (trending.data ?? []);
  const loading = searching ? search.isLoading : trending.isLoading;

  const arcade = useMemo(
    () =>
      ARCADE_GAMES.filter((g) => (category === 'all' || g.category === category) && (!query || norm(`${g.title} ${g.tagline}`).includes(query))),
    [category, query],
  );

  const pick = async (r: GameResult) => {
    try {
      const g = await ensure(r);
      onPick(g);
      onClose();
    } catch (e) {
      toast.error('No se pudo recomendar', errorMessage(e));
    }
  };

  return (
    <AppModal visible={visible} onClose={onClose} title="Juegos" subtitle={onPickArcade ? 'Juega ahora con el Arcade o recomienda uno de afuera' : 'Tus amigos verán una tarjeta con el botón Jugar'} maxWidth={760}>
      <TextField type="search" icon={Search} placeholder="Busca un juego…" value={q} onChangeText={setQ} autoFocus />

      {onPickArcade && (
        <View style={{ gap: 10 }}>
          <Text variant="h3">🕹️ Arcade de Pandi</Text>
          <Text variant="small" muted>
            Se juegan aquí mismo. Los de mesa también se pueden jugar juntos en una llamada.
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {ARCADE_CATEGORIES.map((cat) => (
              <Chip key={cat.value} label={cat.label} selected={category === cat.value} onPress={() => setCategory(cat.value)} small />
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {arcade.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => {
                  onPickArcade(g);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel={`Invitar a jugar ${g.title}`}
                style={({ pressed, hovered }: any) => ({
                  width: 112,
                  borderRadius: radius.md,
                  borderWidth: 2,
                  borderColor: c.border,
                  backgroundColor: c.surface,
                  overflow: 'hidden',
                  boxShadow: hovered ? `3px 3px 0px ${c.shadow}` : undefined,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                })}
              >
                <View style={{ height: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: g.color, borderBottomWidth: 2, borderColor: c.border }}>
                  <Text style={{ fontSize: 30, lineHeight: 38 }}>{g.emoji}</Text>
                </View>
                <View style={{ padding: 8, gap: 2 }}>
                  <Text variant="small" numberOfLines={1}>
                    {g.title}
                  </Text>
                  {TABLETOP_IDS.includes(g.id) && (
                    <Text variant="tiny" muted numberOfLines={1}>
                      📹 En llamada
                    </Text>
                  )}
                </View>
              </Pressable>
            ))}
            {!arcade.length && (
              <Text muted style={{ padding: 8 }}>
                Ningún juego del Arcade se llama así.
              </Text>
            )}
          </View>
          <View style={{ height: 2, backgroundColor: c.borderSoft, marginVertical: 4 }} />
          <Text variant="h3">🌍 Recomendar otros juegos</Text>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(['all', 'roblox', 'steam', 'appstore', 'pandi'] as SearchSource[]).map((s) => (
          <Chip key={s} label={s === 'all' ? 'Todo' : `${SOURCE_META[s].emoji} ${SOURCE_META[s].label}`} selected={source === s} onPress={() => setSource(s)} small />
        ))}
      </ScrollView>
      {!searching && (
        <Text variant="small" muted>
          {source === 'all' ? '🔥 Los favoritos de la pandilla' : `🔥 Populares en ${SOURCE_META[source].label}`}
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', opacity: search.isFetching && searching ? 0.6 : 1 }}>
        {loading
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={190} height={190} radius={radius.lg} />)
          : items.map((g) => <GameTile key={g.id} game={g} width={190} action={<Button label="Recomendar" icon={Send} size="sm" onPress={() => pick(g)} />} />)}
        {!loading && !items.length && (
          <Text muted center style={{ padding: 16 }}>
            {searching ? 'No lo encontramos (o no es apto para peques).' : 'No hay juegos para mostrar aquí.'}
          </Text>
        )}
      </View>
      <Button label={searching ? `Agregar “${q.trim()}”` : 'Agregar un juego que no está'} icon={Plus} variant="secondary" onPress={() => setAdding(true)} />
      <AddGameModal
        visible={adding}
        onClose={() => setAdding(false)}
        initialName={searching ? q.trim() : ''}
        onAdded={(g) => {
          onPick(g);
          onClose();
        }}
      />
    </AppModal>
  );
}
