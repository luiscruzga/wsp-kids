/** "Buscar en el chat": results from the server (paginated), tap one to jump to it in the conversation. */
import { Search } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Avatar, Button, EmptyState, SkeletonList, Text, TextField } from '@/components/ui';
import { useSearchMessages } from '@/hooks/queries';
import type { Message } from '@/lib/api-types';
import { formatChatStamp } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

/** Splits `text` around the matches of `q` (case and accents ignored) to highlight them. */
function highlight(text: string, q: string) {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const t = norm(text);
  const n = norm(q.trim());
  if (!n) return [{ s: text, hit: false }];
  const parts: { s: string; hit: boolean }[] = [];
  let i = 0;
  for (let at = t.indexOf(n); at >= 0; at = t.indexOf(n, at + n.length)) {
    if (at > i) parts.push({ s: text.slice(i, at), hit: false });
    parts.push({ s: text.slice(at, at + n.length), hit: true });
    i = at + n.length;
  }
  if (i < text.length) parts.push({ s: text.slice(i), hit: false });
  return parts;
}

export function ChatSearch({ roomId, visible, onClose, onPick }: { roomId: string; visible: boolean; onClose: () => void; onPick: (m: Message) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Message[]>([]);
  const res = useSearchMessages(roomId, q, page);

  // a little debounce while typing
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    if (!res.data || res.isPlaceholderData) return;
    setItems((prev) => (page === 1 ? res.data.items : [...prev, ...res.data.items.filter((m) => !prev.some((p) => p.id === m.id))]));
  }, [res.data, res.isPlaceholderData, page]);

  return (
    <AppModal visible={visible} onClose={onClose} title="Buscar en el chat" maxWidth={560}>
      <TextField type="search" icon={Search} placeholder="Escribe una palabra…" value={text} onChangeText={setText} autoFocus />
      {q.length < 2 ? (
        <Text muted center style={{ padding: 16 }}>
          Escribe al menos 2 letras 🔎
        </Text>
      ) : res.isLoading && !items.length ? (
        <SkeletonList count={4} />
      ) : !items.length ? (
        <EmptyState emoji="🙈" title="No encontramos nada" message="Prueba con otra palabra." />
      ) : (
        <View style={{ gap: 6 }}>
          <Text variant="tiny" muted>
            {res.data?.total === 1 ? '1 mensaje' : `${res.data?.total ?? items.length} mensajes`}
          </Text>
          {items.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => onPick(m)}
              accessibilityRole="button"
              accessibilityLabel={`Ir al mensaje de ${m.sender?.displayName ?? 'alguien'}: ${m.body}`}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ flexDirection: 'row', gap: 10, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: c.borderSoft, backgroundColor: pressed || hovered ? c.surfaceAlt : c.surface })}
            >
              <Avatar uri={m.sender?.avatarUrl} name={m.sender?.displayName} size={34} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text variant="bodyBold" numberOfLines={1} style={{ flex: 1 }}>
                    {m.sender?.displayName ?? 'Alguien'}
                  </Text>
                  <Text variant="tiny" muted>
                    {formatChatStamp(m.createdAt)}
                  </Text>
                </View>
                <Text variant="small" numberOfLines={3}>
                  {highlight(m.kind === 'poll' ? `📊 ${m.body}` : m.body, q).map((p, i) => (
                    <Text key={i} variant="small" style={p.hit ? { backgroundColor: palette.sunshine, color: palette.ink } : undefined}>
                      {p.s}
                    </Text>
                  ))}
                </Text>
              </View>
            </Pressable>
          ))}
          {res.data && page < res.data.totalPages && <Button label="Ver más" variant="ghost" loading={res.isFetching} onPress={() => setPage((p) => p + 1)} />}
        </View>
      )}
    </AppModal>
  );
}
