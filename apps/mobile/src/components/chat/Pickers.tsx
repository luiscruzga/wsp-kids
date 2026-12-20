import { Gamepad2, Link2, Plus, Search } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AppModal, Button, Chip, Segmented, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { get, post } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Game, Paginated } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { GameCard, STICKER_EMOJI } from './MessageBubble';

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

/** Search the catalog, search Roblox, or type a game manually, then recommend it. */
export function GamePicker({ visible, onClose, onPick: onPickRaw }: { visible: boolean; onClose: () => void; onPick: (g: Game) => void }) {
  const toast = useToast();
  // Roblox search results that aren't in the catalog yet come as "roblox-<placeId>": persist first.
  const onPick = async (g: Game) => {
    if (!g.id.startsWith('roblox-')) return onPickRaw(g);
    try {
      const saved = await post<Game>('/v1/games', { name: g.name, platform: 'roblox', robloxPlaceId: g.robloxPlaceId ?? g.id.slice(7), url: g.url ?? undefined, description: g.description ?? undefined });
      onPickRaw(saved);
    } catch (e) {
      toast.error('No se pudo agregar', errorMessage(e));
    }
  };
  const [tab, setTab] = useState<'catalog' | 'roblox' | 'manual'>('catalog');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Game[]>([]);
  const [loading, setLoading] = useState(false);
  const [manual, setManual] = useState({ name: '', url: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || tab === 'manual') return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        if (tab === 'catalog') {
          const res = await get<Paginated<Game>>('/v1/games', { q, pageSize: 20, sort: 'recommendCount', order: 'desc' }, ctrl.signal);
          setItems(res.items);
        } else if (q.trim().length >= 2) {
          const res = await get<{ items: Game[] }>('/v1/games/roblox-search', { q }, ctrl.signal);
          setItems(res.items);
        } else setItems([]);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setItems([]);
      } finally {
        setLoading(false);
      }
    }, 280);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, tab, visible]);

  const saveManual = async () => {
    if (manual.name.trim().length < 2) return;
    setSaving(true);
    try {
      const url = manual.url.trim();
      const placeId = url.match(/roblox\.com\/games\/(\d+)/)?.[1];
      const g = await post<Game>('/v1/games', { name: manual.name.trim(), platform: placeId || /roblox/i.test(url) ? 'roblox' : 'other', url: url || undefined, robloxPlaceId: placeId });
      onPick(g);
      onClose();
      setManual({ name: '', url: '' });
    } catch (e) {
      toast.error('No se pudo agregar', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal visible={visible} onClose={onClose} title="Recomendar un juego" subtitle="Tus amigos verán una tarjeta con el botón Jugar" maxWidth={640}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'catalog', label: 'Populares', icon: Gamepad2 },
          { value: 'roblox', label: 'Roblox', icon: Search },
          { value: 'manual', label: 'Escribir', icon: Link2 },
        ]}
      />
      {tab !== 'manual' ? (
        <>
          <TextField type="search" icon={Search} placeholder={tab === 'roblox' ? 'Busca en Roblox: Adopt Me, Doors…' : 'Buscar juego'} value={q} onChangeText={setQ} autoFocus />
          <ScrollView horizontal={false} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
            {loading && !items.length
              ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={220} height={190} radius={radius.md} />)
              : items.map((g) => (
                  <Pressable
                    key={g.id}
                    onPress={() => {
                      onPick(g);
                      onClose();
                    }}
                    accessibilityLabel={`Recomendar ${g.name}`}
                    style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
                  >
                    <View pointerEvents="none">
                      <GameCard game={g} compact />
                    </View>
                  </Pressable>
                ))}
            {!loading && !items.length && (
              <Text muted center style={{ padding: 20 }}>
                {tab === 'roblox' && q.length < 2 ? 'Escribe al menos 2 letras' : 'No encontramos ese juego. Prueba en "Escribir".'}
              </Text>
            )}
          </ScrollView>
        </>
      ) : (
        <View style={{ gap: 12 }}>
          <TextField label="Nombre del juego" type="text" icon={Gamepad2} placeholder="Ej: Bloxburg" value={manual.name} onChangeText={(name) => setManual((m) => ({ ...m, name }))} />
          <TextField label="Link (opcional)" type="url" icon={Link2} placeholder="https://www.roblox.com/games/…" value={manual.url} onChangeText={(url) => setManual((m) => ({ ...m, url }))} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['Roblox', 'Minecraft', 'Fortnite', 'Among Us'].map((n) => (
              <Chip key={n} label={n} onPress={() => setManual((m) => ({ ...m, name: m.name || n }))} small />
            ))}
          </View>
          <Button label="Recomendar" icon={Plus} onPress={saveManual} loading={saving} disabled={manual.name.trim().length < 2} />
        </View>
      )}
    </AppModal>
  );
}
