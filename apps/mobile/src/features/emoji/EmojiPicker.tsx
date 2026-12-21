/** Full emoji picker for the composer: every Unicode group, Spanish search, skin tones, recents and Noto animated emoji. */
import { Image } from 'expo-image';
import { Search } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Skeleton, Text, TextField } from '@/components/ui';
import { notoGif } from '@/features/rooms/RoomIcon';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { ANIMATED_CODEPOINTS, emojiFromCodepoint } from './big-emoji';
import { loadEmojiGroups, normalize, withTone, type EmojiGroup, type EmojiItem } from './emoji-data';

const CELL = 44;
const RECENTS_KEY = 'emoji-recents';
const TONE_KEY = 'emoji-tone';
const MAX_RECENTS = 32;
const TONES = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];

type Tab = 'recent' | 'animated' | number;

export function EmojiPicker({ onInsert, onSendAnimated, height = 320 }: { onInsert: (emoji: string) => void; onSendAnimated: (emoji: string) => void; height?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>(0);
  const [q, setQ] = useState('');
  const [tone, setTone] = useState(0);
  const [toneOpen, setToneOpen] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let alive = true;
    loadEmojiGroups()
      .then((g) => alive && setGroups(g))
      .catch(() => alive && setFailed(true));
    prefs.get(RECENTS_KEY).then((v) => {
      if (!alive || !v) return;
      try {
        const list = JSON.parse(v) as string[];
        setRecents(list);
        if (list.length) setTab('recent');
      } catch {
        /* ignore */
      }
    });
    prefs.get(TONE_KEY).then((v) => alive && v && setTone(Number(v) || 0));
    return () => {
      alive = false;
    };
  }, []);

  const pick = (emoji: string) => {
    onInsert(emoji);
    const next = [emoji, ...recents.filter((r) => r !== emoji)].slice(0, MAX_RECENTS);
    setRecents(next);
    prefs.set(RECENTS_KEY, JSON.stringify(next)).catch(() => {});
  };

  const chooseTone = (t: number) => {
    setTone(t);
    setToneOpen(false);
    prefs.set(TONE_KEY, String(t)).catch(() => {});
  };

  const cols = Math.max(6, Math.floor((width - 16) / CELL));
  const query = normalize(q);

  // emoji strings for the current view
  const list = useMemo<string[]>(() => {
    if (!groups) return [];
    if (query) {
      const out: string[] = [];
      const words = query.split(/\s+/);
      for (const g of groups) for (const it of g.items) if (words.every((w) => it.k.includes(w))) out.push(withTone(it, tone));
      return out.slice(0, 400);
    }
    if (tab === 'recent' || tab === 'animated') return recents;
    return (groups.find((g) => g.id === tab)?.items ?? []).map((it: EmojiItem) => withTone(it, tone));
  }, [groups, query, tab, tone, recents]);

  const rows = useMemo(() => {
    const out: string[][] = [];
    for (let i = 0; i < list.length; i += cols) out.push(list.slice(i, i + cols));
    return out;
  }, [list, cols]);

  const animatedRows = useMemo(() => {
    const perRow = Math.max(4, Math.floor((width - 16) / 64));
    const out: string[][] = [];
    for (let i = 0; i < ANIMATED_CODEPOINTS.length; i += perRow) out.push(ANIMATED_CODEPOINTS.slice(i, i + perRow));
    return out;
  }, [width]);

  const tabs: { id: Tab; icon: string; label: string }[] = [
    { id: 'recent', icon: '🕘', label: 'Recientes' },
    { id: 'animated', icon: '✨', label: 'Animados' },
    ...(groups ?? []).map((g) => ({ id: g.id as Tab, icon: g.icon, label: g.title })),
  ];
  const title = query ? 'Resultados' : tabs.find((t) => t.id === tab)?.label ?? '';

  return (
    <Animated.View entering={FadeIn.duration(150)} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, borderTopWidth: 2, borderTopColor: c.borderSoft, backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingTop: 8 }}>
        <View style={{ flex: 1 }}>
          <TextField type="search" icon={Search} value={q} onChangeText={setQ} placeholder="Buscar emoji: gato, risa, pizza…" accessibilityLabel="Buscar emoji" />
        </View>
        <Pressable
          onPress={() => setToneOpen(!toneOpen)}
          accessibilityRole="button"
          accessibilityLabel="Tono de piel"
          style={{ width: 46, height: 46, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}
        >
          <Text style={{ fontSize: 24 }}>{TONES[tone]}</Text>
        </Pressable>
      </View>
      {toneOpen && (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6, paddingHorizontal: 8, paddingTop: 6 }}>
          {TONES.map((t, i) => (
            <Pressable
              key={t}
              onPress={() => chooseTone(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: tone === i }}
              accessibilityLabel={i === 0 ? 'Tono amarillo' : `Tono de piel ${i}`}
              style={{ width: 40, height: 40, borderRadius: radius.sm, borderWidth: 2, borderColor: tone === i ? c.border : 'transparent', backgroundColor: tone === i ? c.surfaceAlt : 'transparent', alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 24 }}>{t}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!query && (
        <View style={{ height: 50, flexShrink: 0 }}>
        <FlatList
          horizontal
          data={tabs}
          keyExtractor={(t) => String(t.id)}
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0, height: 50 }}
          contentContainerStyle={{ gap: 4, paddingHorizontal: 8, paddingVertical: 6, alignItems: 'center' }}
          renderItem={({ item }) => {
            const sel = item.id === tab;
            return (
              <Pressable
                onPress={() => setTab(item.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: sel }}
                accessibilityLabel={item.label}
                style={{ width: 40, height: 36, borderRadius: radius.sm, borderWidth: 2, borderColor: sel ? c.border : 'transparent', backgroundColor: sel ? c.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 20 }}>{item.icon}</Text>
              </Pressable>
            );
          }}
        />
        </View>
      )}
      <Text variant="tiny" muted style={{ paddingHorizontal: 12, paddingBottom: 2 }}>
        {title.toUpperCase()}
      </Text>
      {!groups && !failed && tab !== 'animated' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 10 }}>
          {Array.from({ length: 24 }, (_, i) => (
            <Skeleton key={i} width={34} height={34} radius={10} />
          ))}
        </View>
      ) : failed && tab !== 'animated' ? (
        <Text muted center style={{ padding: 20 }}>
          No pudimos cargar los emojis 😕. Revisa tu internet.
        </Text>
      ) : tab === 'animated' && !query ? (
        <FlatList
          data={animatedRows}
          keyExtractor={(r) => r[0]!}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 8 }}
          renderItem={({ item }) => (
            <View style={{ flexDirection: 'row' }}>
              {item.map((cp) => (
                <Pressable
                  key={cp}
                  onPress={() => onSendAnimated(emojiFromCodepoint(cp))}
                  accessibilityRole="button"
                  accessibilityLabel={`Enviar emoji animado ${emojiFromCodepoint(cp)}`}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ width: 64, height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: hovered || pressed ? c.surfaceAlt : 'transparent', transform: [{ scale: pressed ? 0.9 : 1 }] })}
                >
                  <Image source={{ uri: notoGif(cp) }} style={{ width: 48, height: 48 }} contentFit="contain" autoplay={Platform.OS !== 'web' ? true : undefined} />
                </Pressable>
              ))}
            </View>
          )}
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r, i) => `${i}-${r[0]}`}
          initialNumToRender={8}
          windowSize={5}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 8 }}
          getItemLayout={(_, i) => ({ length: CELL, offset: CELL * i, index: i })}
          ListEmptyComponent={
            <Text muted center style={{ padding: 20 }}>
              {query ? 'No encontramos ese emoji 🔍' : 'Aquí aparecerán los emojis que más uses 💛'}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={{ flexDirection: 'row', height: CELL }}>
              {item.map((e, i) => (
                <Pressable
                  key={`${e}-${i}`}
                  onPress={() => pick(e)}
                  accessibilityRole="button"
                  accessibilityLabel={e}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: hovered || pressed ? c.surfaceAlt : 'transparent', transform: [{ scale: pressed ? 0.85 : 1 }] })}
                >
                  <Text style={{ fontSize: 28, lineHeight: 36 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
          )}
        />
      )}
    </Animated.View>
  );
}
