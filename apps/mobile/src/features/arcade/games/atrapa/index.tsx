import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { hash01, hideSprite, Sprite, useFixedLoop, writeSprite } from '../../engine/arena';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { useFieldMap } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { BASKET_W, BASKET_Y, fruitPoints, H, initCatch, ITEM_EMOJI, KINDS, MAX_PARTICLES, stepCatch, W, type CatchInput } from './logic';
import { FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, starsFor, useFrameBuffer, useWebKeys, worldScale, setShake } from './ui';

const PER_KIND = 4;
const SLOT_BASKET = 0;
const SLOT_ITEMS = 1;
const SLOT_SPARKS = SLOT_ITEMS + KINDS * PER_KIND;
const SLOTS = SLOT_SPARKS + MAX_PARTICLES;

function AtrapaGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const scale = worldScale(stage.width, stage.height, W, H);
  const sim = useRef(initCatch(setup.seed, setup.difficulty));
  const input = useRef<CatchInput>({ dir: 0, target: null });
  const keys = useRef({ l: false, r: false });
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const shake = useRef(0);
  const { ref: fieldRef, ...field } = useFieldMap();
  const ticks = useRef(0);
  const lastHud = useRef('');
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const [hud, setHud] = useState({ score: 0, lives: 3, combo: 0 });

  const pack = () => {
    const s = sim.current;
    writeSprite(buf, SLOT_BASKET, s.basketX, BASKET_Y - 3, 1, s.hurt > 0 ? Math.sin(s.t * 40) * 0.25 : 0);
    const used = new Array(KINDS).fill(0);
    for (const it of s.items) {
      if (!it.active || used[it.kind] >= PER_KIND) continue;
      writeSprite(buf, SLOT_ITEMS + it.kind * PER_KIND + used[it.kind], it.x, it.y, 1, it.rot);
      used[it.kind]++;
    }
    for (let k = 0; k < KINDS; k++) for (let j = used[k]; j < PER_KIND; j++) hideSprite(buf, SLOT_ITEMS + k * PER_KIND + j);
    s.sparks.forEach((p, i) => (p.life > 0 ? writeSprite(buf, SLOT_SPARKS + i, p.x, p.y, Math.min(1, p.life * 2.5), 0, p.tint) : hideSprite(buf, SLOT_SPARKS + i)));
    if (shake.current > 0.05) {
      setShake(buf, (hash01(ticks.current, 1) - 0.5) * shake.current * 2, (hash01(ticks.current, 2) - 0.5) * shake.current * 2);
      shake.current *= 0.86;
    } else {
      setShake(buf, 0, 0);
    }
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFixedLoop(started && !paused && !over, (dt) => {
    ticks.current++;
    if (input.current.target === null) input.current.dir = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
    const s = stepCatch(sim.current, input.current, dt);
    if (s.events.length) {
      const [bx, by] = field.map(2 + s.basketX * scale, 2 + (BASKET_Y - 6) * scale);
      for (const e of s.events) {
        if (e === 'catch' || e === 'star') {
          fx.good();
          if (e === 'star') {
            fx.play('star');
            juice.sparkle(bx, by, ['#FFC83D', '#FFF7EC']);
            juice.ring(bx, by, '#FFC83D', 140);
            juice.popup('+50 ⭐', bx, by - 16, { big: true });
          } else {
            fx.play('pop', { pitch: 1 + Math.min(10, s.combo) * 0.05 });
            juice.burst(bx, by, { count: 8, speed: 200, angle: -Math.PI / 2, spread: 1.6 });
            juice.popup(`+${fruitPoints(s.combo - 1)}`, bx, by - 10);
          }
          if (s.combo >= 3) juice.comboSet(s.combo);
          if (s.combo > 0 && s.combo % 10 === 0) juice.banner(`¡COMBO x${s.combo}!`, { emoji: '🔥' });
        } else if (e === 'hit') {
          fx.bad();
          fx.play('hit');
          juice.comboReset();
          juice.flash('#F2384B', 0.22);
          juice.hitStop(110);
          juice.smoke(bx, by);
          if (!reducedMotion) shake.current = 2.5;
        } else if (e === 'over') {
          juice.slowMo(800, 0.25);
        }
      }
      if (s.events.includes('over')) setOver(true);
      s.events.length = 0;
    }
    pack();
    const key = `${s.score}|${s.lives}|${s.combo}`;
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud({ score: s.score, lives: s.lives, combo: s.combo });
    }
  });

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const t = setTimeout(
      () =>
        onFinish({
          score: s.score,
          won: s.score > 0,
          stars: starsFor(s.score, 150, 500, 1200),
          summary: `Atrapaste ${fmt(s.caught)} ${s.caught === 1 ? 'fruta' : 'frutas'} · mejor combo x${s.bestCombo}`,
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
      else if (code === 'Space' && !started) setStarted(true);
      else return false;
      input.current.target = null;
      return true;
    },
    (code) => {
      if (LEFT_KEYS.includes(code)) keys.current.l = false;
      if (RIGHT_KEYS.includes(code)) keys.current.r = false;
    },
  );

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      if (scale) input.current.target = e.x / scale;
    },
    onUpdate: (e) => {
      if (scale) input.current.target = e.x / scale;
    },
    onFinalize: () => {
      input.current.target = null;
    },
  });

  const px = (u: number) => u * scale;

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="🍓" color={palette.sunshine} />
        <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
        {hud.combo >= 3 && <StatPill label="Combo" value={`x${hud.combo}`} icon="🔥" color={palette.bubblegum} />}
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View>
            <GestureDetector gesture={pan}>
              <View ref={fieldRef} collapsable={false} onLayout={field.onLayout} accessible accessibilityLabel="Zona de juego: arrastra para mover la canasta">
                <PlayField W={W} H={H} scale={scale} frame={frame} bg={palette.sky}>
                  {/* soft hills */}
                  <View style={{ position: 'absolute', left: -px(10), right: -px(10), bottom: -px(6), height: px(22), borderTopLeftRadius: px(60), borderTopRightRadius: px(60), backgroundColor: palette.lime, borderTopWidth: 2, borderColor: palette.ink }} />
                  <Text style={{ position: 'absolute', left: px(8), top: px(8), fontSize: px(9) }}>☁️</Text>
                  <Text style={{ position: 'absolute', right: px(14), top: px(22), fontSize: px(7) }}>☁️</Text>
                  <Sprite frame={frame} slot={SLOT_BASKET} size={BASKET_W + 2} scale={scale}>
                    <Text style={{ fontSize: px(7), lineHeight: px(8), marginBottom: -px(2) }}>🐼</Text>
                    <View style={{ width: px(BASKET_W), height: px(7), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, borderTopLeftRadius: px(1), borderTopRightRadius: px(1), borderBottomLeftRadius: px(5), borderBottomRightRadius: px(5), boxShadow: `2px 2px 0px ${palette.ink}` }} />
                  </Sprite>
                  {Array.from({ length: KINDS * PER_KIND }, (_, i) => (
                    <Sprite key={i} frame={frame} slot={SLOT_ITEMS + i} size={10} scale={scale}>
                      <Text style={{ fontSize: px(7.5), lineHeight: px(9.5) }}>{ITEM_EMOJI[Math.floor(i / PER_KIND)]}</Text>
                    </Sprite>
                  ))}
                  {Array.from({ length: MAX_PARTICLES }, (_, i) => (
                    <Sprite key={`p${i}`} frame={frame} slot={SLOT_SPARKS + i} size={2.2} scale={scale} tinted style={{ borderRadius: px(1.1), borderWidth: 1, borderColor: palette.ink }} />
                  ))}
                </PlayField>
              </View>
            </GestureDetector>
            {!started && <StartOverlay emoji="🧺" title="Atrapa la fruta" hint="Arrastra para mover la canasta. ¡Esquiva las piedras y los cactus!" onStart={() => setStarted(true)} />}
            {over && <FieldMessage emoji="🍉" text="¡Se acabó!" />}
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'atrapa',
  title: 'Atrapa la fruta',
  tagline: 'Llena tu canasta y esquiva las piedras',
  emoji: '🧺',
  color: palette.lime,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  juice: 'manual',
  scoring: 'score',
  rules: [
    'Mueve la canasta arrastrando el dedo (o con las flechas en el compu).',
    'Cada fruta suma puntos. Si atrapas varias seguidas haces combo y valen más.',
    'La estrella dorada ⭐ vale 50 puntos.',
    'Si atrapas una piedra 🪨 o un cactus 🌵 pierdes una vida. ¡Tienes 3!',
    'Todo cae cada vez más rápido. ¡Aguanta lo que más puedas!',
  ],
  component: AtrapaGame,
};
