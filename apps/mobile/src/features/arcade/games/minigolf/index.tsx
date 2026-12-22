/**
 * Mini Golf Pandi ⛳: an original top-down mini golf course of 9 holes. Pull back anywhere on the
 * field (like a slingshot) to aim and set the power, release to putt. Solo or 'turnos' (2–4 kids
 * sharing the device, taking turns on each hole; fewest strokes wins).
 *
 * The simulation lives in `logic.ts` (pure, fixed step); this file paints the hole once per hole
 * (memoized SVG) and moves the ball, sliding walls and windmill through the frame-buffer sprites.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, ScrollView, View, type GestureResponderEvent } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Pandi, type Mood } from '../../characters';
import { hideSprite, Sprite, useFixedLoop, writeSprite } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps, GameResult, PlayerProfile } from '../../types';
import { fmt, HudRow, PlayerScores, StatPill, useStage } from '../../ui/kit';
import { PlayField, StartOverlay, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { BallArt, C, Flag, HoleArt, SliderArt, SpinnerArt, ThumbArt, TunnelSwirls, useLoopClock, WaterRipples } from './art';
import {
  BALL_R,
  coursePar,
  currentHole,
  EXTRA,
  golfScore,
  golfStars,
  HOLED_TIME,
  holeWord,
  initGolf,
  nextTurn,
  playedPar,
  ranking,
  shoot,
  sliderAt,
  spinnerAngle,
  step,
  strokeLimit,
  totals,
  type GolfEvent,
  type GolfState,
} from './logic';

const SLOT_BALL = 0;
const SLOT_SLIDER = 1;
const MAX_SLIDERS = 2;
const SLOT_SPIN = SLOT_SLIDER + MAX_SLIDERS;
const SLOTS = SLOT_SPIN + 1;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const relPar = (d: number) => (d === 0 ? 'Par' : d > 0 ? `+${d}` : `−${-d}`);

interface Hud {
  hole: number;
  player: number;
  strokes: number;
  totals: number[];
  rel: number;
}

interface HoleResult {
  text: string;
  emoji: string;
  good: boolean;
  strokes: number;
  par: number;
  player: number;
  sunk: boolean;
}

const hudOf = (s: GolfState): Hud => ({ hole: s.hole, player: s.player, strokes: s.strokes, totals: totals(s), rel: totals(s)[0] - playedPar(s, 0) });

/* ───────────────────────── scorecard ───────────────────────── */

function cellColor(strokes: number, par: number) {
  if (strokes <= 0) return undefined;
  if (strokes === 1) return palette.sunshine;
  if (strokes < par) return palette.sky;
  if (strokes === par) return palette.mint;
  if (strokes <= par + 2) return palette.cream;
  return palette.bubblegum;
}

