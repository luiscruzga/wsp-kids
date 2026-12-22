/**
 * Topos traviesos: whack the Topitos, grab the golden ones and never touch Pinchito.
 * Solo or 2-player split screen (the top board faces the other kid on phones).
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Critter, LOOKS, type Mood } from '../../characters';
import { useFixedLoop } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef, GameProps, PlayerProfile } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { StartOverlay } from '../atrapa/ui';
import { botWhacks, initBoard, ORO, PINCHITO, ROUND, starsFor, stepBoard, whack, type HolePhase, type Kind, type ToposBoard } from './logic';

const LOOK = [LOOKS.topito, LOOKS.topitoOro, LOOKS.pinchito];

interface HoleView {
  kind: Kind;
  phase: HolePhase;
  gen: number;
}
const viewOf = (b: ToposBoard): HoleView[] => b.holes.map((h) => ({ kind: h.kind, phase: h.phase, gen: h.gen }));

/**
 * Next views for every board, reusing the previous objects (and arrays) for holes that didn't change so
 * the memoized `Hole`s and `BoardView`s skip re-rendering. Returns null when nothing changed.
 */
function nextViews(prev: HoleView[][], boards: ToposBoard[]): HoleView[][] | null {
  let changed = false;
  const out = boards.map((b, bi) => {
    const pb = prev[bi] ?? [];
    let boardChanged = false;
    const arr = b.holes.map((h, i) => {
      const p = pb[i];
      if (p && p.kind === h.kind && p.phase === h.phase && p.gen === h.gen) return p;
      boardChanged = true;
      return { kind: h.kind, phase: h.phase, gen: h.gen };
    });
    if (!boardChanged) return pb;
    changed = true;
    return arr;
  });
  return changed ? out : null;
}

/* ───────────── one hole ───────────── */

const Hole = memo(function Hole({ index, view, size, onWhack, reducedMotion, disabled }: { index: number; view: HoleView; size: number; onWhack: (i: number, e: GestureResponderEvent) => void; reducedMotion: boolean; disabled: boolean }) {
  const rise = useSharedValue(0);
  const j = useJuicy({ reducedMotion });
  const stars = useSharedValue(0);
  const up = view.phase === 'up' || view.phase === 'bonked';

  useEffect(() => {
    rise.set(reducedMotion ? withTiming(up ? 1 : 0, { duration: 90 }) : up ? withSpring(1, { damping: 15, stiffness: 320, mass: 0.7 }) : withTiming(0, { duration: 160 }));
    if (view.phase === 'up') j.stretch(0.25);
    if (view.phase === 'bonked') {
      j.squash(0.4);
      stars.set(0);
      stars.set(withTiming(1, { duration: 550 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.phase, view.gen, reducedMotion]);

  const critter = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - Math.min(1.12, rise.value)) * size * 0.95 }] }));
  const starStyle = useAnimatedStyle(() => ({ opacity: stars.value > 0 && stars.value < 1 ? 1 : 0, transform: [{ rotate: `${stars.value * 540}deg` }, { scale: 0.6 + Math.sin(stars.value * Math.PI) * 0.6 }] }));

  const mood: Mood = view.phase === 'bonked' ? (view.kind === PINCHITO ? 'silly' : 'dizzy') : view.kind === PINCHITO ? 'brave' : view.kind === ORO ? 'love' : 'happy';
  const holeW = size * 0.86;
  return (
    <Pressable
      onPressIn={(e) => onWhack(index, e)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={up ? (view.kind === PINCHITO ? 'Pinchito, ¡no lo toques!' : view.kind === ORO ? 'Topito dorado' : 'Topito') : 'Hoyo vacío'}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}
    >
      {/* back of the hole */}
      <View style={{ position: 'absolute', bottom: size * 0.08, width: holeW, height: size * 0.3, borderRadius: size, backgroundColor: palette.ink, opacity: 0.85 }} />
      {/* critter (clipped so it rises out of the hole) */}
      <View style={{ position: 'absolute', bottom: size * 0.2, width: size, height: size * 0.95, overflow: 'hidden', alignItems: 'center' }}>
        <Animated.View style={[{ position: 'absolute', bottom: -size * 0.12, alignItems: 'center' }, critter]}>
          {view.kind >= 0 && (
            <Animated.View style={j.style}>
              <Critter look={LOOK[view.kind]} size={size * 0.85} mood={mood} shadow={false} />
            </Animated.View>
          )}
        </Animated.View>
      </View>
      {/* front lip (dirt) */}
      <View style={{ width: holeW * 1.08, height: size * 0.22, borderRadius: size, backgroundColor: '#B08968', borderWidth: 2, borderColor: palette.ink, marginBottom: size * 0.02, boxShadow: `2px 3px 0px ${palette.ink}` }} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: size * 0.02, alignSelf: 'center' }, starStyle]}>
        <Text style={{ fontSize: size * 0.22, lineHeight: size * 0.28 }}>💫</Text>
      </Animated.View>
    </Pressable>
  );
});

