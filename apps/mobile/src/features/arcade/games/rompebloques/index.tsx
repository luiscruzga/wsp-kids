import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { hash01, hideSprite, Sprite, TINTS, useFixedLoop, writeSprite } from '../../engine/arena';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { useFieldMap } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, starsFor, useFrameBuffer, useWebKeys, worldScale, setShake } from '../atrapa/ui';
import {
  BALL_R,
  BLOCK_H,
  BLOCK_W,
  H,
  initBreak,
  MAX_BALLS,
  MAX_SPARKS,
  PADDLE_H,
  PADDLE_W,
  PADDLE_W_BIG,
  PADDLE_Y,
  POWER_EMOJI,
  POWER_KINDS,
  stepBreak,
  W,
  type Block,
  type BreakInput,
} from './logic';

const PER_POWER = 2;
const SLOT_PADDLE = 0;
const SLOT_PADDLE_BIG = 1;
const SLOT_BALLS = 2;
const SLOT_POWERS = SLOT_BALLS + MAX_BALLS;
const SLOT_SPARKS = SLOT_POWERS + POWER_KINDS * PER_POWER;
const SLOTS = SLOT_SPARKS + MAX_SPARKS;

const POWER_NAMES = ['¡Paleta gigante!', '¡Multi-pelota!', '¡Cámara lenta!', '¡Vida extra!'];

function snapshot(blocks: Block[]) {
  return blocks.map((b) => ({ x: b.x, y: b.y, hp: b.hp, maxHp: b.maxHp, tint: b.tint }));
}

