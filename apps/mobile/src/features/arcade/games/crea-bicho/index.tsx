import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, Text, TextField } from '@/components/ui';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Critter, type CritterLook, type Mood } from '../../characters';
import { JuicyPressable, useAnchor, useJuicy } from '../../fx/anim';
import { noteName } from '../../fx/recipes';
import type { GameDef, GameProps } from '../../types';
import { useStage } from '../../ui/kit';
import { ACCENT_COLORS, ACCESSORIES, addToGallery, BODIES, BODY_COLORS, EARS, EYES, parseGallery, PATTERNS, randomLook, randomName, type Bicho } from './logic';

const KEY = 'arcade/bichos';

type Tab = 'cuerpo' | 'color' | 'orejas' | 'ojos' | 'accesorio' | 'diseno';
const TABS: { value: Tab; label: string }[] = [
  { value: 'cuerpo', label: '🫧 Cuerpo' },
  { value: 'color', label: '🎨 Color' },
  { value: 'orejas', label: '👂 Orejas' },
  { value: 'ojos', label: '👀 Ojos' },
  { value: 'accesorio', label: '🎩 Accesorio' },
  { value: 'diseno', label: '✨ Diseño' },
];
const MOODS: { value: Mood; emoji: string; label: string }[] = [
  { value: 'happy', emoji: '😊', label: 'Feliz' },
  { value: 'wow', emoji: '😮', label: 'Sorpresa' },
  { value: 'silly', emoji: '😜', label: 'Chistoso' },
  { value: 'love', emoji: '😍', label: 'Enamorado' },
  { value: 'sleepy', emoji: '😴', label: 'Con sueño' },
  { value: 'brave', emoji: '😤', label: 'Valiente' },
  { value: 'sad', emoji: '😢', label: 'Triste' },
];

function GalleryItem({ b, size, onPlay, reducedMotion }: { b: Bicho; size: number; onPlay: () => void; reducedMotion: boolean }) {
  const j = useJuicy({ reducedMotion });
  const [mood, setMood] = useState<Mood>('happy');
  return (
    <JuicyPressable
      label={`Bicho ${b.name}: toca para que baile`}
      sound={false}
      onPress={() => {
        j.jump(22);
        setTimeout(() => j.wobble(), 380);
        setMood('silly');
        setTimeout(() => setMood('happy'), 1200);
        onPlay();
      }}
      style={{ width: size, paddingVertical: 6, gap: 2 }}
    >
      <Animated.View style={j.style}>
        <Critter look={b.look} size={size * 0.78} mood={mood} />
      </Animated.View>
      <Text variant="tiny" numberOfLines={1} style={{ maxWidth: size - 8 }}>
        {b.name}
      </Text>
    </JuicyPressable>
  );
}

