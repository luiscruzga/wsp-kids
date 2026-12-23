/**
 * GIF picker for the chat (GIPHY, rating G, checked again by the server when sent).
 * Before typing: popular searches in Pandi, my frequent GIFs and trending. Typing searches (debounced).
 * One virtualized grid (FlatList) so only the GIFs on screen are animating.
 */
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Flame, Search, Star } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { AppModal, Chip, EmptyState, Skeleton, Text, TextField } from '@/components/ui';
import { get } from '@/lib/api';
import type { GifHome, GifItem } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const COLS = 3;
const GAP = 8;

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useGifHome(enabled: boolean) {
  return useQuery({ queryKey: ['gifs', 'home'], queryFn: ({ signal }) => get<GifHome>('/v1/gifs/home', undefined, signal), enabled, staleTime: 5 * 60_000 });
}

function GifTile({ gif, size, onPress }: { gif: GifItem; size: number; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={gif.title ? `GIF ${gif.title}` : 'GIF'}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: radius.md, overflow: 'hidden', borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, transform: [{ scale: pressed ? 0.94 : 1 }] })}
    >
      <Image source={{ uri: gif.previewUrl }} recyclingKey={gif.id} style={{ width: '100%', height: '100%' }} contentFit="cover" autoplay cachePolicy="memory-disk" />
    </Pressable>
  );
}

export function GifPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (gif: GifItem, query: string | undefined) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width: winW, height: winH } = useWindowDimensions();
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim(), 350);
  const home = useGifHome(visible);
  const search = useQuery({
    queryKey: ['gifs', term],
    queryFn: ({ signal }) => get<{ enabled: boolean; items: GifItem[] }>('/v1/gifs', { q: term }, signal),
    enabled: visible && term.length > 0,
    staleTime: 10 * 60_000,
  });
  const [boxW, setBoxW] = useState(Math.min(winW, 600) - 40);
  const tile = Math.floor((boxW - GAP * (COLS - 1)) / COLS);

  const close = () => {
    setQ('');
    onClose();
  };
  const pick = (g: GifItem) => {
    onPick(g, term || undefined);
    close();
  };

  const searching = term.length > 0;
  const enabled = home.data?.enabled !== false;
  const items = searching ? (search.data?.items ?? []) : (home.data?.trending ?? []);
  const loading = searching ? search.isLoading : home.isLoading;
  const frequent = home.data?.frequent ?? [];

  const header = searching ? undefined : (
    <View style={{ gap: 10, paddingBottom: 8 }}>
      {!!home.data?.popularSearches.length && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Flame size={16} color={c.primary} />
            <Text variant="bodyBold">Más buscados</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
            {home.data.popularSearches.map((t) => (
              <Chip key={t} label={t} small onPress={() => setQ(t)} />
            ))}
          </ScrollView>
        </View>
      )}
      {frequent.length > 0 && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Star size={16} color={c.primary} />
            <Text variant="bodyBold">Tus frecuentes</Text>
          </View>
          <FlatList
            horizontal
            data={frequent}
            keyExtractor={(g) => g.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: GAP, paddingRight: 8 }}
            renderItem={({ item }) => <GifTile gif={item} size={Math.min(tile, 96)} onPress={() => pick(item)} />}
          />
        </View>
      )}
      <Text variant="bodyBold">Tendencias</Text>
    </View>
  );

  return (
    <AppModal visible={visible} onClose={close} title="GIFs" maxWidth={600} scroll={false}>
      <View style={{ gap: 10, height: Math.min(560, winH * 0.68) }} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
        <TextField type="search" icon={Search} placeholder="Busca un GIF…" value={q} onChangeText={setQ} />
        {!enabled ? (
          <EmptyState emoji="🎞️" title="Los GIFs aún no están activados" message="Mientras, prueba con stickers o emojis ✨" />
        ) : loading ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
            {Array.from({ length: 9 }, (_, i) => (
              <Skeleton key={i} width={tile} height={tile} radius={radius.md} />
            ))}
          </View>
        ) : (
          <FlatList
            key={`cols-${COLS}`}
            data={items}
            numColumns={COLS}
            keyExtractor={(g) => g.id}
            ListHeaderComponent={header}
            columnWrapperStyle={{ gap: GAP }}
            contentContainerStyle={{ gap: GAP, paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={9}
            windowSize={5}
            removeClippedSubviews
            renderItem={({ item }) => <GifTile gif={item} size={tile} onPress={() => pick(item)} />}
            ListEmptyComponent={searching ? <EmptyState emoji="🔍" title="No encontramos GIFs" message="Prueba con otra palabra." /> : undefined}
          />
        )}
        <Text variant="tiny" muted center>
          GIFs con tecnología GIPHY
        </Text>
      </View>
    </AppModal>
  );
}

/** A GIF in the chat: its own aspect ratio, max 220 wide, with a small "GIF" tag. */
export function GifMessage({ gif }: { gif: { id: string; url: string; width: number; height: number; title: string } }) {
  const { theme } = useTheme();
  const w = 220;
  const h = Math.round(Math.min(280, Math.max(110, (w * (gif.height || 200)) / (gif.width || 200))));
  return (
    <View style={{ width: w, height: h, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt }}>
      <Image source={{ uri: gif.url }} recyclingKey={gif.id} style={{ width: '100%', height: '100%' }} contentFit="cover" autoplay cachePolicy="memory-disk" accessibilityLabel={gif.title ? `GIF ${gif.title}` : 'GIF'} />
      <View style={{ position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.sm, backgroundColor: `${palette.ink}B3` }}>
        <Text variant="tiny" color={palette.cream}>
          GIF
        </Text>
      </View>
    </View>
  );
}
