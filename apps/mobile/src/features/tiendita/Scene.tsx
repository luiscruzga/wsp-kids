/**
 * The illustrated shop ("sticker pop"): a little street where the kid's business grows with every
 * upgrade. Pure Views + the Arcade critters; customers walk by with Reanimated.
 * More popularity = more happy customers. Nothing here earns coins: it only shows what was bought.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { Critter, type CritterLook } from '@/features/arcade/characters';
import type { TycoonCatalog, TycoonState } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';
import { hash01, tokenColor } from './logic';

const BW = [0.34, 0.46, 0.6, 0.74, 0.88];
const BH = [0.36, 0.5, 0.62, 0.74, 0.86];

const HELPERS: Record<string, CritterLook> = {
  'ay-panda': { body: 'round', color: palette.paper, ears: 'round', pattern: 'spots', accent: palette.ink, accessory: 'cap' },
  'ay-zorro': { body: 'bean', color: palette.tangerine, ears: 'cat', pattern: 'belly', accent: palette.cream, accessory: 'cap' },
  'ay-gata': { body: 'round', color: palette.bubblegum, ears: 'cat', pattern: 'belly', accent: palette.cream, accessory: 'chef' },
  'ay-rana': { body: 'round', color: palette.lime, ears: 'none', pattern: 'belly', accent: palette.cream, accessory: 'bow' },
  'ay-conejo': { body: 'bean', color: palette.cream, ears: 'bunny', pattern: 'belly', accent: palette.bubblegum, accessory: 'flower' },
  'ay-buho': { body: 'drop', color: palette.grape, ears: 'horns', pattern: 'belly', accent: palette.cream, accessory: 'glasses' },
  'ay-pinguino': { body: 'mole', color: palette.ink2, ears: 'none', pattern: 'belly', accent: palette.paper, accessory: 'hat' },
  'ay-dragon': { body: 'round', color: palette.mint, ears: 'horns', pattern: 'spots', accent: palette.sunshine, accessory: 'chef' },
};

const CUSTOMER_COLORS = [palette.sunshine, palette.mint, palette.bubblegum, palette.grape, palette.tangerine, palette.lime, palette.sky];
const CUSTOMER_BODIES: CritterLook['body'][] = ['round', 'bean', 'drop', 'square'];
const CUSTOMER_EARS: NonNullable<CritterLook['ears']>[] = ['round', 'cat', 'bunny', 'antenna', 'leaf'];

/** Things drawn in a special way (not as a sticker on the street). */
const SPECIAL = new Set(['toldo', 'letrero', 'arcoiris', 'fuegos', 'banderines', 'luces', 'globos', 'alfombra']);

function Pop({ children, on, id }: { children: React.ReactNode; on: boolean; id: string }) {
  return (
    <Animated.View key={id} entering={on ? ZoomIn.springify().damping(8).mass(1).stiffness(220) : undefined}>
      {children}
    </Animated.View>
  );
}

function Customer({ i, n, width, size, product, reduced }: { i: number; n: number; width: number; size: number; product: string; reduced: boolean }) {
  const t = useSharedValue(0);
  const dir = i % 2 ? -1 : 1;
  const duration = 9000 + hash01('c', i) * 6000;
  useEffect(() => {
    if (reduced) return;
    t.value = 0;
    t.value = withDelay(i * 1100, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(t);
  }, [reduced, t, i, duration]);
  const style = useAnimatedStyle(() => {
    const p = reduced ? (i + 1) / (n + 1) : t.value;
    const span = width + size * 2;
    const x = dir > 0 ? -size + p * span : width + size - p * span;
    return { transform: [{ translateX: x }, { translateY: reduced ? 0 : -Math.abs(Math.sin(p * 46)) * size * 0.1 }, { scaleX: dir }] };
  });
  const look: CritterLook = {
    body: CUSTOMER_BODIES[i % CUSTOMER_BODIES.length]!,
    color: CUSTOMER_COLORS[(i * 3 + 1) % CUSTOMER_COLORS.length]!,
    ears: CUSTOMER_EARS[i % CUSTOMER_EARS.length]!,
    pattern: 'belly',
    accent: palette.cream,
  };
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: 2 + (i % 3) * size * 0.16, width: size, alignItems: 'center' }, style]}>
      <Text style={{ fontSize: size * 0.42, lineHeight: size * 0.5, marginBottom: -size * 0.12 }}>{product}</Text>
      <Critter size={size} look={look} mood={i % 4 === 0 ? 'love' : 'happy'} shadow={false} />
    </Animated.View>
  );
}