/* ───────────── a 3×3 board ───────────── */

const BoardView = memo(function BoardView({
  bi,
  views,
  size,
  onWhack,
  player,
  score,
  reducedMotion,
  disabled,
  flipped,
}: {
  bi: number;
  views: HoleView[];
  size: number;
  onWhack: (bi: number, i: number, e: GestureResponderEvent) => void;
  player?: PlayerProfile;
  score?: number;
  reducedMotion: boolean;
  disabled: boolean;
  flipped?: boolean;
}) {
  const { theme } = useTheme();
  const cell = Math.floor((size - 20) / 3);
  const whackHole = (i: number, e: GestureResponderEvent) => onWhack(bi, i, e);
  return (
    <View style={{ alignItems: 'center', gap: 6, transform: [{ rotate: flipped ? '180deg' : '0deg' }] }}>
      {player && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: player.color, boxShadow: `2px 2px 0px ${theme.colors.shadow}` }}>
          <Text style={{ fontSize: 16 }}>{player.emoji}</Text>
          <Text variant="bodyBold" color={palette.ink}>
            {player.name}: {fmt(score ?? 0)}
          </Text>
        </View>
      )}
      <View
        style={{
          width: cell * 3 + 20,
          padding: 8,
          flexDirection: 'row',
          flexWrap: 'wrap',
          borderRadius: radius.xl,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: palette.lime,
          boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
        }}
      >
        {views.map((v, i) => (
          <Hole key={i} index={i} view={v} size={cell} reducedMotion={reducedMotion} disabled={disabled} onWhack={whackHole} />
        ))}
      </View>
    </View>
  );
});

/* ───────────── game ───────────── */

function ToposGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const multi = setup.mode === 'local-multi';
  const players: PlayerProfile[] = multi
    ? setup.players.length >= 2
      ? setup.players.slice(0, 2)
      : [setup.players[0], { name: 'Pandi Bot', emoji: '🤖', color: palette.sky, cpu: true }]
    : setup.players.slice(0, 1);
  const [init] = useState(() => {
    const bs = players.map(() => initBoard(setup.seed, setup.difficulty));
    return { boards: bs, views: bs.map(viewOf) };
  });
  const boards = useRef(init.boards);
  const [views, setViews] = useState(init.views);
  const viewsRef = useRef(init.views);
  const [hud, setHud] = useState(() => ({ time: ROUND, scores: init.boards.map(() => 0) }));
  const hudKey = useRef('');
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);

  const humanSolo = !multi;

  const handleEvents = (bi: number) => {
    const b = boards.current[bi];
    const isHuman = !players[bi].cpu;
    for (const e of b.events) {
      if (e.type === 'pop') {
        if (bi === 0) fx.play(e.kind === ORO ? 'sparkle' : 'pop', { volume: 0.35, pitch: 0.9 + (e.hole % 3) * 0.1 });
      } else if (e.type === 'hit' && isHuman) {
        if (e.kind === PINCHITO) {
          fx.play('buzz');
          fx.haptic('warning');
          juice.shake(9);
          juice.flash('#F2384B', 0.22);
          juice.popup(`${e.points}`, undefined, undefined, { color: palette.danger });
          if (humanSolo) juice.comboReset();
        } else {
          fx.play(e.kind === ORO ? 'coin' : 'hit', { pitch: 1 + Math.min(0.5, e.combo * 0.04) });
          fx.haptic(e.kind === ORO ? 'heavy' : 'light');
          juice.hitStop(45);
          juice.sparkle(undefined, undefined, e.kind === ORO ? ['#FFC83D', '#FF6B3D'] : undefined);
          if (e.kind === ORO) juice.burst(undefined, undefined, { kind: 'star', count: 8, colors: ['#FFC83D'], speed: 300 });
          juice.popup(`+${e.points}`, undefined, undefined, { big: e.kind === ORO, color: e.kind === ORO ? palette.sunshine : palette.mint });
          if (humanSolo) {
            juice.comboSet(e.combo);
            if (e.combo > 0 && e.combo % 5 === 0) {
              juice.banner(`¡COMBO x${e.combo}!`, { emoji: '🔨' });
              fx.play('levelup');
            }
          }
        }
      } else if (e.type === 'escape' && isHuman && e.kind === ORO) {
        fx.play('whoosh', { volume: 0.5 });
      } else if (e.type === 'miss' && isHuman) {
        fx.play('tap', { volume: 0.4 });
      }
    }
    b.events.length = 0;
  };

  const sync = () => {
    const next = nextViews(viewsRef.current, boards.current);
    if (next) {
      viewsRef.current = next;
      setViews(next);
    }
    const t = Math.ceil(boards.current[0].time);
    const scores = boards.current.map((b) => b.score);
    const hk = `${t}|${scores.join(',')}`;
    if (hk !== hudKey.current) {
      if (t <= 5 && t > 0 && hudKey.current && !hudKey.current.startsWith(`${t}|`)) fx.play('tick', { pitch: 1.3 });
      hudKey.current = hk;
      setHud({ time: t, scores });
    }
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    boards.current.forEach((b, bi) => {
      stepBoard(b, dt);
      if (players[bi].cpu) botWhacks(b, setup.difficulty).forEach((i) => whack(b, i));
      handleEvents(bi);
    });
    sync();
    if (boards.current.every((b) => b.over)) setOver(true);
  });

  const onWhack = (bi: number, i: number, e: GestureResponderEvent) => {
    if (!started || paused || over || players[bi].cpu) return;
    juice.touchAt(e.nativeEvent.pageX, e.nativeEvent.pageY);
    whack(boards.current[bi], i);
    handleEvents(bi);
    sync();
  };

  useEffect(() => {
    if (!over) return;
    fx.play('levelup');
    const b = boards.current;
    const t = setTimeout(() => {
      if (!multi) {
        const s = b[0];
        onFinish({ score: s.score, won: s.score >= 200, stars: starsFor(s.score), summary: `¡${fmt(s.hits)} topitos bonkeados! · mejor combo x${s.bestCombo}` });
      } else {
        const ranking = players.map((_, i) => i).sort((x, y) => b[y].score - b[x].score);
        const draw = b[0].score === b[1].score;
        onFinish({
          ranking: draw ? undefined : ranking,
          draw,
          won: !players[ranking[0]].cpu,
          score: players.filter((p) => !p.cpu).length === 1 ? b[0].score : undefined,
          summary: draw ? `¡Empate con ${fmt(b[0].score)} puntos!` : `${players[ranking[0]].emoji} ${players[ranking[0]].name} ganó con ${fmt(b[ranking[0]].score)} puntos`,
        });
      }
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const start = () => {
    setStarted(true);
    fx.play('go');
    juice.banner('¡YA!', { emoji: '🔨', at: 'center' });
  };

  // layout
  const portrait = stage.height >= stage.width;
  const hudH = 56;
  const boardSize = !stage.ready
    ? 0
    : multi
      ? portrait
        ? Math.min(stage.width - 32, (stage.height - 2 * 40 - 40) / 2)
        : Math.min((stage.width - 64) / 2, stage.height - hudH - 40)
      : Math.min(stage.width - 32, stage.height - hudH - 40, 520);

  return (
    <View style={{ flex: 1, padding: 8 }}>
      <HudRow>
        <StatPill label="Tiempo" value={`${hud.time}s`} icon="⏱" color={hud.time <= 10 ? palette.bubblegum : undefined} />
        {!multi && <StatPill label="Puntos" value={fmt(hud.scores[0])} icon="🔨" color={palette.sunshine} />}
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {boardSize > 0 && (
          <View style={{ flexDirection: multi && !portrait ? 'row' : 'column', gap: multi ? 18 : 0, alignItems: 'center', justifyContent: 'center' }}>
            {(multi && portrait ? [1, 0] : players.map((_, i) => i)).map((bi) => (
              <BoardView
                key={bi}
                bi={bi}
                views={views[bi]}
                size={boardSize}
                reducedMotion={reducedMotion}
                disabled={!started || paused || over || !!players[bi].cpu}
                onWhack={onWhack}
                player={multi ? players[bi] : undefined}
                score={multi ? hud.scores[bi] : undefined}
                flipped={multi && portrait && bi === 1 && !players[1].cpu}
              />
            ))}
          </View>
        )}
        {!started && (
          <StartOverlay
            emoji="🔨"
            title="Topos traviesos"
            hint={multi ? 'Cada uno tiene su tablero. ¡Bonkea más topitos que tu rival! Ojo con Pinchito 🦔.' : 'Toca los topitos cuando salgan. El dorado vale 50. ¡No toques a Pinchito!'}
            onStart={start}
          />
        )}
      </View>
    </View>
  );
}

/* ───────────── hub thumbnail ───────────── */

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <View style={{ alignItems: 'center', justifyContent: 'flex-end', width: size, height: size }}>
      <Animated.View style={j.style}>
        <Critter look={LOOKS.topito} size={size * 0.9} mood="happy" />
      </Animated.View>
      <View style={{ position: 'absolute', bottom: size * 0.04, width: size * 0.8, height: size * 0.18, borderRadius: size, backgroundColor: '#B08968', borderWidth: 2, borderColor: palette.ink }} />
    </View>
  );
}

export const def: GameDef = {
  id: 'topos',
  title: 'Topos traviesos',
  tagline: 'Bonkea topitos, ¡pero no a Pinchito!',
  emoji: '🔨',
  color: palette.lime,
  category: 'arcade',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 2,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Los Topitos salen de sus hoyos: ¡tócalos rápido para bonkearlos! 🔨',
    'El Topito dorado 👑 vale 50 puntos, pero se esconde rapidito.',
    'Pinchito, el morado con cuernitos, te quita 20 puntos. ¡No lo toques!',
    'Si bonkeas varios seguidos haces combo y valen más.',
    'En fiesta, cada uno juega en su tablero. Gana quien junte más puntos en 60 segundos.',
  ],
  component: ToposGame,
};
