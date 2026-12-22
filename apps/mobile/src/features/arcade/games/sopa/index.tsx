import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { BoardFrame, formatClock, HudRow, StatPill, useGameClock, useStage } from '../../ui/kit';
import { juice } from '../../fx/juice';
import { generate, lineCells, matchSelection, snapLine, starsFor, THEMES, type SopaState } from './logic';

const FOUND_COLORS = [palette.mint, palette.sky, palette.bubblegum, palette.tangerine, palette.lime, palette.grape, palette.sunshine];

function Sopa({ setup, resume, onSave, onFinish, paused, fx }: GameProps) {
  const { theme } = useTheme();
  const themeKey = setup.variant ?? 'animales';
  const [st, setSt] = useState<SopaState>(() => (resume as SopaState | undefined) ?? generate(themeKey, setup.difficulty, setup.seed));
  const [sel, setSel] = useState<number[]>([]);
  const [first, setFirst] = useState<number | null>(null);
  const allFound = st.found.every(Boolean);
  const [secs] = useGameClock(paused, !allFound, st.time);
  const stage = useStage();
  const done = useRef(false);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  const selRef = useRef<number[]>([]);
  const select = (cells: number[]) => {
    const prev = selRef.current;
    if (prev.length === cells.length && prev[0] === cells[0] && prev[prev.length - 1] === cells[cells.length - 1]) return;
    selRef.current = cells;
    setSel(cells);
  };

  const n = st.size;
  const cell = stage.ready ? Math.max(24, Math.min(48, Math.floor((Math.min(stage.width, stage.height) - 20) / n))) : 0;

  useEffect(() => {
    if (allFound && !done.current) {
      done.current = true;
      onSave(null);
      fx.win();
      const t = setTimeout(() => onFinish({ won: true, time: secs, stars: starsFor(setup.difficulty, secs), summary: `¡Encontraste las ${st.words.length} palabras en ${formatClock(secs)}! 🔎` }), 900);
      return () => clearTimeout(t);
    }
    if (!allFound && st.found.some(Boolean)) onSave({ ...st, time: secs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st]);

  const commit = (cells: number[]) => {
    const w = matchSelection(st, cells);
    if (w >= 0) {
      const found = st.found.slice();
      found[w] = true;
      setSt({ ...st, found, time: secs });
      fx.good();
      fx.play('match');
      juice.popup(`¡${st.words[w].word}!`, undefined, undefined, { color: '#2EC4A6', big: true });
      return true;
    }
    if (cells.length > 1) fx.bad();
    return false;
  };

  const cellAt = (x: number, y: number) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    if (cx < 0 || cy < 0 || cx >= n || cy >= n) return -1;
    return cy * n + cx;
  };

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    enabled: !paused && !allFound && cell > 0,
    onBegin: (e) => {
      const c = cellAt(e.x, e.y);
      start.current = c >= 0 ? c : null;
      moved.current = false;
      if (c >= 0) select([c]);
    },
    onUpdate: (e) => {
      const a = start.current;
      if (a === null) return;
      const line = snapLine(n, a, e.x / cell, e.y / cell);
      if (line.length > 1) moved.current = true;
      select(line);
    },
    onFinalize: () => {
      const a = start.current;
      start.current = null;
      if (a === null) return;
      if (moved.current) {
        const cur = selRef.current;
        select([]);
        commit(cur);
        setFirst(null);
        return;
      }
      // Tap fallback: tap the first letter, then the last one.
      if (first === null || first === a) {
        setFirst(first === a ? null : a);
        select(first === a ? [] : [a]);
        fx.tap();
        return;
      }
      const line = lineCells(n, first, a);
      setFirst(null);
      select([]);
      if (line) commit(line);
      else fx.bad();
    },
  });

  // color per cell from found words
  const colorOf: (string | undefined)[] = new Array(n * n).fill(undefined);
  st.words.forEach((w, i) => {
    if (st.found[i]) w.cells.forEach((c) => (colorOf[c] = FOUND_COLORS[i % FOUND_COLORS.length]));
  });
  const selSet = new Set(sel);

  return (
    <View style={{ flex: 1, gap: 10, padding: 8 }}>
      <HudRow>
        <StatPill icon={THEMES[st.theme]?.emoji ?? '🔎'} label="Encontradas" value={`${st.found.filter(Boolean).length}/${st.words.length}`} color={palette.sunshine} />
        <StatPill icon="⏱" label="Tiempo" value={formatClock(secs)} />
      </HudRow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {st.words.map((w, i) => (
          <View
            key={w.word}
            accessible
            accessibilityLabel={`${w.word}${st.found[i] ? ', encontrada' : ''}`}
            style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: st.found[i] ? FOUND_COLORS[i % FOUND_COLORS.length] : theme.colors.surface }}
          >
            <Text variant="small" color={st.found[i] ? palette.ink : theme.colors.text} style={st.found[i] ? { textDecorationLine: 'line-through' } : undefined}>
              {w.word}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {cell > 0 && (
          <BoardFrame padding={6}>
            <GestureDetector gesture={pan}>
              <View accessibilityLabel="Sopa de letras: arrastra sobre una palabra" style={{ width: cell * n, height: cell * n, flexDirection: 'row', flexWrap: 'wrap' }}>
                {st.grid.map((ch, i) => {
                  const selected = selSet.has(i);
                  const bg = selected ? palette.sunshine : colorOf[i];
                  return (
                    <View
                      key={i}
                      accessible
                      accessibilityLabel={`Letra ${ch}`}
                      style={{
                        width: cell,
                        height: cell,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: cell / 2.4,
                        backgroundColor: bg ?? 'transparent',
                        borderWidth: selected ? 2 : 0,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Text variant="bodyBold" color={bg ? palette.ink : theme.colors.text} style={{ fontSize: cell * 0.48, lineHeight: cell * 0.62 }}>
                        {ch}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </GestureDetector>
          </BoardFrame>
        )}
      </View>
      <Text variant="small" muted center>
        {first !== null ? 'Ahora toca la última letra de la palabra 👆' : 'Arrastra el dedo sobre una palabra (o toca la primera y la última letra).'}
      </Text>
    </View>
  );
}

export const def: GameDef = {
  id: 'sopa',
  title: 'Sopa de letras',
  tagline: 'Encuentra las palabras escondidas',
  emoji: '🔎',
  color: palette.sunshine,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Busca las palabras de la lista dentro de la sopa.',
    'Arrastra el dedo desde la primera hasta la última letra. También puedes tocar la primera y luego la última.',
    'Fácil: palabras hacia el lado y hacia abajo. Normal: también en diagonal. Difícil: ¡también al revés!',
    'Encuéntralas todas lo más rápido que puedas.',
  ],
  component: Sopa,
  difficulty: true,
  variants: {
    label: 'Tema',
    default: 'animales',
    options: Object.entries(THEMES).map(([value, t]) => ({ value, label: `${t.emoji} ${t.label}` })),
  },
  scoring: 'time',
  savable: true,
};
