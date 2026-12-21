import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';

import { SkeletonChat, Text } from '@/components/ui';
import type { Message } from '@/lib/api-types';
import { formatDate, toIsoDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { MessageBubble } from './MessageBubble';

type Row = { type: 'msg'; m: Message; showSender: boolean } | { type: 'day'; key: string; label: string };

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = toIsoDate(new Date());
  const yesterday = toIsoDate(new Date(Date.now() - 86400000));
  const k = toIsoDate(d);
  return k === today ? 'Hoy' : k === yesterday ? 'Ayer' : formatDate(d);
}

export function MessageList({
  messages,
  meId,
  loading,
  onLoadOlder,
  parentView,
  onActions,
}: {
  messages: Message[];
  meId?: string;
  loading?: boolean;
  onLoadOlder?: () => Promise<boolean> | void;
  parentView?: boolean;
  /** chat extras: long-press / right-click on a bubble */
  onActions?: (m: Message) => void;
}) {
  const { theme } = useTheme();
  const [viewer, setViewer] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Inverted list: newest first.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      const prev = messages[i - 1];
      const newDay = !prev || toIsoDate(new Date(prev.createdAt)) !== toIsoDate(new Date(m.createdAt));
      if (newDay) out.push({ type: 'day', key: `d-${toIsoDate(new Date(m.createdAt))}`, label: dayLabel(m.createdAt) });
      const showSender = newDay || !prev || prev.sender?.id !== m.sender?.id || prev.kind === 'system' || prev.kind === 'parent_notice' || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 5 * 60_000;
      out.push({ type: 'msg', m, showSender });
    }
    return out.reverse();
  }, [messages]);

  if (loading && !messages.length) return <SkeletonChat />;

  return (
    <>
      <FlatList
        inverted
        data={rows}
        keyExtractor={(r) => (r.type === 'day' ? r.key : r.m.clientId && r.m.pending ? `c-${r.m.clientId}` : r.m.id)}
        renderItem={({ item }) =>
          item.type === 'day' ? (
            <View style={styles.day}>
              <View style={[styles.dayPill, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <Text variant="tiny">{item.label.toUpperCase()}</Text>
              </View>
            </View>
          ) : (
            <MessageBubble message={item.m} mine={!parentView && item.m.sender?.id === meId} showSender={item.showSender} onImagePress={setViewer} parentView={parentView} meId={meId} onActions={onActions} />
          )
        }
        contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 12 }}
        onEndReachedThreshold={0.3}
        onEndReached={async () => {
          if (!onLoadOlder || loadingOlder) return;
          setLoadingOlder(true);
          await onLoadOlder();
          setLoadingOlder(false);
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        initialNumToRender={20}
        windowSize={11}
        removeClippedSubviews
        ListEmptyComponent={
          <View style={{ padding: 32, alignItems: 'center', transform: [{ scaleY: -1 }] }}>
            <Text style={{ fontSize: 48 }}>👋</Text>
            <Text variant="h3" center>
              ¡Salúdalos!
            </Text>
            <Text muted center>
              Escribe el primer mensaje de la sala.
            </Text>
          </View>
        }
      />
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' }]} onPress={() => setViewer(null)} accessibilityLabel="Cerrar imagen">
          {viewer && <Image source={{ uri: viewer }} style={{ width: '94%', height: '80%', borderRadius: radius.md }} contentFit="contain" />}
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  day: { alignItems: 'center', marginVertical: 10 },
  dayPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 2 },
});