function CreaBichoGame({ setup, fx, onFinish, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const stage = useStage();
  const seedRef = useRef(setup.seed);
  const nextSeed = () => (seedRef.current = (Math.imul(seedRef.current, 1103515245) + 12345) | 0);
  const [look, setLook] = useState<CritterLook>(() => randomLook(setup.seed));
  const [name, setName] = useState(() => randomName(setup.seed + 1));
  const [mood, setMood] = useState<Mood>('happy');
  const [tab, setTab] = useState<Tab>('cuerpo');
  const [gallery, setGallery] = useState<Bicho[]>([]);
  const [saved, setSaved] = useState(0);
  const j = useJuicy({ idle: 'breathe', reducedMotion });
  const { ref: anchorRef, ...anchor } = useAnchor();
  const note = useRef(0);

  useEffect(() => {
    prefs
      .get(KEY)
      .then((raw) => setGallery(parseGallery(raw)))
      .catch(() => {});
  }, []);

  const change = (patch: Partial<CritterLook>, big = false) => {
    setLook((l) => ({ ...l, ...patch }));
    fx.play('pop', { pitch: 0.9 + Math.random() * 0.4 });
    fx.haptic('light');
    if (big) j.jump(24);
    else j.pop(0.22);
    anchor.sparkle([patch.color ?? look.color, palette.sunshine]);
  };

  const randomize = () => {
    const s = nextSeed();
    setLook(randomLook(s));
    setName(randomName(s + 7));
    fx.play('power');
    j.jump(34);
    setTimeout(() => j.wobble(), 420);
    anchor.burst({ kind: 'star', count: 10, speed: 320 });
  };

  const save = () => {
    const next = addToGallery(gallery, name, look, Date.now());
    setGallery(next);
    setSaved((n) => n + 1);
    prefs.set(KEY, JSON.stringify(next)).catch(() => {});
    fx.play('levelup');
    fx.haptic('success');
    j.jump(30);
    anchor.burst({ kind: 'confetti', count: 20, speed: 360 });
    anchor.popup('¡Guardado! 💾', palette.mint);
  };

  const wide = stage.width >= 720;
  const preview = Math.max(150, Math.min(wide ? 300 : stage.width * 0.6, 280));
  const optW = wide ? 96 : Math.max(76, Math.min(96, (stage.width - 40) / 4));
  const thumb = optW * 0.72;

  const option = (key: string, selected: boolean, label: string, onPress: () => void, content: ReactNode) => (
    <JuicyPressable key={key} label={label} sound={false} bg={selected ? palette.sunshine : undefined} onPress={onPress} style={{ width: optW, paddingVertical: 6, gap: 2, borderWidth: selected ? 3 : 2 }}>
      {content}
      <Text variant="tiny" numberOfLines={1} color={selected ? palette.ink : undefined}>
        {label}
      </Text>
    </JuicyPressable>
  );

  const options = () => {
    switch (tab) {
      case 'cuerpo':
        return BODIES.map((o) => option(o.value, look.body === o.value, o.label, () => change({ body: o.value }, true), <Critter look={{ ...look, body: o.value, accessory: 'none' }} size={thumb} shadow={false} blink={false} />));
      case 'orejas':
        return EARS.map((o) => option(o.value, (look.ears ?? 'none') === o.value, o.label, () => change({ ears: o.value }), <Critter look={{ ...look, ears: o.value, accessory: 'none' }} size={thumb} shadow={false} blink={false} />));
      case 'ojos':
        return EYES.map((n) => option(String(n), (look.eyes ?? 2) === n, n === 1 ? 'Un ojo' : `${n} ojos`, () => change({ eyes: n }), <Critter look={{ ...look, eyes: n }} size={thumb} shadow={false} blink={false} />));
      case 'accesorio':
        return ACCESSORIES.map((o) => option(o.value, (look.accessory ?? 'none') === o.value, o.label, () => change({ accessory: o.value }, true), <Critter look={{ ...look, accessory: o.value }} size={thumb} shadow={false} blink={false} />));
      case 'diseno':
        return [
          ...PATTERNS.map((o) => option(o.value, (look.pattern ?? 'none') === o.value, o.label, () => change({ pattern: o.value }), <Critter look={{ ...look, pattern: o.value }} size={thumb} shadow={false} blink={false} />)),
          ...ACCENT_COLORS.map((c, i) =>
            option(`a${c}`, look.accent === c, `Detalle ${i + 1}`, () => change({ accent: c }), <View style={{ width: thumb * 0.6, height: thumb * 0.6, borderRadius: thumb * 0.3, borderWidth: 2, borderColor: palette.ink, backgroundColor: c }} />),
          ),
        ];
      default:
        return BODY_COLORS.map((c, i) => option(c, look.color === c, `Color ${i + 1}`, () => change({ color: c }), <View style={{ width: thumb * 0.7, height: thumb * 0.7, borderRadius: thumb * 0.35, borderWidth: 2, borderColor: palette.ink, backgroundColor: c }} />));
    }
  };

  const previewBlock = (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View style={{ width: preview + 24, height: preview + 24, borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center', boxShadow: `5px 5px 0px ${theme.colors.shadow}` }}>
        <Animated.View ref={anchorRef} collapsable={false} style={j.style}>
          <Critter look={look} size={preview} mood={mood} />
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', maxWidth: preview + 60 }}>
        {MOODS.map((m) => (
          <JuicyPressable
            key={m.value}
            label={m.label}
            sound={false}
            bg={mood === m.value ? palette.sunshine : undefined}
            onPress={() => {
              setMood(m.value);
              note.current = (note.current + 2) % 12;
              fx.play(noteName(note.current));
              j.squash(0.18);
            }}
            style={{ width: 40, height: 40 }}
          >
            <Text style={{ fontSize: 22, lineHeight: 28 }}>{m.emoji}</Text>
          </JuicyPressable>
        ))}
      </View>
    </View>
  );

  const controls = (
    <View style={{ flex: wide ? 1 : undefined, gap: 10 }}>
      <TextField label="Nombre de tu bicho" type="name" value={name} maxLength={16} onChangeText={setName} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 4, paddingRight: 4 }}>
        {TABS.map((t) => (
          <JuicyPressable key={t.value} label={t.label} bg={tab === t.value ? palette.tangerine : undefined} onPress={() => setTab(t.value)} style={{ paddingHorizontal: 12, height: 40 }}>
            <Text variant="small" color={tab === t.value ? '#fff' : undefined}>
              {t.label}
            </Text>
          </JuicyPressable>
        ))}
      </ScrollView>
      <Animated.View key={tab} entering={reducedMotion ? undefined : FadeInDown.duration(220)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {options()}
      </Animated.View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button label="🎲 ¡Al azar!" variant="sunshine" onPress={randomize} />
        <Button label="💾 Guardar" variant="mint" onPress={save} />
        <Button label="✅ ¡Listo!" onPress={() => onFinish({ won: true, stars: 3, summary: saved ? `¡Creaste ${saved === 1 ? 'a ' + name : `${saved} bichos`}! Tienes ${gallery.length} en tu colección.` : `¡${name.trim() || 'Tu bicho'} quedó genial!` })} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1 }} onLayout={stage.onLayout}>
      {stage.ready && (
        <ScrollView contentContainerStyle={{ padding: 12, gap: 16, maxWidth: 1000, width: '100%', alignSelf: 'center' }}>
          {wide ? (
            <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
              {previewBlock}
              {controls}
            </View>
          ) : (
            <>
              {previewBlock}
              {controls}
            </>
          )}
          {gallery.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text variant="h3">Mi colección ({gallery.length})</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {gallery.map((b, i) => (
                  <GalleryItem key={b.id} b={b} size={optW} reducedMotion={reducedMotion} onPlay={() => fx.play(noteName((i * 3) % 12))} />
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function CreaBichoThumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <Animated.View style={j.style}>
      <Critter look={{ body: 'drop', color: palette.mint, ears: 'antenna', eyes: 3, accessory: 'crown', pattern: 'spots', accent: palette.bubblegum }} size={size} mood="silly" />
    </Animated.View>
  );
}

export const def: GameDef = {
  id: 'crea-bicho',
  title: 'Crea tu Bicho',
  tagline: 'Inventa criaturas y arma tu colección',
  emoji: '👾',
  color: palette.mint,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: false,
  scoring: 'wins',
  isNew: true,
  juice: 'manual',
  thumb: CreaBichoThumb,
  rules: [
    'Elige el cuerpo, el color, las orejas, los ojos, un accesorio y el diseño.',
    'Prueba sus caritas con los botones de emojis.',
    '¿Sin ideas? Toca ¡Al azar! y aparece un bicho sorpresa.',
    'Ponle nombre y tócalo en Guardar para sumarlo a tu colección.',
    'En tu colección, toca un bicho para que baile.',
  ],
  component: CreaBichoGame,
};
