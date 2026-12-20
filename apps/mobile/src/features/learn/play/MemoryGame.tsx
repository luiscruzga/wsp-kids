import { useEffect, useMemo, useReducer } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FlipInYLeft, useReducedMotion } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { memoryDone, memoryInit, memoryReducer, memoryScore, memoryStars } from '../logic/memory';
import { pairPool } from '../logic/pool';
import { learnFx } from '../ui/fx';
import { Pill } from '../ui/kit';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

export default function MemoryGame({ pack, seed, paused, onFinish }: GameProps) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const pool = useMemo(() => pairPool(pack), [pack]);
  const [s, dispatch] = useReducer(memoryReducer, null, () => memoryInit(pool, seed, width < 420 ? 6 : 8));
  const cols = width < 420 ? 3 : 4;
  const gap = 10;
  const avail = Math.min(width, 720) - 32;
  const cardW = Math.floor((avail - gap * (cols - 1)) / cols);

  useEffect(() => {
    if (s.open.length !== 2) return;
    const t = setTimeout(() => dispatch({ type: 'hide' }), 950);
    return () => clearTimeout(t);
  }, [s.open]);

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
      <Text variant="small" muted>
        Da vuelta dos tarjetas: una palabra y su significado. 🔵 = palabra · 🩷 = significado
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {s.cards.map((card, i) => {
          const open = s.open.includes(i);
          const matched = s.matched.includes(card.pairId);
          const shown = open || matched;
          const bg = matched ? palette.mint : shown ? (card.side === 'a' ? palette.sky : palette.bubblegum) : palette.sunshine;
          return (
            <Pressable
              key={card.key}
              accessibilityRole="button"
              accessibilityLabel={shown ? card.text : 'Tarjeta tapada'}
              disabled={paused || shown || s.open.length >= 2}
              onPress={() => {
                learnFx.tap();
                const other = s.open[0];
                if (other !== undefined && s.cards[other]!.pairId === card.pairId) learnFx.good();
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