function Bobbing({ children, reduced, amp = 4, ms = 1400 }: { children: React.ReactNode; reduced: boolean; amp?: number; ms?: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    t.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [reduced, t, ms]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -t.value * amp }, { rotate: `${(t.value - 0.5) * 6}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function ShopScene({ catalog, state, reducedMotion, maxHeight = 380 }: { catalog: TycoonCatalog; state: TycoonState; reducedMotion: boolean; maxHeight?: number }) {
  const [W, setW] = useState(0);
  const H = Math.max(210, Math.min(maxHeight, W * 0.62));
  const shop = catalog.shops.find((s) => s.id === state.shop) ?? catalog.shops[0]!;
  const color = tokenColor(shop.color);
  const stage = Math.max(0, Math.min(4, state.stage));
  const has = (id: string) => state.owned.includes(id) && !state.hidden.includes(id);
  const visible = catalog.items.filter((i) => has(i.id));
  const pop = !reducedMotion;

  // the building bounces when it grows a stage
  const grow = useSharedValue(1);
  useEffect(() => {
    if (reducedMotion) return;
    grow.value = withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, { damping: 6, stiffness: 180, mass: 1 }));
  }, [stage, grow, reducedMotion]);
  const growStyle = useAnimatedStyle(() => ({ transform: [{ scale: grow.value }] }));

  const groundH = H * 0.26;
  const bw = W * BW[stage]!;
  const bh = (H - groundH) * BH[stage]!;
  const inside = visible.filter((i) => i.category === 'puesto' || i.category === 'maquina');
  const street = visible.filter((i) => i.category === 'deco' && !SPECIAL.has(i.id));
  const helpers = visible.filter((i) => i.category === 'ayudante');
  const windows = Math.min(6, 1 + stage + (has('vitrina') ? 1 : 0) + (has('vitrina2') ? 1 : 0));
  const customers = Math.max(1, Math.min(7, 1 + Math.floor(state.popularity / 7)));
  const tile = Math.max(18, Math.min(44, bw / 7));
  const sticker = Math.max(22, H * 0.12);
  const critter = Math.max(30, H * 0.17);

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`${state.name ?? shop.name}: ${state.stageName}, ${state.owned.length} de ${state.total} mejoras`}
      style={{ height: H, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sky, overflow: 'hidden' }}
    >
      {W > 0 && (
        <>
          {/* sky */}
          <View style={{ position: 'absolute', right: W * 0.08, top: H * 0.07, width: H * 0.15, height: H * 0.15, borderRadius: H * 0.1, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink }} />
          {[0.08, 0.42, 0.7].map((x, k) => (
            <View key={k} style={{ position: 'absolute', left: W * x, top: H * (0.1 + (k % 2) * 0.1), width: H * 0.2, height: H * 0.07, borderRadius: H * 0.04, backgroundColor: palette.cream, borderWidth: 2, borderColor: palette.ink }} />
          ))}
          {has('arcoiris') && (
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: H * 0.02, alignItems: 'center' }}>
              <Pop on={pop} id="arcoiris">
                <Text style={{ fontSize: H * 0.5, lineHeight: H * 0.58 }}>🌈</Text>
              </Pop>
            </View>
          )}
          {has('fuegos') &&
            [0.14, 0.8].map((x, k) => (
              <View key={k} pointerEvents="none" style={{ position: 'absolute', left: W * x, top: H * (0.03 + k * 0.05) }}>
                <Bobbing reduced={reducedMotion} amp={6} ms={900 + k * 300}>
                  <Text style={{ fontSize: H * 0.13, lineHeight: H * 0.16 }}>🎆</Text>
                </Bobbing>
              </View>
            ))}

          {/* sidewalk */}
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: groundH, backgroundColor: palette.sand, borderTopWidth: 2, borderColor: palette.ink }}>
            {Array.from({ length: Math.ceil(W / 64) }, (_, k) => (
              <View key={k} style={{ position: 'absolute', left: k * 64 + 20, top: 0, bottom: 0, width: 2, backgroundColor: palette.ink, opacity: 0.08 }} />
            ))}
          </View>

          {/* the shop */}
          <Animated.View style={[{ position: 'absolute', left: (W - bw) / 2, bottom: groundH - 10, width: bw, height: bh + 30, justifyContent: 'flex-end', transformOrigin: 'bottom' }, growStyle]}>
            {(has('banderines') || has('luces')) && (
              <View pointerEvents="none" style={{ flexDirection: 'row', justifyContent: 'space-evenly', marginBottom: -2 }}>
                {Array.from({ length: Math.max(3, Math.floor(bw / 44)) }, (_, k) => (
                  <Text key={k} style={{ fontSize: 14, lineHeight: 18 }}>
                    {has('banderines') && (k % 2 === 0 || !has('luces')) ? '🎏' : '✨'}
                  </Text>
                ))}
              </View>
            )}
            {/* sign */}
            <View style={{ alignSelf: 'center', maxWidth: '96%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: has('letrero') ? palette.sunshine : palette.paper, boxShadow: `2px 2px 0px ${palette.ink}`, marginBottom: 3, transform: [{ rotate: '-1.5deg' }] }}>
              <Text style={{ fontSize: 15, lineHeight: 20 }}>{has('letrero') ? '💡' : shop.emoji}</Text>
              <Text variant="bodyBold" color={palette.ink} numberOfLines={1} style={{ flexShrink: 1 }}>
                {state.name ?? shop.name}
              </Text>
              {has('letrero') && <Text style={{ fontSize: 15, lineHeight: 20 }}>{shop.emoji}</Text>}
            </View>
            {/* awning */}
            <View style={{ height: Math.max(12, bh * 0.14), flexDirection: 'row', borderWidth: 2, borderColor: palette.ink, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, overflow: 'hidden', marginHorizontal: -6, backgroundColor: color }}>
              {has('toldo') && Array.from({ length: 10 }, (_, k) => <View key={k} style={{ flex: 1, backgroundColor: k % 2 ? palette.paper : color }} />)}
            </View>
            {/* wall */}
            <View style={{ flex: 1, maxHeight: bh * 0.78, backgroundColor: palette.cream, borderWidth: 2, borderTopWidth: 0, borderColor: palette.ink, boxShadow: `4px 4px 0px ${palette.ink}`, padding: 4, gap: 3, justifyContent: 'space-between', overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
                {Array.from({ length: windows }, (_, k) => (
                  <View key={k} style={{ width: tile, height: tile, borderRadius: radius.sm * 0.6, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: tile * 0.56, lineHeight: tile * 0.7 }}>{shop.products[k % shop.products.length]}</Text>
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, flexWrap: 'wrap' }}>
                {inside.slice(0, Math.max(3, Math.floor(bw / (tile * 0.8)) - 1)).map((i) => (
                  <Pop key={i.id} on={pop} id={i.id}>
                    <Text style={{ fontSize: tile * 0.6, lineHeight: tile * 0.74 }}>{i.emoji}</Text>
                  </Pop>
                ))}
                {stage >= 1 && <View style={{ width: tile * 0.8, height: tile * 1.15, borderTopLeftRadius: tile * 0.4, borderTopRightRadius: tile * 0.4, borderWidth: 2, borderBottomWidth: 0, borderColor: palette.ink, backgroundColor: color, marginBottom: -4, marginLeft: 4 }} />}
              </View>
            </View>
            {/* a cart has wheels */}
            {stage === 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: -4, marginBottom: -8 }}>
                {[0, 1].map((k) => (
                  <View key={k} style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.ink2 }} />
                ))}
              </View>
            )}
            {has('globos') && (
              <View pointerEvents="none" style={{ position: 'absolute', right: -10, top: 0 }}>
                <Bobbing reduced={reducedMotion}>
                  <Text style={{ fontSize: 26, lineHeight: 32 }}>🎈</Text>
                </Bobbing>
              </View>
            )}
          </Animated.View>

          {has('alfombra') && <View pointerEvents="none" style={{ position: 'absolute', left: W / 2 - bw * 0.14, bottom: groundH - 22, width: bw * 0.28, height: 10, borderRadius: 5, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.bubblegum }} />}

          {/* street stickers (decorations) */}
          {street.map((i, k) => {
            const side = k % 2 ? 1 : -1;
            const step = Math.floor(k / 2);
            const edge = W / 2 + side * (bw / 2 + sticker * 0.2);
            const x = Math.max(2, Math.min(W - sticker - 2, edge + side * step * sticker * 0.9 - (side < 0 ? sticker : 0)));
            return (
              <View key={i.id} pointerEvents="none" style={{ position: 'absolute', left: x, bottom: groundH - 14 - (step % 2) * 8 }}>
                <Pop on={pop} id={i.id}>
                  <Text style={{ fontSize: sticker * 0.82, lineHeight: sticker }}>{i.emoji}</Text>
                </Pop>
              </View>
            );
          })}

          {/* helpers */}
          {helpers.map((i, k) => {
            const side = k % 2 ? 1 : -1;
            const x = W / 2 + side * (critter * 0.7 + Math.floor(k / 2) * critter * 0.95) - critter / 2;
            return (
              <View key={i.id} pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, Math.min(W - critter, x)), bottom: groundH * 0.42 }}>
                <Pop on={pop} id={i.id}>
                  <Bobbing reduced={reducedMotion} amp={2} ms={1100 + k * 170}>
                    <Critter size={critter} look={HELPERS[i.id] ?? HELPERS['ay-panda']!} mood={k % 3 === 0 ? 'love' : 'happy'} shadow={false} />
                  </Bobbing>
                </Pop>
              </View>
            );
          })}

          {/* customers */}
          {Array.from({ length: customers }, (_, k) => (
            <Customer key={`${customers}-${k}`} i={k} n={customers} width={W} size={critter * 0.86} product={shop.products[k % shop.products.length]!} reduced={reducedMotion} />
          ))}
        </>
      )}
    </View>
  );
}