function Scorecard({ s, players, onDone }: { s: GolfState; players: PlayerProfile[]; onDone: () => void }) {
  const { theme } = useTheme();
  const t = totals(s);
  const P = coursePar(s.course);
  const order = ranking(s);
  const col = players.length > 2 ? 46 : 58;
  const cell = (content: string, bg?: string, w = col, bold = false) => (
    <View style={{ width: w, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: bg ? 2 : 0, borderColor: palette.ink, backgroundColor: bg }}>
      <Text variant={bold ? 'bodyBold' : 'small'} color={bg ? palette.ink : theme.colors.text} numberOfLines={1}>
        {content}
      </Text>
    </View>
  );
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(30,27,46,0.5)', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <Animated.View
        entering={ZoomIn.springify().damping(14)}
        style={{ maxWidth: 520, width: '100%', maxHeight: '100%', borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, boxShadow: `5px 5px 0px ${theme.colors.shadow}`, overflow: 'hidden' }}
      >
        <View style={{ backgroundColor: palette.sunshine, borderBottomWidth: 2, borderColor: palette.ink, paddingVertical: 10, alignItems: 'center' }}>
          <Text variant="h2" color={palette.ink}>
            ⛳ Tarjeta de golpes
          </Text>
          <Text variant="small" color={palette.ink}>
            {players.length > 1 ? `¡${players[order[0]].emoji} ${players[order[0]].name} ganó con ${fmt(t[order[0]])} golpes!` : `${fmt(t[0])} golpes · par ${fmt(P)} (${relPar(t[0] - P)})`}
          </Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1 }}>
              <Text variant="tiny" color={theme.colors.textMuted}>
                HOYO
              </Text>
            </View>
            {cell('Par', undefined, 40)}
            {players.map((p, i) => (
              <View key={i}>{cell(p.emoji, p.color)}</View>
            ))}
          </View>
          {s.course.map((h, hi) => (
            <View key={hi} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 15 }}>{h.emoji}</Text>
                <Text variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {hi + 1}. {h.name}
                </Text>
              </View>
              {cell(String(h.par), undefined, 40)}
              {players.map((_, pi) => {
                const x = s.cards[pi][hi];
                return <View key={pi}>{cell(x > 0 ? (x === 1 ? '1 🏆' : String(x)) : '–', cellColor(x, h.par))}</View>;
              })}
            </View>
          ))}
          <View style={{ height: 2, backgroundColor: theme.colors.border, marginVertical: 4, opacity: 0.4 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyBold">Total</Text>
            </View>
            {cell(String(P), undefined, 40, true)}
            {players.map((p, i) => (
              <View key={i}>{cell(`${fmt(t[i])}`, i === order[0] ? palette.sunshine : palette.cream, col, true)}</View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 6 }}>
            {[
              { c: palette.sunshine, t: 'Hoyo en uno' },
              { c: palette.sky, t: 'Bajo el par' },
              { c: palette.mint, t: 'Par' },
              { c: palette.bubblegum, t: '+3 o más' },
            ].map((l) => (
              <View key={l.t} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 12, height: 12, borderRadius: 4, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: l.c }} />
                <Text variant="tiny">{l.t}</Text>
              </View>
            ))}
          </View>
          <Button label="¡Listo! 🎉" onPress={onDone} variant="primary" size="lg" full style={{ marginTop: 8 }} />
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}

/* ───────────────────────── caddie ───────────────────────── */

function Caddie({ x, y, size, mood, say, fieldW, fieldH, reducedMotion, jumpKey }: { x: number; y: number; size: number; mood: Mood; say: string | null; fieldW: number; fieldH: number; reducedMotion: boolean; jumpKey: number }) {
  const body = useJuicy({ idle: 'bob', reducedMotion });
  useEffect(() => {
    if (jumpKey > 0) body.jump(size * 0.4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpKey]);
  const bw = clamp(size * 3.2, 110, 190);
  const left = clamp(x - bw / 2, 2, Math.max(2, fieldW - bw - 2));
  return (
    <>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size }, body.style]}>
        <Pandi size={size} mood={mood} />
      </Animated.View>
      {say ? (
        <Animated.View
          key={say}
          entering={ZoomIn.springify().damping(14)}
          pointerEvents="none"
          style={{ position: 'absolute', left, bottom: clamp(fieldH - (y - size / 2) + 2, 4, fieldH - 30), width: bw, alignItems: 'center' }}
        >
          <View style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, boxShadow: `2px 2px 0px ${palette.ink}` }}>
            <Text variant="tiny" color={palette.ink} center>
              {say}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </>
  );
}

/* ───────────────────────── game ───────────────────────── */

function MiniGolfGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const players = useMemo<PlayerProfile[]>(() => {
    const list = setup.mode === 'turnos' ? setup.players.slice(0, 4) : setup.players.slice(0, 1);
    return list.length ? list : [{ name: 'Tú', emoji: '🐼', color: palette.tangerine }];
  }, [setup.mode, setup.players]);
  const multi = players.length > 1;
  const sim = useRef<GolfState>(initGolf(players.length));
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const stage = useStage();
  const clock = useLoopClock(reducedMotion);
  const ticks = useRef(0);
  const hudKey = useRef('');
  const [hud, setHud] = useState<Hud>(() => hudOf(sim.current));
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [aim, setAimState] = useState<{ a: number; p: number } | null>(null);
  const aimRef = useRef<{ a: number; p: number } | null>(null);
  const [result, setResult] = useState<HoleResult | null>(null);
  const [mood, setMood] = useState<Mood>('happy');
  const [say, setSay] = useState<string | null>(null);
  const [jumpKey, setJumpKey] = useState(0);

  const hole = sim.current.course[hud.hole];
  const scale = worldScale(Math.max(0, stage.width - 8), Math.max(0, stage.height - 8), hole.w, hole.h);
  const px = (u: number) => u * scale;
  const pullPx = clamp(Math.min(stage.width, stage.height) * 0.32, 80, 170);

  const setAim = (v: { a: number; p: number } | null) => {
    aimRef.current = v;
    setAimState(v);
  };

  // caddie speech bubble
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => setSay(null), 2600);
    return () => clearTimeout(t);
  }, [say]);

  const pack = () => {
    const s = sim.current;
    const h = currentHole(s);
    const b = s.ball;
    let k = 1;
    if (s.phase === 'holed' && s.sunk) k = Math.max(0, 1 - s.timer * 3.5);
    else if (s.phase === 'splash') k = Math.max(0, 1 - s.timer * 3);
    else if (s.phase === 'done') k = 0;
    if (k > 0.03) writeSprite(buf, SLOT_BALL, b.x, b.y, k);
    else hideSprite(buf, SLOT_BALL);
    for (let i = 0; i < MAX_SLIDERS; i++) {
      const sl = h.sliders[i];
      if (!sl) {
        hideSprite(buf, SLOT_SLIDER + i);
        continue;
      }
      const m = sliderAt(sl, s.t);
      writeSprite(buf, SLOT_SLIDER + i, sl.x + m.dx, sl.y + m.dy, 1);
    }
    const sp = h.spinners[0];
    if (sp) writeSprite(buf, SLOT_SPIN, sp.x, sp.y, 1, spinnerAngle(sp, s.t));
    else hideSprite(buf, SLOT_SPIN);
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const at = (x: number, y: number) => field.toLayer(px(x), px(y));

  const announce = (s: GolfState, first: boolean) => {
    const h = currentHole(s);
    const p = players[s.player];
    if (multi) juice.banner(`${p.emoji} ${p.name} · Hoyo ${s.hole + 1}`, { color: p.color });
    else juice.banner(`Hoyo ${s.hole + 1}: ${h.name} ${h.emoji}`, { color: palette.sunshine });
    if (first || s.player === 0) setSay(h.tip);
    else setSay(`¡Tu turno, ${p.name}! 💪`);
  };

  const handle = (s: GolfState, e: GolfEvent) => {
    const h = currentHole(s);
    switch (e.type) {
      case 'shoot':
        fx.play('click', { pitch: 0.8 + e.power * 0.6 });
        if (e.power > 0.75) fx.play('whoosh', { volume: 0.7 });
        fx.haptic('light');
        setMood('brave');
        break;
      case 'wall': {
        fx.play('bump', { volume: clamp(e.speed / 160, 0.3, 1) });
        emitter.burst(px(e.x), px(e.y), { count: 4, colors: [palette.cream, palette.sunshine], speed: px(20), gravity: 0, size: px(1.1), life: 0.3 });
        if (e.speed > 90) fx.haptic('light');
        break;
      }
      case 'bumper':
        fx.play('boing', { pitch: 0.9 + (e.i % 3) * 0.15 });
        fx.haptic('medium');
        emitter.ring(px(e.x), px(e.y), palette.bubblegum, px(18));
        juice.shake(3);
        break;
      case 'blade':
      case 'slider':
        fx.play('hit', { volume: 0.6 });
        juice.shake(4);
        emitter.burst(px(e.x), px(e.y), { count: 6, colors: [palette.cream, palette.tangerine], speed: px(30), gravity: 0, size: px(1.2), life: 0.35 });
        if (e.type === 'blade') setSay('¡Toc! El molino te tapó 🌬️');
        break;
      case 'sand':
        fx.play('whoosh', { pitch: 0.6, volume: 0.6 });
        emitter.burst(px(e.x), px(e.y), { count: 8, colors: [palette.sunshine, palette.cream], speed: px(26), gravity: px(40), size: px(1), life: 0.45 });
        setMood('silly');
        setSay('¡Arena! Se frena 🏖️');
        break;
      case 'splash': {
        fx.play('splash');
        emitter.burst(px(e.x), px(e.y), { count: 14, colors: [palette.sky, palette.cream], speed: px(45), gravity: px(90), size: px(1.4), angle: -Math.PI / 2, spread: 2.2, life: 0.7 });
        emitter.ring(px(e.x), px(e.y), palette.sky, px(16));
        const p = at(e.x, e.y);
        juice.popup('+1 💧', p.x, p.y, { color: palette.sky, rise: 30 });
        setMood('sad');
        setSay('¡Al agua! Vuelve atrás y suma 1 golpe 💦');
        break;
      }
      case 'lipout': {
        fx.play('buzz', { volume: 0.4 });
        const p = at(e.x, e.y);
        juice.popup('¡Uy, casi!', p.x, p.y, { color: palette.sunshine, rise: 26 });
        setMood('wow');
        setSay('¡Iba muy rápida! Más suave cerca del hoyo 🤏');
        break;
      }
      case 'teleport':
        fx.play('power');
        emitter.ring(px(e.fromX), px(e.fromY), palette.grape, px(16));
        emitter.sparkle(px(e.x), px(e.y), [palette.grape, palette.sunshine, palette.cream]);
        setMood('wow');
        setSay('¡Túnel mágico! 🌀');
        break;
      case 'oob':
        fx.play('pop');
        break;
      case 'stop': {
        if (s.phase !== 'aim') break;
        setMood('happy');
        const left = strokeLimit(h) - s.strokes;
        if (left === 1) setSay('¡Te queda un golpe! 🙏');
        break;
      }
      case 'sink': {
        const w = holeWord(e.strokes, e.par);
        fx.play('coin');
        fx.haptic('success');
        const c = { x: px(h.cup.x), y: px(h.cup.y) };
        emitter.burst(c.x, c.y, { kind: 'confetti', count: 18, speed: px(70), gravity: px(80), size: px(2), life: 1.2 });
        emitter.sparkle(c.x, c.y, [palette.sunshine, palette.cream, palette.mint]);
        emitter.ring(c.x, c.y, palette.sunshine, px(22));
        juice.banner('¡Al hoyo! ⛳', { color: palette.mint });
        if (e.strokes === 1) {
          juice.celebrate();
          fx.play('levelup');
        } else if (w.good) fx.play('win', { volume: 0.7 });
        else fx.play('good');
        setMood('love');
        setJumpKey((k) => k + 1);
        setResult({ ...w, strokes: e.strokes, par: e.par, player: e.player, sunk: true });
        break;
      }
      case 'limit': {
        fx.play('lose', { volume: 0.5 });
        setMood('sad');
        const w = holeWord(strokeLimit(h) + 1, h.par);
        setResult({ ...w, strokes: strokeLimit(h) + 1, par: h.par, player: e.player, sunk: false });
        break;
      }
      case 'turn':
        setResult(null);
        setMood('happy');
        fx.play('go');
        announce(s, false);
        break;
      case 'hole':
        break;
      case 'done':
        fx.play('win');
        juice.celebrate();
        setResult(null);
        setFinished(true);
        break;
    }
  };

  useFixedLoop(started && !paused && !finished, (dt) => {
    const s = sim.current;
    ticks.current++;
    step(s, dt);
    if (s.phase === 'holed' && s.timer >= HOLED_TIME) nextTurn(s);
    if (s.events.length) {
      const evs = s.events.splice(0, s.events.length);
      for (const e of evs) handle(s, e);
    }
    if (s.phase === 'roll' && ticks.current % 2 === 0) {
      const sp = Math.hypot(s.ball.vx, s.ball.vy);
      if (sp > 35) emitter.trail(px(s.ball.x), px(s.ball.y), palette.cream, px(1.8));
    }
    pack();
    const h = hudOf(s);
    const key = `${h.hole}|${h.player}|${h.strokes}|${h.totals.join(',')}`;
    if (key !== hudKey.current) {
      hudKey.current = key;
      setHud(h);
    }
  });

  const start = () => {
    if (started) return;
    setStarted(true);
    fx.play('go');
    announce(sim.current, true);
  };

  const canAim = () => started && !paused && !finished && sim.current.phase === 'aim';

  const fire = () => {
    const a = aimRef.current;
    setAim(null);
    if (!a || a.p < 0.04 || !canAim()) return;
    shoot(sim.current, a.a, a.p);
  };

  const drag = useRef({ x: 0, y: 0 });
  const live = useRef({ canAim, fire, pullPx, setAim });
  live.current = { canAim, fire, pullPx, setAim };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => live.current.canAim(),
        onMoveShouldSetPanResponder: () => live.current.canAim(),
        onPanResponderGrant: (e: GestureResponderEvent) => {
          drag.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        },
        onPanResponderMove: (e: GestureResponderEvent) => {
          if (!live.current.canAim()) return;
          const dx = drag.current.x - e.nativeEvent.pageX;
          const dy = drag.current.y - e.nativeEvent.pageY;
          const L = Math.hypot(dx, dy);
          live.current.setAim(L < 8 ? null : { a: Math.atan2(dy, dx), p: clamp(L / live.current.pullPx, 0, 1) });
        },
        onPanResponderRelease: () => live.current.fire(),
        onPanResponderTerminate: () => live.current.setAim(null),
      }),
    [],
  );

  // keyboard (web): ←/→ turn, ↑/↓ power, Space/Enter putt
  useWebKeys((code) => {
    if (!started) {
      if (code === 'Space' || code === 'Enter') {
        start();
        return true;
      }
      return false;
    }
    if (!canAim()) return false;
    const s = sim.current;
    const h = currentHole(s);
    const cur = aimRef.current ?? { a: Math.atan2(h.cup.y - s.ball.y, h.cup.x - s.ball.x), p: 0.4 };
    if (code === 'ArrowLeft' || code === 'KeyA') setAim({ ...cur, a: cur.a - 0.06 });
    else if (code === 'ArrowRight' || code === 'KeyD') setAim({ ...cur, a: cur.a + 0.06 });
    else if (code === 'ArrowUp' || code === 'KeyW') setAim({ ...cur, p: clamp(cur.p + 0.05, 0.05, 1) });
    else if (code === 'ArrowDown' || code === 'KeyS') setAim({ ...cur, p: clamp(cur.p - 0.05, 0.05, 1) });
    else if (code === 'Space' || code === 'Enter') {
      if (!aimRef.current) aimRef.current = cur;
      fire();
    } else return false;
    return true;
  });

  const finish = () => {
    const s = sim.current;
    const t = totals(s);
    const P = coursePar(s.course);
    const aces = s.cards.map((c) => c.filter((x) => x === 1).length);
    if (multi) {
      const order = ranking(s);
      const draw = t[order[0]] === t[order[1]] && aces[order[0]] === aces[order[1]];
      const w = players[order[0]];
      const res: GameResult = {
        ranking: draw ? undefined : order,
        draw,
        won: true,
        score: golfScore(t[order[0]], P),
        summary: draw ? `¡Empate con ${fmt(t[order[0]])} golpes! 🤝` : `${w.emoji} ${w.name} ganó con ${fmt(t[order[0]])} golpes (par ${fmt(P)})`,
      };
      onFinish(res);
      return;
    }
    const stars = golfStars(t[0], P);
    onFinish({
      score: golfScore(t[0], P),
      stars,
      won: stars > 0,
      summary: `Hiciste ${fmt(t[0])} golpes en ${s.course.length} hoyos (par ${fmt(P)})${aces[0] ? ` y ${aces[0]} ${aces[0] === 1 ? 'hoyo en uno' : 'hoyos en uno'} 🏆` : ''}`,
    });
  };

  const s = sim.current;
  const fieldW = hole.w * scale;
  const fieldH = hole.h * scale;
  const ballX = px(s.ball.x);
  const ballY = px(s.ball.y);
  const limit = strokeLimit(hole);
  const cur = players[hud.player];

  // aim preview
  const aimLayer = aim ? (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: fieldW, height: fieldH }}>
      {/* rubber band (pulled back) */}
      <View
        style={{
          position: 'absolute',
          left: ballX,
          top: ballY - 1.5,
          width: px(4 + aim.p * 16),
          height: 3,
          borderRadius: 2,
          backgroundColor: palette.ink,
          opacity: 0.35,
          transformOrigin: 'left center',
          transform: [{ rotate: `${aim.a + Math.PI}rad` }],
        }}
      />
      {Array.from({ length: 3 + Math.round(aim.p * 9) }, (_, i) => {
        const d = BALL_R + 3 + i * 3.4;
        const r = Math.max(2, px(1.1 - i * 0.05));
        return (
          <View
            key={i}
            style={{ position: 'absolute', left: ballX + Math.cos(aim.a) * px(d) - r, top: ballY + Math.sin(aim.a) * px(d) - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.ink, opacity: 1 - i * 0.05 }}
          />
        );
      })}
      {(() => {
        const d = BALL_R + 3 + (3 + Math.round(aim.p * 9)) * 3.4;
        const s2 = px(3.2);
        return (
          <View style={{ position: 'absolute', left: ballX + Math.cos(aim.a) * px(d) - s2 / 2, top: ballY + Math.sin(aim.a) * px(d) - s2 / 2, width: s2, height: s2, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${aim.a}rad` }] }}>
            <View style={{ width: 0, height: 0, borderTopWidth: s2 / 2, borderBottomWidth: s2 / 2, borderLeftWidth: s2, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: palette.tangerine }} />
          </View>
        );
      })()}
    </View>
  ) : null;

  const powerColor = !aim ? palette.mint : aim.p < 0.4 ? palette.mint : aim.p < 0.75 ? palette.sunshine : palette.tangerine;

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 6 }}>
      <HudRow>
        <StatPill label="Hoyo" value={`${hud.hole + 1}/${s.course.length}`} icon="⛳" color={palette.sunshine} />
        <StatPill label="Par" value={hole.par} icon="🎯" />
        <StatPill label="Golpes" value={`${hud.strokes}/${limit}`} icon="🏌️" color={hud.strokes >= limit - 1 && hud.strokes > 0 ? palette.bubblegum : undefined} />
        {!multi && <StatPill label="Total" value={relPar(hud.rel)} icon="📋" />}
      </HudRow>
      {multi && <PlayerScores players={players} scores={hud.totals} current={hud.player} />}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={field.onLayout} {...pan.panHandlers}>
            <PlayField W={hole.w} H={hole.h} scale={scale} frame={frame} bg={C.garden}>
              <HoleArt hole={hole} idx={hud.hole} scale={scale} />
              <WaterRipples key={`w${hud.hole}`} hole={hole} px={scale} clock={clock} />
              <TunnelSwirls key={`t${hud.hole}`} hole={hole} px={scale} clock={clock} />
              {hole.sliders.slice(0, MAX_SLIDERS).map((sl, i) => {
                const xs = sl.pts.map((p) => p.x);
                const ys = sl.pts.map((p) => p.y);
                const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 2;
                return (
                  <Sprite key={`s${hud.hole}-${i}`} frame={frame} slot={SLOT_SLIDER + i} size={size} scale={scale}>
                    <SliderArt slider={sl} px={scale} castle={hole.gimmick === 'castillo'} />
                  </Sprite>
                );
              })}
              {hole.spinners[0] && (
                <Sprite key={`m${hud.hole}`} frame={frame} slot={SLOT_SPIN} size={hole.spinners[0].len * 2 + 6} scale={scale}>
                  <SpinnerArt sp={hole.spinners[0]} px={scale} />
                </Sprite>
              )}
              <Sprite frame={frame} slot={SLOT_BALL} size={BALL_R * 2 + 2} scale={scale}>
                <BallArt px={scale} />
              </Sprite>
              <Flag x={hole.cup.x} y={hole.cup.y} px={scale} clock={clock} color={multi ? cur.color : palette.tangerine} />
              {aimLayer}
              <Caddie x={px(hole.caddie.x)} y={px(hole.caddie.y)} size={px(22)} mood={mood} say={say} fieldW={fieldW} fieldH={fieldH} reducedMotion={reducedMotion} jumpKey={jumpKey} />
              <View pointerEvents="none" style={{ position: 'absolute', left: 6, top: 6, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, boxShadow: `2px 2px 0px ${palette.ink}` }}>
                <Text style={{ fontSize: 13 }}>{hole.emoji}</Text>
                <Text variant="tiny" color={palette.ink}>
                  {hole.name.toUpperCase()}
                </Text>
              </View>
              {aim && (
                <View pointerEvents="none" style={{ position: 'absolute', left: fieldW * 0.2, right: fieldW * 0.2, bottom: 8, height: 16, borderRadius: 8, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.round(aim.p * 100)}%`, height: '100%', backgroundColor: powerColor }} />
                  <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                    <Text variant="tiny" color={palette.ink}>
                      FUERZA {Math.round(aim.p * 100)}%
                    </Text>
                  </View>
                </View>
              )}
              <ParticleLayer emitter={emitter} disabled={reducedMotion} />
            </PlayField>
            {result && (
              <Animated.View pointerEvents="none" entering={ZoomIn.springify().damping(12)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ alignItems: 'center', gap: 2, paddingHorizontal: 18, paddingVertical: 12, borderRadius: radius.xl, borderWidth: 2, borderColor: palette.ink, backgroundColor: result.good ? palette.sunshine : palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
                  <Text style={{ fontSize: 40, lineHeight: 48 }}>{result.emoji}</Text>
                  <Text variant="h3" color={palette.ink} center>
                    {result.text}
                  </Text>
                  <Text variant="small" color={palette.ink} center>
                    {multi ? `${players[result.player].emoji} ${players[result.player].name} · ` : ''}
                    {result.sunk ? `${result.strokes} ${result.strokes === 1 ? 'golpe' : 'golpes'} (par ${result.par})` : `Anotamos ${result.strokes} golpes`}
                  </Text>
                </View>
              </Animated.View>
            )}
            {!started && (
              <StartOverlay
                emoji="⛳"
                title="Mini Golf Pandi"
                hint={`Arrastra hacia atrás (como una resortera) para apuntar y elegir la fuerza, y suelta para tirar. ¡Mete la pelota en ${s.course.length} hoyos con pocos golpes!`}
                onStart={start}
              />
            )}
          </View>
        )}
      </View>
      {started && !finished && (
        <Text variant="tiny" center color={theme.colors.textMuted}>
          {multi ? `Turno de ${cur.emoji} ${cur.name} · ` : ''}Arrastra hacia atrás y suelta · Máximo {limit} golpes
        </Text>
      )}
      {finished && <Scorecard s={s} players={players} onDone={finish} />}
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <ThumbArt size={size} />
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'minigolf',
  title: 'Mini Golf Pandi',
  tagline: '9 hoyos con molinos, lagunas y túneles mágicos',
  emoji: '⛳',
  color: palette.mint,
  category: 'arcade',
  modes: ['solo', 'turnos'],
  minPlayers: 1,
  maxPlayers: 4,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Arrastra el dedo hacia atrás, como una resortera: la flecha muestra hacia dónde va y la barra, la fuerza. Suelta para tirar.',
    'Cada hoyo tiene un "par": los golpes que debería tomar. ¡Trata de hacer menos!',
    'Si la pelota llega muy rápido al hoyo, salta por encima. Cerca del hoyo, tira suave.',
    'Agua 💧: la pelota vuelve atrás y sumas 1 golpe. Arena 🏖️: se frena. Postes 🔴: rebotan fuerte.',
    'Hay molinos, paredes que se mueven, lomas con flechas y un túnel mágico 🌀.',
    `En cada hoyo tienes como máximo par + ${EXTRA} golpes.`,
    'Por turnos: cada peque juega el hoyo y gana quien haga menos golpes en total.',
  ],
  component: MiniGolfGame,
};
