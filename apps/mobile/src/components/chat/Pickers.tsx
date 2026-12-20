import { Plus, Search, Send } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AppModal, Button, Chip, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { AddGameModal } from '@/features/games/AddGameModal';
import { SOURCE_META, useEnsureGame, useGameSearch, useTrending, type SearchSource } from '@/features/games/api';
import { GameTile } from '@/features/games/GameTile';
import { errorMessage } from '@/lib/api';
import type { Game, GameResult } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { STICKER_EMOJI } from './MessageBubble';

export const STICKERS = Object.keys(STICKER_EMOJI);

export function StickerPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (s: string) => void }) {
  const { theme } = useTheme();
  return (
    <AppModal visible={visible} onClose={onClose} title="Stickers" maxWidth={440}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {STICKERS.map((s) => (
          <Pressable
            key={s}
            onPress={() => {
              onPick(s);
              onClose();
            }}
            accessibilityLabel={`Sticker ${s}`}
            style={({ pressed, hovered }: any) => ({
              width: 64,
              height: 64,
              borderRadius: radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: hovered || pressed ? theme.colors.surfaceAlt : 'transparent',
              transform: [{ scale: pressed ? 1.2 : 1 }, { rotate: pressed ? '-8deg' : '0deg' }],
            })}
          >
            <Text style={{ fontSize: 40, lineHeight: 48 }}>{STICKER_EMOJI[s]}</Text>
          </Pressable>
        ))}
      </View>
    </AppModal>
  );
}

/** Search the catalog and the stores (Roblox, Steam, celular) or add a game, then recommend it. */
export function GamePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (g: Game) => void }) {
  const toast = useToast();
  const ensure = useEnsureGame();
  const [q, setQ] = useState('');
  const [source, setSource] = useState<SearchSource>('all');
  const [adding, setAdding] = useState(false);
  const searching = q.trim().length >= 2;
  const search = useGameSearch(q, source, visible && searching);
  const popular = useTrending('pandi', 18);
  const items: GameResult[] = searching ? (search.data?.items ?? []) : (popular.data ?? []);
  const loading = searching ? search.isLoading : popular.isLoading;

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
    <AppModal visible={visible} onClose={onClose} title="Recomendar un juego" subtitle="Tus amigos verán una tarjeta con el botón Jugar" maxWidth={720}>
      <TextField type="search" icon={Search} placeholder="Busca en Roblox, Steam, celular…" value={q} onChangeText={setQ} autoFocus />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(['all', 'roblox', 'steam', 'appstore', 'pandi'] as SearchSource[]).map((s) => (
          <Chip key={s} label={s === 'all' ? 'Todo' : `${SOURCE_META[s].emoji} ${SOURCE_META[s].label}`} selected={source === s} onPress={() => setSource(s)} small />
        ))}
      </ScrollView>
      {!searching && (
        <Text variant="small" muted>
          🔥 Los favoritos de la pandilla
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', opacity: search.isFetching && searching ? 0.6 : 1 }}>
        {loading
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={190} height={190} radius={radius.lg} />)
          : items.map((g) => <GameTile key={g.id} game={g} width={190} onPress={() => pick(g)} action={<Button label="Recomendar" icon={Send} size="sm" onPress={() => pick(g)} />} />)}
        {!loading && !items.length && (
          <Text muted center style={{ padding: 16 }}>
            {searching ? 'No lo encontramos (o no es apto para peques).' : 'Escribe para buscar.'}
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
