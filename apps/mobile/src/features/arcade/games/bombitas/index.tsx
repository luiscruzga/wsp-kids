import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { BoardFrame, formatClock, HudRow, StatPill, Tile, useGameClock, useStage } from '../../ui/kit';
import { juice } from '../../fx/juice';
import { chord, countAround, createBoard, flagsUsed, reveal, starsFor, toggleFlag, type BombState } from './logic';

const NUM_COLORS = ['', palette.sky, '#15967D', palette.tangerineDark, palette.grape, palette.danger, palette.bubblegum, palette.ink, palette.ink];

function Bombitas({ setup, resume, onSave, onFinish, paused, fx }: GameProps) {
  const { theme } = useTheme();
  const size = setup.variant ?? 'chico';
  const [st, setSt] = useState<BombState>(() => (resume as BombState | undefined) ?? createBoard(size, setup.seed));
  const [flagMode, setFlagMode] = useState(false);
  const [secs] = useGameClock(paused, st.status === 'playing', st.time);
  const stage = useStage();
  const done = useRef(false);

  const update = (next: BombState) => {
    if (next === st) return;
    setSt(next);
    if (next.status === 'lost') {
      fx.bad();
      fx.play('hit');
      fx.haptic('heavy');
      juice.burst(undefined, undefined, { count: 26, speed: 420, colors: ['#FF6B3D', '#FFC83D', '#F2384B', '#1E1B2E'] });
      juice.smoke();
      juice.shake(15);
      juice.flash('#FF6B3D', 0.45);
      juice.hitStop(120);
    }
    else if (next.status === 'won') fx.win();
    else if (next.flags !== st.flags) fx.tap();
    else fx.good();
  };

  useEffect(() => {
    if (st.status === 'playing') onSave({ ...st, time: secs });
    if ((st.status === 'won' || st.status === 'lost') && !done.current) {
      done.current = true;
      onSave(null);
      const won = st.status === 'won';
      const t = setTimeout(
        () =>
          onFinish({
            won,
            time: won ? secs : undefined,
            stars: won ? starsFor(size, secs) : 0,
            summary: won ? `¡Encontraste todas las bombitas en ${formatClock(secs)}! 🌼` : '¡Ups, pisaste una bombita! 💥 Inténtalo otra vez.',
          }),
        won ? 900 : 1600,
      );
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st]);

  const tap = (i: number) => {
    if (paused) return;
    if (st.revealed[i]) return update(chord(st, i));
    if (flagMode) return update(toggleFlag(st, i));
    update(reveal(st, i));
  };
  const longPress = (i: number) => {
    if (paused) return;
    update(toggleFlag(st, i));
  };

  const cell = stage.ready ? Math.max(20, Math.min(46, Math.floor(Math.min((stage.width - 24) / st.cols, (stage.height - 24) / st.rows)) - 2)) : 0;
  const ended = st.status === 'won' || st.status === 'lost';

  return (
    <View style={{ flex: 1, gap: 10, padding: 8 }}>
      <HudRow>
        <StatPill icon="🌼" label="Flores" value={`${flagsUsed(st)}/${st.mineCount}`} color={palette.sunshine} />
        <StatPill icon="⏱" label="Tiempo" value={formatClock(secs)} />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {cell > 0 && (
          <BoardFrame padding={6}>
            {Array.from({ length: st.rows }, (_, y) => (
              <View key={y} style={{ flexDirection: 'row' }}>
                {Array.from({ length: st.cols }, (_, x) => {
                  const i = y * st.cols + x;
                  const open = st.revealed[i];
                  const mine = !!st.mines?.[i];
                  const n = open && !mine ? countAround(st, i) : 0;
                  const flag = st.flags[i];
                  const wrongFlag = ended && flag && !mine;
                  let content = '';
                  if (open && mine) content = i === st.exploded ? '💥' : '💣';
                  else if (wrongFlag) content = '❌';
                  else if (flag) content = '🌼';
                  const label = open ? (mine ? 'Bombita' : n ? `${n} bombitas cerca` : 'Vacío') : flag ? 'Casilla con flor' : `Casilla ${x + 1}, ${y + 1}`;
                  return (
                    <View key={x} style={{ padding: 1 }}>
                      <Tile
                        size={cell}
                        lift={open ? 0 : 2}
                        radius={Math.max(4, cell * 0.2)}
                        bg={open ? (i === st.exploded ? palette.danger : theme.colors.surface) : (x + y) % 2 ? palette.mint : '#5ED3BA'}
                        onPress={ended ? undefined : () => tap(i)}
                        onLongPress={ended ? undefined : () => longPress(i)}
                        label={label}
                        style={open ? { borderColor: theme.colors.borderSoft } : undefined}
                      >
                        {content ? (
                          <Text style={{ fontSize: cell * 0.55, lineHeight: cell * 0.7 }}>{content}</Text>
                        ) : n ? (
                          <Text variant="bodyBold" color={NUM_COLORS[n]} style={{ fontSize: cell * 0.55, lineHeight: cell * 0.7 }}>
                            {n}
                          </Text>
                        ) : null}
                      </Tile>
                    </View>
                  );
                })}
              </View>
            ))}
          </BoardFrame>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Button label="⛏️ Cavar" variant={flagMode ? 'secondary' : 'primary'} onPress={() => setFlagMode(false)} size="md" accessibilityLabel="Modo cavar" />
        <Button label="🌼 Poner flor" variant={flagMode ? 'sunshine' : 'secondary'} onPress={() => setFlagMode(true)} size="md" accessibilityLabel="Modo poner flor" />
      </View>
      <Text variant="small" muted center>
        {st.status === 'ready' ? '¡El primer toque siempre es seguro!' : 'Mantén presionado para poner una flor 🌼'}
      </Text>
    </View>
  );
}

export const def: GameDef = {
  id: 'bombitas',
  title: 'Busca bombitas',
  tagline: 'Descubre el jardín sin pisar bombitas',
  emoji: '💣',
  color: palette.mint,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Toca una casilla para cavar. ¡El primer toque siempre es seguro!',
    'Los números dicen cuántas bombitas hay alrededor (también en diagonal).',
    'Si crees que hay una bombita, ponle una flor 🌼: mantén presionado o usa el botón "Poner flor".',
    'Toca un número que ya tiene todas sus flores para abrir sus vecinos de una vez.',
    'Ganas cuando abres todas las casillas sin bombitas.',
  ],
  component: Bombitas,
  variants: {
    label: 'Tamaño',
    default: 'chico',
    options: [
      { value: 'chico', label: 'Chico 8×8' },
      { value: 'medio', label: 'Medio 9×12' },
      { value: 'grande', label: 'Grande 12×16' },
    ],
  },
  scoring: 'time',
  savable: true,
};