function RompeBloques({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const scale = worldScale(stage.width, stage.height, W, H);
  const [initial] = useState(() => initBreak(setup.seed, setup.difficulty));
  const sim = useRef(initial);
  const input = useRef<BreakInput>({ dir: 0, target: null, launch: false });
  const keys = useRef({ l: false, r: false });
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const shake = useRef(0);
  const ticks = useRef(0);
  const lastHud = useRef('');
  const lastVersion = useRef(-1);
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const [blocks, setBlocks] = useState(() => snapshot(initial.blocks));
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, stuck: true });
  const [toast, setToast] = useState<string | null>(null);
  const { ref: fieldRef, ...field } = useFieldMap();

  const pack = () => {
    const s = sim.current;
    const big = s.growT > 0;
    writeSprite(buf, SLOT_PADDLE, s.paddleX, PADDLE_Y, big ? 0 : 1);
    writeSprite(buf, SLOT_PADDLE_BIG, s.paddleX, PADDLE_Y, big ? 1 : 0);
    s.balls.forEach((b, i) => (b.active ? writeSprite(buf, SLOT_BALLS + i, b.x, b.y, 1) : hideSprite(buf, SLOT_BALLS + i)));
    const used = new Array(POWER_KINDS).fill(0);
    for (const p of s.powers) {
      if (!p.active || used[p.kind] >= PER_POWER) continue;
      writeSprite(buf, SLOT_POWERS + p.kind * PER_POWER + used[p.kind], p.x, p.y, 1, Math.sin(s.t * 6) * 0.25);
      used[p.kind]++;
    }
    for (let k = 0; k < POWER_KINDS; k++) for (let j = used[k]; j < PER_POWER; j++) hideSprite(buf, SLOT_POWERS + k * PER_POWER + j);
    s.sparks.forEach((p, i) => (p.life > 0 ? writeSprite(buf, SLOT_SPARKS + i, p.x, p.y, Math.min(1, p.life * 3), 0, p.tint) : hideSprite(buf, SLOT_SPARKS + i)));
    if (shake.current > 0.05) {
      setShake(buf, (hash01(ticks.current, 1) - 0.5) * shake.current * 2, (hash01(ticks.current, 2) - 0.5) * shake.current * 2);
      shake.current *= 0.85;
    } else {
      setShake(buf, 0, 0);
    }
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1300);
    return () => clearTimeout(t);
  }, [toast]);

  useFixedLoop(started && !paused && !over, (dt) => {
    ticks.current++;
    if (input.current.target === null) input.current.dir = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
    const s = sim.current;
    const powersBefore = s.powers.map((p) => (p.active ? p.kind : -1));
    stepBreak(s, input.current, dt);
    input.current.launch = false;
    if (s.events.length) {
      const ev = s.events;
      const ball = s.balls.find((b) => b.active);
      const [bx, by] = ball ? field.map(2 + ball.x * scale, 2 + ball.y * scale) : field.map(2 + s.paddleX * scale, 2 + PADDLE_Y * scale);
      if (ev.includes('lose')) {
        fx.bad();
        fx.play('lose', { volume: 0.6 });
        juice.comboReset();
        juice.flash('#F2384B', 0.25);
        juice.shake(9);
        if (!reducedMotion) shake.current = 2.5;
      } else if (ev.includes('break') || ev.includes('level') || ev.includes('power')) {
        fx.good();
        if (ev.includes('break')) {
          const n = juice.comboHit();
          fx.play('pop', { pitch: 1 + Math.min(12, n) * 0.06 });
          juice.burst(bx, by, { count: 10, speed: 240 });
          if (n >= 3) juice.popup(`x${n}`, bx, by - 12, { color: '#FF7AA8' });
          juice.hitStop(28);
        }
        if (ev.includes('power')) fx.play('power');
        if (ev.includes('level')) {
          fx.play('levelup');
          juice.celebrate();
        }
      } else if (ev.includes('paddle')) {
        fx.play('boing', { volume: 0.5, pitch: 1.4 });
        juice.ring(...field.map(2 + s.paddleX * scale, 2 + PADDLE_Y * scale), '#4DA8FF', 50);
      } else if (ev.includes('hit')) fx.play('bump');
      if (ev.includes('wall')) fx.play('tick', { volume: 0.5 });
      if (ev.includes('power')) {
        const caught = powersBefore.findIndex((k, i) => k >= 0 && !s.powers[i].active && s.powers[i].y < H);
        if (caught >= 0) setToast(POWER_NAMES[powersBefore[caught]]);
      }
      if (s.events.includes('level')) setToast(`¡Nivel ${s.level}! 🎉`);
      if (s.events.includes('over')) setOver(true);
      s.events.length = 0;
    }
    if (s.blocksVersion !== lastVersion.current) {
      lastVersion.current = s.blocksVersion;
      setBlocks(snapshot(s.blocks));
    }
    pack();
    const key = `${s.score}|${s.lives}|${s.level}|${s.stuck}`;
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud({ score: s.score, lives: s.lives, level: s.level, stuck: s.stuck });
    }
  });

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const t = setTimeout(
      () =>
        onFinish({
          score: s.score,
          won: s.level > 1,
          stars: s.level >= 4 ? 3 : s.level >= 3 ? 2 : s.level >= 2 ? 1 : starsFor(s.score, 99999, 99999, 99999),
          summary: `Llegaste al nivel ${s.level} con ${fmt(s.score)} puntos`,
        }),
      1100,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useWebKeys(
    (code) => {
      if (LEFT_KEYS.includes(code)) keys.current.l = true;
      else if (RIGHT_KEYS.includes(code)) keys.current.r = true;
      else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        if (!started) setStarted(true);
        else input.current.launch = true;
      } else return false;
      input.current.target = null;
      return true;
    },
    (code) => {
      if (LEFT_KEYS.includes(code)) keys.current.l = false;
      if (RIGHT_KEYS.includes(code)) keys.current.r = false;
    },
  );

  const tap = useRef({ x: 0, y: 0, moved: false });
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      tap.current = { x: e.x, y: e.y, moved: false };
      if (scale) input.current.target = e.x / scale;
    },
    onUpdate: (e) => {
      if (Math.abs(e.x - tap.current.x) >= 10 || Math.abs(e.y - tap.current.y) >= 10) tap.current.moved = true;
      if (scale) input.current.target = e.x / scale;
    },
    onFinalize: () => {
      input.current.target = null;
      if (!tap.current.moved) input.current.launch = true;
    },
  });

  const px = (u: number) => u * scale;
  const paddle = (w: number) => (
    <View style={{ width: px(w), height: px(PADDLE_H), borderRadius: px(PADDLE_H / 2), backgroundColor: palette.tangerine, borderWidth: 2, borderColor: palette.ink, boxShadow: `2px 2px 0px ${palette.ink}` }} />
  );

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="🧱" color={palette.sunshine} />
        <StatPill label="Nivel" value={hud.level} />
        <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View>
            <GestureDetector gesture={pan}>
              <View ref={fieldRef} collapsable={false} onLayout={field.onLayout} accessible accessibilityLabel="Zona de juego: arrastra para mover la paleta y toca para lanzar">
                <PlayField W={W} H={H} scale={scale} frame={frame} bg={palette.night3}>
                  {blocks.map((b, i) =>
                    b.hp > 0 ? (
                      <View
                        key={i}
                        style={{
                          position: 'absolute',
                          left: px(b.x),
                          top: px(b.y),
                          width: px(BLOCK_W),
                          height: px(BLOCK_H),
                          borderRadius: px(1.2),
                          borderWidth: b.maxHp > 1 ? 3 : 2,
                          borderColor: palette.ink,
                          backgroundColor: TINTS[b.tint],
                          opacity: b.maxHp > 1 && b.hp < b.maxHp ? 0.6 : 1,
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: `1px 2px 0px ${palette.ink}`,
                        }}
                      >
                        {b.maxHp > 1 && <Text style={{ fontSize: px(3), lineHeight: px(3.8), color: palette.ink }}>{b.hp > 1 ? '★' : '✦'}</Text>}
                      </View>
                    ) : null,
                  )}
                  <Sprite frame={frame} slot={SLOT_PADDLE} size={PADDLE_W} scale={scale}>
                    {paddle(PADDLE_W)}
                  </Sprite>
                  <Sprite frame={frame} slot={SLOT_PADDLE_BIG} size={PADDLE_W_BIG} scale={scale}>
                    {paddle(PADDLE_W_BIG)}
                  </Sprite>
                  {Array.from({ length: MAX_BALLS }, (_, i) => (
                    <Sprite key={`b${i}`} frame={frame} slot={SLOT_BALLS + i} size={BALL_R * 2} scale={scale}>
                      <View style={{ width: px(BALL_R * 2), height: px(BALL_R * 2), borderRadius: px(BALL_R), backgroundColor: palette.cream, borderWidth: 1.5, borderColor: palette.sunshine }} />
                    </Sprite>
                  ))}
                  {Array.from({ length: POWER_KINDS * PER_POWER }, (_, i) => (
                    <Sprite key={`p${i}`} frame={frame} slot={SLOT_POWERS + i} size={7} scale={scale}>
                      <View style={{ width: px(7), height: px(7), borderRadius: px(2), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: px(4), lineHeight: px(5) }}>{POWER_EMOJI[Math.floor(i / PER_POWER)]}</Text>
                      </View>
                    </Sprite>
                  ))}
                  {Array.from({ length: MAX_SPARKS }, (_, i) => (
                    <Sprite key={`s${i}`} frame={frame} slot={SLOT_SPARKS + i} size={1.8} scale={scale} tinted style={{ borderRadius: px(0.4) }} />
                  ))}
                  {started && hud.stuck && !over && (
                    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: px(PADDLE_Y - 22), alignItems: 'center' }}>
                      <Text variant="bodyBold" color={palette.cream}>
                        Toca para lanzar 🚀
                      </Text>
                    </View>
                  )}
                  {toast && (
                    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: px(60), alignItems: 'center' }}>
                      <Text variant="h2" color={palette.sunshine}>
                        {toast}
                      </Text>
                    </View>
                  )}
                </PlayField>
              </View>
            </GestureDetector>
            {!started && <StartOverlay emoji="🧱" title="Rompe bloques" hint="Arrastra la paleta y no dejes caer la pelota. ¡Atrapa los premios que caen!" onStart={() => setStarted(true)} />}
            {over && <FieldMessage emoji="💥" text="¡Fin del juego!" />}
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'rompebloques',
  title: 'Rompe bloques',
  tagline: 'Rebota la pelota y rompe la pared',
  emoji: '🧱',
  color: palette.sky,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  juice: 'manual',
  scoring: 'score',
  rules: [
    'Arrastra el dedo para mover la paleta (o usa las flechas). Toca o aprieta Espacio para lanzar la pelota.',
    'Donde la pelota toque la paleta cambia su dirección: en las puntas sale más inclinada.',
    'Los bloques con ★ necesitan dos golpes.',
    'Atrapa los premios: ↔️ paleta gigante, ✨ tres pelotas, 🐢 cámara lenta y ❤️ vida extra.',
    'Rompe todos los bloques para pasar de nivel. ¡Tienes 3 vidas!',
  ],
  component: RompeBloques,
};
