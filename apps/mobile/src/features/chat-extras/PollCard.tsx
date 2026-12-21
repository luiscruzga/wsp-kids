/** Poll bubble: live result bars with counts, percentages and (when not anonymous) voter avatars. */
import { BarChart3, Check, Lock } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { AvatarStack, Button, Text, useDialog, useToast } from '@/components/ui';
import { useClosePoll, useVotePoll } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Message, Poll } from '@/lib/api-types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { motion, palette, radius } from '@/theme/tokens';

function Bar({ pct, color }: { pct: number; color: string }) {
  const style = useAnimatedStyle(() => ({ width: withSpring(`${pct}%`, motion.spring) }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color, borderRadius: radius.sm - 2 }, style]} />;
}

export function PollCard({ message, meId, parentView }: { message: Message; meId?: string; parentView?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const dialog = useDialog();
  const poll = message.meta?.poll as Poll | undefined;
  const vote = useVotePoll(message.roomId);
  const close = useClosePoll(message.roomId);
  if (!poll) return <Text muted>📊 Encuesta</Text>;

  const canVote = !parentView && !poll.closed && !message.pending && !message.deletedAt;
  const mine = new Set(poll.myVotes);
  const total = poll.options.reduce((n, o) => n + o.votes, 0);
  const maxVotes = Math.max(0, ...poll.options.map((o) => o.votes));
  const showResults = parentView || poll.closed || mine.size > 0 || poll.creatorId === meId;

  const toggle = (id: string) => {
    if (!canVote || vote.isPending) return;
    const next = poll.multiple ? (mine.has(id) ? [...mine].filter((x) => x !== id) : [...mine, id]) : mine.has(id) ? [] : [id];
    vote.mutate({ id: message.id, optionIds: next }, { onError: (e) => toast.error('No se pudo votar', errorMessage(e)) });
  };

  const onClose = async () => {
    const ok = await dialog.confirm({ title: '¿Cerrar la encuesta?', message: 'Ya nadie podrá votar y quedarán los resultados finales.', confirmLabel: 'Cerrar encuesta' });
    if (ok) close.mutate(message.id, { onError: (e) => toast.error('No se pudo cerrar', errorMessage(e)) });
  };

  return (
    <View style={{ width: 280, maxWidth: '100%', gap: 10, padding: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <View style={{ width: 30, height: 30, borderRadius: radius.sm, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
          <BarChart3 size={16} color={palette.ink} strokeWidth={2.6} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyBold">{poll.question}</Text>
          <Text variant="tiny" muted>
            {poll.closed ? 'Cerrada' : poll.multiple ? 'Elige una o más' : 'Elige una'}
            {poll.anonymous ? ' · Anónima 🙈' : ''}
          </Text>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        {poll.options.map((o) => {
          const pct = total ? Math.round((o.votes / total) * 100) : 0;
          const picked = mine.has(o.id);
          const winner = poll.closed && o.votes > 0 && o.votes === maxVotes;
          return (
            <Pressable
              key={o.id}
              onPress={() => toggle(o.id)}
              disabled={!canVote}
              accessibilityRole={poll.multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: picked, disabled: !canVote }}
              accessibilityLabel={`${o.text}${showResults ? `, ${o.votes} votos, ${pct} por ciento` : ''}`}
              style={({ pressed }) => ({ gap: 4, transform: [{ scale: pressed ? 0.98 : 1 }] })}
            >
              <View style={{ minHeight: 40, borderRadius: radius.sm, borderWidth: 2, borderColor: picked ? c.primary : c.border, backgroundColor: c.bg, overflow: 'hidden', justifyContent: 'center' }}>
                {showResults && <Bar pct={pct} color={winner ? palette.mint : picked ? palette.sunshine : c.surfaceAlt} />}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
                  <View
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: poll.multiple ? 6 : 10,
                      borderWidth: 2,
                      borderColor: palette.ink,
                      backgroundColor: picked ? c.primary : '#fff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {picked && <Check size={12} color="#fff" strokeWidth={3.5} />}
                  </View>
                  <Text variant="bodyBold" style={{ flex: 1 }} color={showResults && (winner || picked) ? palette.ink : c.text}>
                    {o.text} {winner ? '🏆' : ''}
                  </Text>
                  {showResults && (
                    <Text variant="small" color={winner || picked ? palette.ink : c.text}>
                      {pct}% · {formatNumber(o.votes)}
                    </Text>
                  )}
                </View>
              </View>
              {showResults && !!o.voters?.length && <AvatarStack users={o.voters} size={18} max={8} />}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <Text variant="tiny" muted>
          {poll.totalVoters === 1 ? '1 persona votó' : `${formatNumber(poll.totalVoters)} personas votaron`}
          {!showResults && ' · Vota para ver los resultados'}
        </Text>
        {poll.closed ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Lock size={12} color={c.textMuted} />
            <Text variant="tiny" muted>
              Cerrada{poll.closedAt ? ` · ${formatDateTime(poll.closedAt)}` : ''}
            </Text>
          </View>
        ) : poll.closesAt ? (
          <Text variant="tiny" muted>
            Cierra {formatDateTime(poll.closesAt)}
          </Text>
        ) : null}
      </View>
      {!parentView && !poll.closed && poll.creatorId === meId && !message.deletedAt && <Button label="Cerrar encuesta" variant="ghost" size="sm" icon={Lock} onPress={onClose} loading={close.isPending} />}
    </View>
  );
}
