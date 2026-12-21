/**
 * Egg hatching: the egg wobbles harder and harder (tap to help it), cracks with a flash and a
 * burst of sparks, and the pet pops out over spinning rays. With reduced motion the pet simply
 * fades in.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, ZoomIn, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import type { EggResult } from '@/lib/api-types';
import { candy, palette, radius } from '@/theme/tokens';
import { RARITY, SPECIES_BY_ID } from './catalog';
import { Egg, PetView, RarityTag } from './parts';

const SPARKS = 18;
const RAYS = 12;

function Spark({ i, t, color }: { i: number; t: SharedValue<number>; color: string }) {
  const angle = (i / SPARKS) * Math.PI * 2 + (i % 3) * 0.2;
  const dist = 120 + (i % 4) * 34;
  const size = 8 + (i % 3) * 5;
  const style = useAnimatedStyle(() => ({
    opacity: t.value <= 0 ? 0 : 1 - t.value,
    transform: [{ translateX: Math.cos(angle) * dist * t.value }, { translateY: Math.sin(angle) * dist * t.value + 60 * t.value * t.value }, { rotate: `${t.value * 360 * (i % 2 ? 1 : -1)}deg` }, { scale: 1.2 - t.value * 0.6 }],
  }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: i % 2 ? size / 2 : 2, backgroundColor: color, borderWidth: 1.5, borderColor: palette.ink }, style]} />;
}

function Rays({ color, spin }: { color: string; spin: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 320, height: 320, alignItems: 'center', justifyContent: 'center' }, style]}>
      {Array.from({ length: RAYS }, (_, i) => (
        <View key={i} style={{ position: 'absolute', width: 22, height: 320, alignItems: 'center', transform: [{ rotate: `${(i / RAYS) * 360}deg` }] }}>
          <View style={{ width: i % 2 ? 10 : 22, height: 120, borderRadius: 11, backgroundColor: color, opacity: i % 2 ? 0.35 : 0.6 }} />
        </View>
      ))}
    </Animated.View>
  );
}

export function HatchModal({ result, onClose, onAgain, canAgain }: { result: EggResult | null; onClose: () => void; onAgain?: () => void; canAgain?: boolean }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<'egg' | 'pet'>('egg');
  const cracked = useRef(false);
  const wobble = useSharedValue(0);
  const amp = useSharedValue(4);
  const eggScale = useSharedValue(1);
  const flash = useSharedValue(0);
  const burst = useSharedValue(0);
  const spin = useSharedValue(0);
  const key = result ? `${result.pet.id}-${result.pet.level}-${result.summary.stars.spent}` : '';

  useEffect(() => {
    if (!result) return;
    setPhase(reduced ? 'pet' : 'egg');
    cracked.current = !!reduced;
    burst.value = 0;
    flash.value = 0;
    eggScale.value = 1;
    if (reduced) return;
    amp.value = 4;
    amp.value = withTiming(16, { duration: 1500, easing: Easing.in(Easing.quad) });
    wobble.value = withRepeat(withSequence(withTiming(1, { duration: 90 }), withTiming(-1, { duration: 90 })), -1, true);
    spin.value = 0;
    spin.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear }), -1, false);
    const tick = setInterval(() => fx.play('tick', { volume: 0.5 }), 320);
    const t = setTimeout(() => crack(), 1650);
    return () => {
      clearInterval(tick);
      clearTimeout(t);
      cancelAnimation(wobble);
      cancelAnimation(spin);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reduced]);

  const crack = () => {
    if (cracked.current) return;
    cracked.current = true;
    cancelAnimation(wobble);
    wobble.value = 0;
    eggScale.value = withSequence(withTiming(1.25, { duration: 90 }), withTiming(0, { duration: 140 }));
    flash.value = withSequence(withTiming(0.9, { duration: 60 }), withTiming(0, { duration: 420 }));
    burst.value = 0;
    burst.value = withDelay(60, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }));
    fx.win();
    setPhase('pet');
  };

  const eggStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${wobble.value * amp.value}deg` }, { translateY: -Math.abs(wobble.value) * amp.value * 0.5 }, { scale: eggScale.value }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  if (!result) return null;
  const s = SPECIES_BY_ID.get(result.pet.species);
  const rarity = RARITY[result.pet.rarity];
  const big = result.pet.rarity === 'raro' || result.pet.rarity === 'legendario';
  const title = result.isNew ? `¡Salió ${s?.name ?? result.pet.speciesName}!` : result.refunded ? `¡${s?.name} otra vez!` : `¡${s?.name} subió a nivel ${result.pet.level}!`;
  const sub = result.isNew ? '¡Mascota nueva para tu álbum!' : result.refunded ? 'Ya está en su nivel máximo, así que te devolvimos las estrellas ⭐' : 'Ya la tenías, así que se hizo más fuerte 💪';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,18,31,0.86)', alignItems: 'center', justifyContent: 'center', paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingHorizontal: 20 }]}>
        <View style={{ width: 320, height: 300, alignItems: 'center', justifyContent: 'center' }}>
          {phase === 'pet' && !reduced && <Rays color={rarity.color} spin={spin} />}
          {phase === 'egg' ? (
            <Pressable onPress={crack} accessibilityRole="button" accessibilityLabel="Toca el huevo para ayudarlo a abrirse">
              <Animated.View style={eggStyle}>
                <Egg id={result.egg} size={170} />
              </Animated.View>
            </Pressable>
          ) : (
            <Animated.View key={key} entering={reduced ? FadeIn : ZoomIn.springify().damping(big ? 7 : 9).stiffness(160)} style={{ alignItems: 'center' }}>
              <View style={{ width: 190, height: 190, borderRadius: 95, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center', boxShadow: `6px 6px 0px ${palette.ink}` }}>
                <PetView species={result.pet.species} size={150} mood={result.isNew ? 'love' : 'wow'} />
              </View>
            </Animated.View>
          )}
          {!reduced && Array.from({ length: SPARKS }, (_, i) => <Spark key={i} i={i} t={burst} color={big ? candy[i % candy.length]! : i % 2 ? rarity.color : palette.sunshine} />)}
        </View>

        {phase === 'egg' ? (
          <Text variant="h3" color={palette.cream} center>
            ¡Algo se mueve adentro! Toca el huevo 👆
          </Text>
        ) : (
          <Animated.View entering={reduced ? FadeIn : FadeInDown.delay(250).springify().damping(14)} style={{ alignItems: 'center', gap: 8, width: '100%', maxWidth: 360 }}>
            <RarityTag rarity={result.pet.rarity} />
            <Text variant="h1" color={palette.cream} center>
              {title}
            </Text>
            <Text color={palette.cream} center>
              {sub}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {onAgain && canAgain ? <Button label="Abrir otro" variant="sunshine" onPress={onAgain} /> : null}
              <Button label="¡Genial!" onPress={onClose} />
            </View>
          </Animated.View>
        )}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: palette.cream, borderRadius: radius.sm }, flashStyle]} />
      </View>
    </Modal>
  );
}
