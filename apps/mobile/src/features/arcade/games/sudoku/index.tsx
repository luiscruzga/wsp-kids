import { Eraser, Lightbulb, Pencil } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { formatClock, HudRow, StatPill, useGameClock, useStage } from '../../ui/kit';
import { hint, isSudokuState, MAX_MISTAKES, newGame, place, placedCounts, starsFor, toggleNote, type SudokuSize, type SudokuState } from './logic';

function SudokuGame({ setup, resume, onSave, onFinish, paused, fx }: GameProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const [state, setState] = useState<SudokuState>(() => (isSudokuState(resume) ? resume : newGame(Number(setup.variant ?? 9) as SudokuSize, setup.difficulty, setup.seed)));
  const [sel, setSel] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const playing = state.status === 'playing';
  const [secs] = useGameClock(paused, playing, state.time);
  const finished = useRef(false);
  const { n, br, bc } = state;

  // auto-save on every change and every 15 s of play
  useEffect(() => {
    if (state.status === 'playing') onSave({ ...state, time: secs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, Math.floor(secs / 15)]);

  useEffect(() => {
    if (state.status === 'playing' || finished.current) return;
    finished.current = true;
    onSave(null);
    const won = state.status === 'won';
    if (won) fx.win();
    else fx.bad();
    const t = setTimeout(
      () =>
        onFinish({
          won,
          time: secs,
          stars: starsFor(state),
          summary: won ? `¡Resolviste el sudoku en ${formatClock(secs)}!` : `Tuviste ${MAX_MISTAKES} errores. ¡Inténtalo otra vez!`,
        }),
      700,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  const input = (v: number) => {
    if (sel === null || !playing || paused) {
      fx.bad();
      return;
    }
    if (notesMode && v) {
      const next = toggleNote(state, sel, v);
      if (next !== state) fx.tap();
      setState(next);
      return;
    }
    const next = place(state, sel, v);
    if (next === state) {
      fx.bad();
      return;
    }
    if (v && v === state.solution[sel]) fx.good();
    else if (v) {
      fx.bad();
      setFlash(sel);
      setTimeout(() => setFlash(null), 450);
    } else fx.tap();
    setState(next);
  };

  const askHint = () => {
    if (paused) return;
    const r = hint(state, sel);
    if (!r) {
      fx.bad();
      return;
    }
    fx.good();
    setSel(r.cell);
    setState(r.state);
  };

  // Keyboard on web: digits, arrows, backspace, N for notes.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (paused) return;
      const d = Number(e.key);
      if (d >= 1 && d <= n) return input(d);
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') return input(0);
      if (e.key === 'n' || e.key === 'N') return setNotesMode((m) => !m);
      const moves: Record<string, number> = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 };
      if (moves[e.key] !== undefined) {
        e.preventDefault();
        setSel((s) => {
          const nx = (s ?? 0) + moves[e.key];
          return nx >= 0 && nx < n * n ? nx : s ?? 0;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const counts = placedCounts(state);
  const selVal = sel !== null ? state.values[sel] : 0;
  const sr = sel !== null ? Math.floor(sel / n) : -1;
  const sc = sel !== null ? sel % n : -1;
  const sameBox = (i: number) => sel !== null && Math.floor(Math.floor(i / n) / br) === Math.floor(sr / br) && Math.floor((i % n) / bc) === Math.floor(sc / bc);

  const wide = stage.width >= 640 && stage.width > stage.height * 1.1;
  const hudH = 56;
  const side = Math.max(160, Math.floor(wide ? Math.min(stage.height - hudH - 8, stage.width * 0.58, 560) : Math.min(stage.width - 16, stage.height - hudH - 150, 560)));
  const cell = Math.floor((side - 4) / n);
  const boardPx = cell * n + 4;
  const padW = wide ? Math.min(stage.width - boardPx - 40, 340) : boardPx;
  const padCols = wide ? 3 : n <= 6 ? n : padW / n >= 38 ? n : 5;
  const padBtn = Math.max(34, Math.floor((padW - (padCols - 1) * 6) / padCols));

  const board = (
    <View
      accessibilityLabel={`Tablero de sudoku ${n} por ${n}`}
      style={{ width: boardPx, height: boardPx, borderWidth: 2, borderColor: c.border, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: c.surface, boxShadow: `4px 4px 0px ${c.shadow}`, flexDirection: 'row', flexWrap: 'wrap' }}
    >
      {state.values.map((v, i) => {
        const r = Math.floor(i / n);
        const col = i % n;
        const given = !!state.puzzle[i];
        const wrong = !!v && v !== state.solution[i];
        const isSel = sel === i;
        const peer = sel !== null && (r === sr || col === sc || sameBox(i));
        const same = !!selVal && v === selVal;
        const bg = isSel ? palette.sunshine : flash === i ? c.danger : same ? c.notice : peer ? c.surfaceAlt : c.surface;
        const notes = state.notes[i];
        return (
          <Pressable
            key={i}
            onPress={() => {
              fx.tap();
              setSel(i);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Fila ${r + 1}, columna ${col + 1}: ${v ? v : 'vacía'}${given ? ', fija' : ''}${wrong ? ', incorrecta' : ''}`}
            accessibilityState={{ selected: isSel }}
            style={{
              width: cell,
              height: cell,
              backgroundColor: bg,
              alignItems: 'center',
              justifyContent: 'center',
              borderRightWidth: col === n - 1 ? 0 : (col + 1) % bc === 0 ? 2 : 1,
              borderBottomWidth: r === n - 1 ? 0 : (r + 1) % br === 0 ? 2 : 1,
              borderRightColor: (col + 1) % bc === 0 ? c.border : c.borderSoft,
              borderBottomColor: (r + 1) % br === 0 ? c.border : c.borderSoft,
            }}
          >
            {v ? (
              <Text
                variant={given ? 'h2' : 'bodyBold'}
                color={isSel ? palette.ink : given ? c.text : wrong ? c.danger : c.info}
                style={{ fontSize: Math.round(cell * 0.56), lineHeight: Math.round(cell * 0.7) }}
              >
                {v}
              </Text>
            ) : notes ? (
              <View style={{ width: cell - 4, height: cell - 4, flexDirection: 'row', flexWrap: 'wrap' }}>
                {Array.from({ length: n }, (_, k) => k + 1).map((k) => (
                  <View key={k} style={{ width: (cell - 4) / bc, height: (cell - 4) / br, alignItems: 'center', justifyContent: 'center' }}>
                    {notes & (1 << k) ? (
                      <Text variant="tiny" muted={!isSel} color={isSel ? palette.ink : undefined} style={{ fontSize: Math.max(7, Math.round(cell / (bc + 1.6))), lineHeight: Math.max(8, Math.round(cell / (bc + 0.8))) }}>
                        {k}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  const pad = (
    <View style={{ width: padW, gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {Array.from({ length: n }, (_, k) => k + 1).map((v) => {
          const left = n - counts[v];
          const done = left <= 0;
          return (
            <Pressable
              key={v}
              onPress={() => input(v)}
              disabled={done && !notesMode}
              accessibilityRole="button"
              accessibilityLabel={`Número ${v}${done ? ', completo' : `, quedan ${left}`}`}
              style={({ pressed }) => ({
                width: padBtn,
                height: Math.min(64, Math.max(44, padBtn * 1.1)),
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: c.border,
                backgroundColor: notesMode ? c.surfaceAlt : done ? c.bgAlt : c.surface,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: done && !notesMode ? 0.4 : 1,
                transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }],
                boxShadow: pressed ? undefined : `2px 2px 0px ${c.shadow}`,
              })}
            >
              <Text variant="h2" style={{ lineHeight: 26 }} color={notesMode ? c.textMuted : c.text}>
                {v}
              </Text>
              {!notesMode && (
                <Text variant="tiny" muted>
                  {done ? '✓' : left}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Button size="sm" variant={notesMode ? 'sunshine' : 'secondary'} icon={Pencil} label={notesMode ? 'Notas: sí' : 'Notas'} onPress={() => setNotesMode((m) => !m)} accessibilityLabel={notesMode ? 'Desactivar modo notas' : 'Activar modo notas'} />
        <Button size="sm" variant="secondary" icon={Eraser} label="Borrar" onPress={() => input(0)} />
        <Button size="sm" variant="mint" icon={Lightbulb} label={`Pista (${state.hintsLeft})`} disabled={state.hintsLeft <= 0 || !playing} onPress={askHint} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }}>
      <HudRow style={{ height: hudH - 8 }}>
        <StatPill label="Tiempo" value={formatClock(secs)} icon="⏱" />
        <StatPill
          label="Errores"
          value={setup.difficulty === 'dificil' || state.difficulty === 'dificil' ? `${state.mistakes}/${MAX_MISTAKES}` : `${state.mistakes}`}
          icon="❌"
          color={state.mistakes ? palette.bubblegum : undefined}
        />
        <StatPill label="Pistas" value={state.hintsLeft} icon="💡" />
      </HudRow>
      <View style={{ flex: 1 }} onLayout={stage.onLayout}>
        {stage.ready && (
          <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: wide ? 28 : 14 }}>
            {board}
            {pad}
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'sudoku',
  title: 'Sudoku',
  tagline: 'Cada número una sola vez',
  emoji: '🔢',
  color: palette.sky,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Completa el tablero con números.',
    'Cada número va una sola vez en cada fila, en cada columna y en cada cuadro grueso.',
    'Toca una casilla y después un número. Con "Notas" anotas números chiquitos para acordarte.',
    'Tienes 3 pistas. En difícil, con 3 errores pierdes.',
    'Empieza con el Mini 4×4 si es tu primera vez 😉',
  ],
  component: SudokuGame,
  difficulty: true,
  variants: {
    label: 'Tamaño',
    options: [
      { value: '4', label: 'Mini 4×4' },
      { value: '6', label: '6×6' },
      { value: '9', label: '9×9' },
    ],
    default: '6',
  },
  scoring: 'time',
  savable: true,
};
