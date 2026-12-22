/**
 * Ritmo Pandi: tap the lanes when the notes reach the line. Original synthesized songs,
 * Pandi dances to the beat. Notes are Sprites fed from a shared buffer (no per-frame renders).
 */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { Pandi, type Mood } from '../../characters';
import { hideSprite, Sprite, TINT, writeSprite } from '../../engine/arena';
import { useAnchor, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { noteName } from '../../fx/recipes';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { PlayField, StartOverlay, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { judgeTap, makeSong, maxScore, multiplier, newScore, SONGS, starsFor, sweepMisses, type Judgment } from './logic';

const W = 100;
const H = 140;
const TOP = -6;
const HIT_Y = 120;
const NOTE_SLOTS = 28;
const LANE_COLORS = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum];
const LANE_TINT = [TINT.p0, TINT.p1, TINT.p2, TINT.p3];
const KEYS3 = [
  ['KeyD', 'ArrowLeft'],
  ['KeyF', 'ArrowDown', 'Space'],
  ['KeyJ', 'ArrowRight'],
];
const KEYS4 = [
  ['KeyD', 'ArrowLeft'],
  ['KeyF', 'ArrowDown'],
  ['KeyJ', 'ArrowUp'],
  ['KeyK', 'ArrowRight'],
];
const NOTE_GLYPH = ['♪', '♫', '♩', '♬'];

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/* ───────────── Pandi dancer ───────────── */

interface DancerApi {
  beat(): void;
  perfect(): void;
  miss(): void;
}

function Dancer({ ref, size, reducedMotion }: { ref: Ref<DancerApi>; size: number; reducedMotion: boolean }) {
  const j = useJuicy({ reducedMotion });
  const [mood, setMood] = useState<Mood>('happy');
  const moodTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const side = useRef(1);
  useEffect(() => () => clearTimeout(moodTimer.current), []);
  useImperativeHandle(ref, () => {
    const setFor = (m: Mood, ms: number) => {
      setMood(m);
      clearTimeout(moodTimer.current);
      moodTimer.current = setTimeout(() => setMood('happy'), ms);
    };
    return {
      beat: () => {
        side.current = -side.current;
        j.squash(0.1);
      },
      perfect: () => {
        j.jump(18);
        setFor('wow', 500);
      },
      miss: () => {
        j.wobble();
        setFor('sad', 650);
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View style={j.style}>
      <Pandi size={size} mood={mood} />
    </Animated.View>
  );
}

/* ───────────── lane pad ───────────── */

function LanePad({ lane, lanes, scale, flash, onTap }: { lane: number; lanes: number; scale: number; flash: SharedValue<number>; onTap: (lane: number) => void }) {
  const laneW = W / lanes;
  const glow = useAnimatedStyle(() => ({ opacity: flash.value * 0.45 }));
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: 1 + flash.value * 0.25 }] }));
  const d = Math.min(laneW * 0.72, 18) * scale;
  return (
    <Pressable
      onPressIn={() => onTap(lane)}
      accessibilityRole="button"
      accessibilityLabel={`Carril ${lane + 1}`}
      style={{ position: 'absolute', left: lane * laneW * scale, top: 0, width: laneW * scale, height: H * scale }}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: LANE_COLORS[lane] }, glow]} />
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', left: (laneW * scale - d) / 2, top: HIT_Y * scale - d / 2, width: d, height: d, borderRadius: d / 2, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.cream, boxShadow: `2px 3px 0px ${palette.ink}`, alignItems: 'center', justifyContent: 'center' },
          ring,
        ]}
      >
        <View style={{ width: d * 0.5, height: d * 0.5, borderRadius: d, backgroundColor: LANE_COLORS[lane], opacity: 0.7 }} />
      </Animated.View>
    </Pressable>
  );
}

/* ───────────── game ───────────── */

function RitmoGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const [song] = useState(() => makeSong(setup.variant ?? 'bambu', setup.difficulty));
  const lanes = song.lanes;
  const score = useRef(newScore());
  const songT = useRef(0);
  const beatIdx = useRef(0);
  const { buf, frame, push } = useFrameBuffer(NOTE_SLOTS);
  const dancer = useRef<DancerApi | null>(null);
  const { ref: anchorRef, ...anchor } = useAnchor();
  const origin = useRef({ x: 0, y: 0 });
  const f0 = useSharedValue(0);
  const f1 = useSharedValue(0);
  const f2 = useSharedValue(0);
  const f3 = useSharedValue(0);
  const flashes = [f0, f1, f2, f3];
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const [hud, setHud] = useState({ score: 0, combo: 0, progress: 0 });
  const hudKey = useRef('');
  const keymap = lanes === 4 ? KEYS4 : KEYS3;

  // field takes the space left under the dancer row
  const dancerH = Math.min(96, Math.max(60, stage.height * 0.16));
  const scale = worldScale(stage.width - 8, stage.height - dancerH - 12, W, H);
  const laneW = W / lanes;

  const measure = () => anchor.at((cx, cy, w, h) => (origin.current = { x: cx - w / 2, y: cy - h / 2 }));
  const toLayer = (wx: number, wy: number) => ({ x: origin.current.x + 2 + wx * scale, y: origin.current.y + 2 + wy * scale });

  const pack = () => {
    const t = songT.current;
    let slot = 0;
    for (const n of song.notes) {
      const dtn = n.t - t;
      if (dtn > song.travel) break;
      if (n.judged === 1 || n.judged === 2) continue;
      if (dtn < -0.35) continue;
      if (slot >= NOTE_SLOTS) break;
      const y = HIT_Y - (dtn / song.travel) * (HIT_Y - TOP);
      const s = n.judged === 3 ? 0.75 : 0.85 + 0.25 * (1 - Math.max(0, dtn) / song.travel);
      writeSprite(buf, slot, (n.lane + 0.5) * laneW, y, s, n.judged === 3 ? 0.6 : 0, n.judged === 3 ? TINT.ink : LANE_TINT[n.lane]);
      slot += 1;
    }
    while (slot < NOTE_SLOTS) { hideSprite(buf, slot); slot += 1; }
    push();
  };

  const syncHud = () => {
    const sc = score.current;
    const progress = Math.min(1, songT.current / song.end);
    const k = `${sc.score}|${sc.combo}|${Math.floor(progress * 20)}`;
    if (k !== hudKey.current) {
      hudKey.current = k;
      setHud({ score: sc.score, combo: sc.combo, progress });
    }
  };

  const showJudgment = (lane: number, j: Judgment, combo: number) => {
    const p = toLayer((lane + 0.5) * laneW, HIT_Y - 14);
    if (j === 'miss') {
      juice.popup('Ups', p.x, p.y, { color: palette.cream });
      juice.comboReset();
      dancer.current?.miss();
      return;
    }
    const perfect = j === 'perfect';
    juice.popup(perfect ? '¡Perfecto!' : 'Bien', p.x, p.y, { color: perfect ? palette.sunshine : palette.mint, big: perfect });
    const hp = toLayer((lane + 0.5) * laneW, HIT_Y);
    juice.burst(hp.x, hp.y, { count: perfect ? 12 : 6, colors: [LANE_COLORS[lane], '#FFC83D'], speed: perfect ? 280 : 180 });
    if (perfect) {
      juice.ring(hp.x, hp.y, LANE_COLORS[lane], 70);
      dancer.current?.perfect();
    }
    juice.comboSet(combo);
    if (combo > 0 && combo % 10 === 0) {
      juice.banner(`¡COMBO x${combo}!`, { emoji: '🎶', color: LANE_COLORS[(combo / 10) % 4] });
      fx.play('levelup', { volume: 0.7 });
      fx.haptic('heavy');
    }
  };

  const tap = (lane: number) => {
    if (!started || paused || over || lane >= lanes) return;
    flashes[lane].set(withSequence(withTiming(1, { duration: 40 }), withTiming(0, { duration: 220 })));
    const r = judgeTap(song, score.current, lane, songT.current, setup.difficulty);
    if (!r) {
      fx.play('click', { volume: 0.4 });
      return;
    }
    fx.play(noteName(r.note.pitch), { volume: r.j === 'perfect' ? 1 : 0.8 });
    fx.haptic(r.j === 'perfect' ? 'medium' : 'light');
    showJudgment(lane, r.j, score.current.combo);
    pack();
    syncHud();
  };

  // song clock: real time, only while running (no hit-stop here so music stays in sync)
  useEffect(() => {
    if (!started || paused || over) return;
    let raf = 0;
    let last = now();
    let alive = true;
    const loop = () => {
      if (!alive) return;
      const t = now();
      songT.current += Math.min(0.1, (t - last) / 1000);
      last = t;
      const st = songT.current;
      while (beatIdx.current < song.beats.length && song.beats[beatIdx.current].t <= st) {
        const b = song.beats[beatIdx.current];
        beatIdx.current += 1;
        fx.play(b.kind, { volume: b.kind === 'hat' ? 0.5 : 0.8 });
        if (b.kind === 'kick') dancer.current?.beat();
      }
      const missed = sweepMisses(song, score.current, st, setup.difficulty);
      if (missed.length) {
        fx.play('bump', { volume: 0.4 });
        showJudgment(missed[missed.length - 1].lane, 'miss', 0);
      }
      pack();
      syncHud();
      if (st >= song.end) {
        setOver(true);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, paused, over]);

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!over) return;
    const sc = score.current;
    const max = maxScore(song);
    const stars = starsFor(sc.score, max);
    if (stars >= 2) juice.celebrate();
    const t = setTimeout(
      () =>
        onFinish({
          score: sc.score,
          won: stars >= 1,
          stars,
          summary: `${song.info.emoji} ${song.info.name}: ${fmt(sc.perfect)} perfectos, ${fmt(sc.good)} bien · combo x${sc.bestCombo}`,
        }),
      900,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const start = () => {
    measure();
    setStarted(true);
    fx.play('go');
    juice.banner(song.info.name, { emoji: song.info.emoji });
  };

  useWebKeys((code) => {
    const lane = keymap.findIndex((ks) => ks.includes(code));
    if (lane < 0) return false;
    if (!started) {
      if (code === 'Space') start();
      return true;
    }
    tap(lane);
    return true;
  });

  const px = (u: number) => u * scale;
  const mult = multiplier(hud.combo);

  return (
    <View style={{ flex: 1, gap: 6, paddingVertical: 6 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="🎵" color={palette.sunshine} />
        <StatPill label="Combo" value={`x${hud.combo}`} icon="🔥" color={hud.combo >= 10 ? palette.bubblegum : undefined} />
        {mult > 1 && <StatPill label="Multi" value={`×${mult}`} icon="⚡" color={palette.mint} />}
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <>
            <View style={{ height: dancerH, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 12 }}>
              <Text style={{ fontSize: dancerH * 0.3 }}>{song.info.emoji}</Text>
              <Dancer ref={dancer} size={dancerH} reducedMotion={reducedMotion} />
              <View style={{ width: 90, gap: 4, paddingBottom: 10 }}>
                <Text variant="tiny" numberOfLines={1}>
                  {song.info.name}
                </Text>
                <View style={{ height: 10, borderRadius: 5, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
                  <View style={{ width: `${hud.progress * 100}%`, height: '100%', backgroundColor: palette.tangerine }} />
                </View>
              </View>
            </View>
            <View ref={anchorRef} collapsable={false} onLayout={measure}>
              <PlayField W={W} H={H} scale={scale} frame={frame} bg={palette.night3}>
                {/* lane stripes */}
                {Array.from({ length: lanes }, (_, l) => (
                  <View key={l} style={{ position: 'absolute', left: px(l * laneW), top: 0, width: px(laneW), height: px(H), backgroundColor: LANE_COLORS[l], opacity: l % 2 ? 0.1 : 0.16, borderRightWidth: l < lanes - 1 ? 1 : 0, borderColor: 'rgba(255,247,236,0.25)' }} />
                ))}
                {/* hit line */}
                <View style={{ position: 'absolute', left: 0, right: 0, top: px(HIT_Y) - 2, height: 4, backgroundColor: palette.cream, opacity: 0.6 }} />
                {Array.from({ length: NOTE_SLOTS }, (_, i) => (
                  <Sprite key={i} frame={frame} slot={i} size={Math.min(laneW * 0.62, 15)} scale={scale} tinted style={{ borderRadius: px(10), borderWidth: 2.5, borderColor: palette.ink, boxShadow: `2px 3px 0px ${palette.ink}` }}>
                    <Text style={{ fontSize: px(6.5), lineHeight: px(8), color: palette.ink, fontWeight: '900' }}>{NOTE_GLYPH[i % 4]}</Text>
                  </Sprite>
                ))}
                {Array.from({ length: lanes }, (_, l) => (
                  <LanePad key={`p${l}`} lane={l} lanes={lanes} scale={scale} flash={flashes[l]} onTap={tap} />
                ))}
              </PlayField>
            </View>
          </>
        )}
        {!started && (
          <StartOverlay
            emoji="🎶"
            title="Ritmo Pandi"
            hint={`Toca cada carril cuando la nota llegue a la línea. ¡Pandi baila contigo!${lanes === 4 ? ' (Teclas D F J K)' : ' (Teclas D F J)'}`}
            onStart={start}
          />
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        {Array.from({ length: lanes }, (_, l) => (
          <View key={l} style={{ width: 14, height: 14, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: LANE_COLORS[l] }} />
        ))}
      </View>
    </View>
  );
}

/* ───────────── hub thumbnail ───────────── */

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={j.style}>
        <Pandi size={size * 0.9} mood="silly" />
      </Animated.View>
      <Text style={{ position: 'absolute', right: 0, top: 0, fontSize: size * 0.28 }}>🎵</Text>
    </View>
  );
}

export const def: GameDef = {
  id: 'ritmo',
  title: 'Ritmo Pandi',
  tagline: '¡Toca al ritmo y haz bailar a Pandi!',
  emoji: '🎶',
  color: palette.bubblegum,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  variants: { label: 'Canción', default: 'bambu', options: SONGS.map((s) => ({ value: s.id, label: `${s.emoji} ${s.name}` })) },
  rules: [
    'Las notas bajan por los carriles. Tócalas justo cuando lleguen a la línea blanca.',
    '¡Perfecto! vale 100 puntos y Bien vale 50.',
    'Si encadenas notas haces combo y tus puntos se multiplican (hasta ×3).',
    'En Fácil las notas bajan más lento y tienes más tiempo para atinarle.',
    'En el compu usa las teclas D F J (y K en Difícil) o las flechas.',
  ],
  component: RitmoGame,
};
