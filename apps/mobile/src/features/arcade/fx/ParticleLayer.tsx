/**
 * Pooled particles simulated on the UI thread (Reanimated frame callback + shared arrays).
 * React never re-renders per frame: spawning sends a small batch to the UI thread and every
 * pooled view reads its slot from a shared value. Pools are capped, so a flood of bursts
 * just recycles the oldest particles.
 */
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { createEmitter, FX_COLORS, type Emitter, type ParticleKind, type Spawn } from './emitter';

const STRIDE = 11; // x, y, vx, vy, life, maxLife, size, color, gravity, rot, spin
const POOLS: Record<ParticleKind, number> = { dot: 30, confetti: 28, star: 14, ring: 6 };
const KINDS: ParticleKind[] = ['dot', 'confetti', 'star', 'ring'];
const COLORS = FX_COLORS as readonly string[];

/** Local emitter for a game's own field (coordinates in the field's pixels). */
export function useEmitter(): Emitter {
  return useMemo(() => createEmitter(), []);
}

const REF: Record<ParticleKind, number> = { ring: 100, star: 22, confetti: 10, dot: 9 };

function Particle({ pool, i, kind }: { pool: SharedValue<number[]>; i: number; kind: ParticleKind }) {
  const ref = REF[kind];
  const style = useAnimatedStyle(() => {
    const b = pool.value;
    const k = i * STRIDE;
    const life = b[k + 4] ?? 0;
    if (life <= 0) return { opacity: 0, transform: [{ translateX: -999 }, { translateY: -999 }, { scale: 0.001 }] };
    const max = b[k + 5] || 1;
    const p = 1 - life / max; // 0 → 1
    const f = b[k + 6] / ref;
    const half = ref / 2;
    const color = COLORS[b[k + 7]] ?? COLORS[1];
    if (kind === 'ring') {
      const s = (0.15 + p * 0.85) * f;
      return { opacity: 1 - p, borderColor: color, transform: [{ translateX: b[k] - half }, { translateY: b[k + 1] - half }, { scale: s }] };
    }
    const s = kind === 'star' ? (p < 0.2 ? p * 5 * 1.2 : 1.2 - (p - 0.2) * 0.9) : 1 - p * 0.7;
    return {
      opacity: p > 0.75 ? (1 - p) * 4 : 1,
      backgroundColor: kind === 'star' ? 'transparent' : color,
      color,
      transform: [{ translateX: b[k] - half }, { translateY: b[k + 1] - half }, { rotate: `${b[k + 9]}rad` }, { scale: Math.max(0.001, s * f) }],
    };
  });
  const size = ref;
  if (kind === 'star') {
    return (
      <Animated.Text style={[styles.abs, { width: size, height: size, fontSize: size * 0.9, lineHeight: size, textAlign: 'center', fontWeight: '900' }, style]} pointerEvents="none">
        ★
      </Animated.Text>
    );
  }
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.abs,
        kind === 'ring'
          ? { width: size, height: size, borderRadius: size / 2, borderWidth: 4 }
          : kind === 'confetti'
            ? { width: size, height: size * 1.5, borderRadius: 2, borderWidth: 1.5, borderColor: '#1E1B2E' }
            : { width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: '#1E1B2E' },
        style,
      ]}
    />
  );
}

/** Draws particles from `emitter`. Place it absolutely over the area whose pixels the emitter uses. */
export function ParticleLayer({ emitter, disabled }: { emitter: Emitter; disabled?: boolean }) {
  const dot = useSharedValue<number[]>(new Array(POOLS.dot * STRIDE).fill(0));
  const confetti = useSharedValue<number[]>(new Array(POOLS.confetti * STRIDE).fill(0));
  const star = useSharedValue<number[]>(new Array(POOLS.star * STRIDE).fill(0));
  const ring = useSharedValue<number[]>(new Array(POOLS.ring * STRIDE).fill(0));
  const cursor = useSharedValue<number[]>([0, 0, 0, 0]);
  const alive = useSharedValue(0);

  useEffect(() => {
    if (disabled) return;
    return emitter.subscribe((items: Spawn[]) => {
      const flat: number[] = [];
      for (const it of items) flat.push(KINDS.indexOf(it.kind), it.x, it.y, it.vx, it.vy, it.life, it.size, it.color, it.gravity, it.spin);
      scheduleOnUI((data: number[]) => {
        'worklet';
        const pools = [dot, confetti, star, ring];
        const caps = [30, 28, 14, 6];
        const arrs = [dot.value.slice(), confetti.value.slice(), star.value.slice(), ring.value.slice()];
        const cur = cursor.value.slice();
        const touched = [false, false, false, false];
        for (let j = 0; j < data.length; j += 10) {
          const kd = data[j];
          const a = arrs[kd];
          const slot = cur[kd] % caps[kd];
          cur[kd] = slot + 1;
          const k = slot * 11;
          a[k] = data[j + 1];
          a[k + 1] = data[j + 2];
          a[k + 2] = data[j + 3];
          a[k + 3] = data[j + 4];
          a[k + 4] = data[j + 5];
          a[k + 5] = data[j + 5];
          a[k + 6] = data[j + 6];
          a[k + 7] = data[j + 7];
          a[k + 8] = data[j + 8];
          a[k + 9] = 0;
          a[k + 10] = data[j + 9];
          touched[kd] = true;
        }
        for (let p = 0; p < 4; p++) if (touched[p]) pools[p].value = arrs[p];
        cursor.value = cur;
        alive.value = 1;
      }, flat);
    });
  }, [emitter, disabled, dot, confetti, star, ring, cursor, alive]);

  useFrameCallback((info) => {
    'worklet';
    if (!alive.value) return;
    const dt = Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000);
    const pools = [dot, confetti, star, ring];
    let any = false;
    for (let p = 0; p < 4; p++) {
      const src = pools[p].value;
      let has = false;
      for (let k = 4; k < src.length; k += 11) {
        if (src[k] > 0) {
          has = true;
          break;
        }
      }
      if (!has) continue;
      const a = src.slice();
      for (let k = 0; k < a.length; k += 11) {
        if (a[k + 4] <= 0) continue;
        a[k + 4] -= dt;
        a[k] += a[k + 2] * dt;
        a[k + 1] += a[k + 3] * dt;
        a[k + 3] += a[k + 8] * dt;
        const drag = p === 1 ? 0.985 : 0.965;
        a[k + 2] *= drag;
        if (p !== 1) a[k + 3] *= 0.985;
        a[k + 9] += a[k + 10] * dt;
        if (a[k + 4] > 0) any = true;
      }
      pools[p].value = a;
    }
    if (!any) alive.value = 0;
  });

  if (disabled) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: POOLS.ring }, (_, i) => (
        <Particle key={`r${i}`} pool={ring} i={i} kind="ring" />
      ))}
      {Array.from({ length: POOLS.dot }, (_, i) => (
        <Particle key={`d${i}`} pool={dot} i={i} kind="dot" />
      ))}
      {Array.from({ length: POOLS.confetti }, (_, i) => (
        <Particle key={`c${i}`} pool={confetti} i={i} kind="confetti" />
      ))}
      {Array.from({ length: POOLS.star }, (_, i) => (
        <Particle key={`s${i}`} pool={star} i={i} kind="star" />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute', left: 0, top: 0 } });
