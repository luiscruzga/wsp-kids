/** Room icon picker: emojis, animated emojis, game art, GIFs and photos. */
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { ImagePlus, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AppModal, Button, Segmented, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { uploadPublicImage, useGameSearch, useTrending } from '@/features/games/api';
import { get, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { GifItem } from '@/lib/api-types';
import { pickImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { notoGif } from './RoomIcon';

export interface IconChoice {
  emoji?: string;
  iconUrl: string | null;
}

const EMOJI_GROUPS: { title: string; items: string[] }[] = [
  { title: 'Juegos', items: ['🎮', '🕹️', '👾', '🎲', '🧩', '♟️', '🎯', '🏆', '🥇', '⚔️', '🛡️', '💎', '🪙', '⛏️', '🧱', '🗺️'] },
  { title: 'Memes y caras', items: ['😂', '🤣', '😎', '🤪', '🥳', '🤩', '😱', '🤯', '🫠', '🙃', '😏', '🤓', '🗿', '💀', '👀', '🤡', '😈', '👻', '🤖', '👽', '💩', '🫡', '🥶', '🤠'] },
  { title: 'Animales', items: ['🦄', '🐶', '🐱', '🐼', '🦊', '🐸', '🐵', '🦁', '🐯', '🐨', '🐰', '🐹', '🐧', '🐢', '🦖', '🐙', '🦈', '🐝', '🦋', '🐉'] },
  { title: 'Cosas', items: ['⚡', '🌈', '🔥', '⭐', '🌙', '🚀', '🍕', '🍩', '🧁', '🍦', '⚽', '🏀', '🎸', '🎨', '🎧', '📸', '🌸', '🍀', '💖', '🎉'] },
];

export const ANIMATED = ['1f602', '1f923', '1f60e', '1f973', '1f929', '1f60d', '1f92a', '1f631', '1f62d', '1f914', '1f60b', '1f971', '1f480', '1f47b', '1f921', '1f916', '1f47d', '1f47e', '1f4a9', '1f648', '1f525', '1f4a5', '1f4af', '1f389', '1f38a', '1f388', '1f382', '1f680', '1f6f8', '1fa90', '1f308', '2b50', '1f31f', '26a1', '1f30a', '1f340', '1f48e', '1f451', '1f3c6', '26bd', '1f3af', '1f3b8', '1f355', '1f369', '1f37f', '1f984', '1f431', '1f43c', '1f98a', '1f438', '1f412', '1f981', '1f427', '1f422', '1f996', '1f40d', '1f419', '1f42c', '1f41d', '1f98b', '1f496', '1f44d', '1f44f', '1f64c'];

type Tab = 'emoji' | 'animated' | 'games' | 'gifs' | 'photo';

/** Pick a photo and upload it; null if the kid cancels. Outside the component so the React Compiler can optimize it. */
async function pickAndUpload(onStart: () => void): Promise<string | null> {
  const img = await pickImage();
  if (!img) return null;
  onStart();
  const media = await uploadPublicImage(img);
  return media.url;
}

function Cell({ selected, onPress, children, label }: { selected?: boolean; onPress: () => void; children: React.ReactNode; label: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 64, height: 64, borderRadius: radius.md, borderWidth: 2, borderColor: selected ? c.border : 'transparent', backgroundColor: selected ? c.surfaceAlt : c.bgAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      {children}
    </Pressable>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>{children}</View>;
}

export function IconPicker({ visible, onClose, value, onChange }: { visible: boolean; onClose: () => void; value: IconChoice & { emoji: string }; onChange: (v: IconChoice) => void }) {
  const toast = useToast();
  const me = useMe();
  const canPhoto = me.data?.role !== 'child' || me.data.settings?.canImages !== false;
  const [tab, setTab] = useState<Tab>('emoji');
  const [q, setQ] = useState('');
  const [uploading, setUploading] = useState(false);
  const games = useTrending('pandi', 30);
  const gameSearch = useGameSearch(q, 'all', visible && tab === 'games');
  const gifs = useQuery({
    queryKey: ['gifs', q.trim()],
    queryFn: ({ signal }) => get<{ enabled: boolean; items: GifItem[] }>('/v1/gifs', { q: q.trim() }, signal),
    enabled: visible && tab === 'gifs',
    staleTime: 10 * 60_000,
  });

  const choose = (v: IconChoice) => {
    onChange(v);
    onClose();
  };

  const gameItems = q.trim().length >= 2 ? (gameSearch.data?.items ?? []) : (games.data ?? []);

  return (
    <AppModal visible={visible} onClose={onClose} title="Ícono de la sala" subtitle="Emoji, juego, meme o GIF" maxWidth={620}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Segmented
          value={tab}
          onChange={(t) => {
            setTab(t);
            setQ('');
          }}
          options={[
            { value: 'emoji', label: '😀 Emojis' },
            { value: 'animated', label: '✨ Animados' },
            { value: 'games', label: '🎮 Juegos' },
            { value: 'gifs', label: '🤣 GIFs' },
            ...(canPhoto ? [{ value: 'photo' as const, label: '📷 Foto' }] : []),
          ]}
        />
      </ScrollView>

      {(tab === 'games' || tab === 'gifs') && <TextField type="search" icon={Search} placeholder={tab === 'games' ? 'Busca un juego…' : 'Busca un meme o GIF…'} value={q} onChangeText={setQ} />}

      {tab === 'emoji' &&
        EMOJI_GROUPS.map((g) => (
          <View key={g.title} style={{ gap: 6 }}>
            <Text variant="small" muted>
              {g.title}
            </Text>
            <Grid>
              {g.items.map((e) => (
                <Cell key={e} label={e} selected={!value.iconUrl && value.emoji === e} onPress={() => choose({ emoji: e, iconUrl: null })}>
                  <Text style={{ fontSize: 32, lineHeight: 40 }}>{e}</Text>
                </Cell>
              ))}
            </Grid>
          </View>
        ))}

      {tab === 'animated' && (
        <Grid>
          {ANIMATED.map((cp) => {
            const url = notoGif(cp);
            return (
              <Cell key={cp} label={`Emoji animado ${String.fromCodePoint(parseInt(cp, 16))}`} selected={value.iconUrl === url} onPress={() => choose({ emoji: String.fromCodePoint(parseInt(cp, 16)), iconUrl: url })}>
                <Image source={{ uri: url }} style={{ width: 48, height: 48 }} contentFit="contain" autoplay />
              </Cell>
            );
          })}
        </Grid>
      )}

      {tab === 'games' && (
        <Grid>
          {(games.isLoading || gameSearch.isLoading) && !gameItems.length
            ? Array.from({ length: 10 }, (_, i) => <Skeleton key={i} width={64} height={64} radius={radius.md} />)
            : gameItems
                .filter((g) => g.thumbnailUrl)
                .map((g) => (
                  <Cell key={g.id} label={g.name} selected={value.iconUrl === g.thumbnailUrl} onPress={() => choose({ emoji: '🎮', iconUrl: g.thumbnailUrl })}>
                    <Image source={{ uri: g.thumbnailUrl! }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  </Cell>
                ))}
        </Grid>
      )}

      {tab === 'gifs' &&
        (gifs.data && !gifs.data.enabled ? (
          <Text muted center style={{ padding: 16 }}>
            Los GIFs aún no están activados. Mientras, prueba los emojis animados ✨
          </Text>
        ) : (
          <Grid>
            {gifs.isLoading
              ? Array.from({ length: 12 }, (_, i) => <Skeleton key={i} width={64} height={64} radius={radius.md} />)
              : gifs.data?.items.map((g) => (
                  <Cell key={g.id} label={g.title || 'GIF'} selected={value.iconUrl === g.url} onPress={() => choose({ emoji: '🤣', iconUrl: g.url })}>
                    <Image source={{ uri: g.previewUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" autoplay />
                  </Cell>
                ))}
          </Grid>
        ))}
      {tab === 'gifs' && gifs.data?.enabled && (
        <Text variant="tiny" muted center>
          GIFs con tecnología GIPHY
        </Text>
      )}

      {tab === 'photo' && (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 12 }}>
          <Text muted center>
            Elige una foto o captura (sin caras de personas, ¡mejor algo divertido!).
          </Text>
          <Button
            label="Elegir foto"
            icon={ImagePlus}
            loading={uploading}
            onPress={async () => {
              try {
                const url = await pickAndUpload(() => setUploading(true));
                if (url) choose({ emoji: '🖼️', iconUrl: url });
              } catch (e) {
                toast.error('No se pudo subir', errorMessage(e));
              }
              setUploading(false);
            }}
          />
        </View>
      )}

      {!!value.iconUrl && <Button label="Quitar imagen y usar emoji" variant="ghost" size="sm" onPress={() => choose({ emoji: value.emoji, iconUrl: null })} />}
    </AppModal>
  );
}
