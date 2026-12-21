import { Eye } from 'lucide-react-native';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FlipInYLeft, useReducedMotion } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { memoryDone, memoryInit, memoryReducer, memoryScore, memoryStars } from '../logic/memory';
import { pairPool } from '../logic/pool';
import { learnFx } from '../ui/fx';
import { BurstOnChange } from '../ui/effects';
import { Pill, ProgressBar } from '../ui/kit';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

export default function MemoryGame({ pack, seed, paused, onFinish, pace }: GameProps) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const pool = useMemo(() => pairPool(pack), [pack]);
  const [s, dispatch] = useReducer(memoryReducer, null, () => memoryInit(pool, seed, width < 420 ? 6 : 8));
  const cols = width < 420 ? 3 : 4;
  const gap = 10;
  const avail = Math.min(width, 720) - 32;
  const cardW = Math.floor((avail - gap * (cols - 1)) / cols);

  // look time: all cards face up at the start, plus 2 "Mirar otra vez" peeks
  const [peekLeft, setPeekLeft] = useState(2);
  const [peekUntil, setPeekUntil] = useState(() => Date.now() + pace.memoryPreviewMs);
  const [now, setNow] = useState(() => Date.now());
  const [peekTotal, setPeekTotal] = useState(pace.memoryPreviewMs);
  const peeking = now < peekUntil;
  useEffect(() => {
    if (!peeking || paused) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [peeking, paused, peekUntil]);
  const peek = () => {
    if (peeking || peekLeft <= 0) return;
    learnFx.tap();
    setPeekLeft((n) => n - 1);
    setNow(Date.now());
    const ms = Math.max(1500, pace.memoryPreviewMs / 2);
    setPeekTotal(ms);
    setPeekUntil(Date.now() + ms);
  };

  useEffect(() => {
    if (s.open.length !== 2) return;
    const t = setTimeout(() => dispatch({ type: 'hide' }), pace.mismatchMs);
    return () => clearTimeout(t);
  }, [s.open, pace.mismatchMs]);

  useFinishWhen(
    memoryDone(s),
    () => {
      const missed = Object.entries(s.misses)
        .filter(([, n]) => n >= 2)
        .map(([id]) => id);
      return { score: memoryScore(s), correct: s.pairs, total: s.pairs, missedIds: missed, stars: memoryStars(s), headline: `¡Lo lograste en ${s.moves} intentos!` };
    },
    onFinish,
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Pill>
          <Text variant="small">Parejas {s.matched.length}/{s.pairs}</Text>
        </Pill>
        <Pill>
          <Text variant="small">Intentos {s.moves}</Text>
        </Pill>
      </View>
      {peeking ? (
        <View style={{ gap: 6 }}>
          <Text variant="bodyBold">👀 ¡Mira bien dónde está cada una! {Math.ceil((peekUntil - now) / 1000)}…</Text>
          <ProgressBar value={(peekUntil - now) / peekTotal} color={palette.sky} height={10} />
          <Button label="¡Listo, a jugar!" size="sm" variant="secondary" onPress={() => setPeekUntil(0)} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text variant="small" muted style={{ flex: 1, minWidth: 200 }}>
            Da vuelta dos tarjetas: una palabra y su significado. 🔵 = palabra · 🩷 = significado
          </Text>
          {peekLeft > 0 && s.matched.length < s.pairs && <Button label={`Mirar otra vez (${peekLeft})`} icon={Eye} size="sm" variant="ghost" onPress={peek} />}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        <BurstOnChange trigger={s.matched.length ? `m${s.matched.length}` : null} emoji={s.matched.length === s.pairs ? '🎉' : '✨'} big={s.matched.length === s.pairs} />
        {s.cards.map((card, i) => {
          const open = s.open.includes(i);
          const matched = s.matched.includes(card.pairId);
          const shown = open || matched || peeking;
          const bg = matched ? palette.mint : shown ? (card.side === 'a' ? palette.sky : palette.bubblegum) : palette.sunshine;
          return (
            <Pressable
              key={card.key}
              accessibilityRole="button"
              accessibilityLabel={shown ? card.text : 'Tarjeta tapada'}
              disabled={paused || peeking || shown || s.open.length >= 2}
              onPress={() => {
                learnFx.tap();
                const other = s.open[0];
                if (other !== undefined && s.cards[other]!.pairId === card.pairId) learnFx.good();
                else if (other !== undefined) learnFx.bad();
                dispatch({ type: 'flip', index: i });
              }}
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}
            >
              <View
                style={{
                  width: cardW,
                  height: Math.max(84, cardW * 0.8),
                  borderRadius: radius.md,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 6,
                  boxShadow: matched ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
                  opacity: matched ? 0.8 : 1,
                }}
              >
                {shown ? (
                  <Animated.View key="front" entering={reduced ? undefined : FlipInYLeft.duration(220)}>
                    <Text variant={card.text.length > 28 ? 'tiny' : 'small'} color={palette.ink} center numberOfLines={5}>
                      {card.text}
                    </Text>
                  </Animated.View>
                ) : (
                  <Text style={{ fontSize: 28, lineHeight: 34 }}>{pack.theme.emoji || '❔'}</Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
