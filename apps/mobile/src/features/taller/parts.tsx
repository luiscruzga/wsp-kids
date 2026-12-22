/** Shared UI pieces of the Taller: emoji picker modal, "idea" modal (AI), game preview tile and the 1–N level picker. */
import { Sparkles, Wand2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Button, Chip, Text, TextField, useToast } from '@/components/ui';
import { Critter } from '@/features/arcade/characters';
import { EmojiPicker } from '@/features/emoji/EmojiPicker';
import { useGenerateGame } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { generateFromIdea, LOCAL_REASON_TEXT, type IdeaResult } from './ai';
import { cleanEmoji, colorOf, LIMITS, MECHANIC_INFO, SCENE_INFO, type GameSpec } from './spec';

/* ───────────── emoji picker ───────────── */

const QUICK: { label: string; emojis: string[] }[] = [
  { label: 'Animales', emojis: ['🐼', '🐱', '🐶', '🐰', '🦊', '🐸', '🐵', '🦁', '🐧', '🐥', '🦄', '🐉', '🦖', '🐢', '🐠', '🐙', '🦋', '🐝'] },
  { label: 'Comida', emojis: ['🥟', '🍕', '🍔', '🍟', '🍦', '🍩', '🍪', '🍫', '🍭', '🧁', '🍓', '🍉', '🍌', '🍎', '🥕', '🧀', '🥑', '🌽'] },
  { label: 'Cosas', emojis: ['⭐', '🌟', '💎', '🪙', '🎁', '🎈', '⚽', '🚀', '🪐', '🌙', '💖', '🔑', '👑', '🎵', '🫧', '🌈', '⚡', '🍀'] },
  { label: 'Cuidado', emojis: ['🪨', '🌵', '🧅', '🥦', '🌶️', '☄️', '👾', '👻', '🦇', '🕷️', '🦈', '🦂', '🔥', '🧊', '💧', '🌪️', '🍄', '🦔'] },
  { label: 'Poderes', emojis: ['🛡️', '💖', '🐢', '💎', '🧲', '⏰', '🍀', '🌟', '🧪', '🎩', '🪄', '🔮'] },
];

export function EmojiPickModal({ visible, onClose, onPick, title = 'Elige un emoji' }: { visible: boolean; onClose: () => void; onPick: (emoji: string) => void; title?: string }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!visible) setAll(false);
  }, [visible]);
  const pick = (e: string) => {
    const clean = cleanEmoji(e, '');
    if (!clean) {
      toast.show({ title: 'Ese emoji no se puede usar aquí', message: 'Elige otro para tu juego 🙂' });
      return;
    }
    onPick(clean);
    onClose();
  };
  return (
    <AppModal visible={visible} onClose={onClose} title={title} maxWidth={480}>
      {all ? (
        <EmojiPicker onInsert={pick} onSendAnimated={pick} height={340} />
      ) : (
        QUICK.map((g) => (
          <View key={g.label} style={{ gap: 6 }}>
            <Text variant="tiny" muted>
              {g.label.toUpperCase()}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {g.emojis.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => pick(e)}
                  accessibilityRole="button"
                  accessibilityLabel={`Emoji ${e}`}
                  style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: pressed ? palette.sunshine : theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' })}
                >
                  <Text style={{ fontSize: 24, lineHeight: 30 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))
      )}
      <Button label={all ? 'Ver los favoritos' : 'Ver todos los emojis'} variant="secondary" onPress={() => setAll((a) => !a)} />
    </AppModal>
  );
}

/* ───────────── idea → game (AI) ───────────── */

const NEW_IDEAS = ['Un panda que atrapa empanadas y esquiva cebollas', 'Un cohete que esquiva meteoritos en el espacio', 'Un conejo que salta piedras y junta zanahorias', 'Revienta globos rápido sin tocar los cactus'];
const CHANGE_IDEAS = ['Hazlo más rápido', 'Agrega un escudo', 'Más vidas, porfa', 'Ponlo en el espacio', 'Agrega estrellas que den más puntos'];

/** Text field + suggestions. With `base` it asks for a change to that game. */
export function IdeaModal({ visible, onClose, base, onResult }: { visible: boolean; onClose: () => void; base?: GameSpec; onResult: (r: IdeaResult) => void }) {
  const toast = useToast();
  const gen = useGenerateGame();
  const [idea, setIdea] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setIdea('');
      setError(null);
    }
  }, [visible]);

  const go = async () => {
    const text = idea.trim();
    if (text.length < 3) {
      setError(base ? 'Cuéntame qué quieres cambiar.' : 'Cuéntame tu idea con un par de palabras.');
      return;
    }
    setBusy(true);
    setError(null);
    const r = await generateFromIdea(gen.mutateAsync, text, base).catch((e: unknown) => {
      setError(errorMessage(e));
      return null;
    });
    if (r) {
      if (r.source === 'local' && r.reason) toast.show({ title: base ? '¡Listo, lo cambié!' : '¡Listo, tu juego!', message: LOCAL_REASON_TEXT[r.reason] });
      else toast.success(base ? '¡Listo, lo cambié! ✨' : '¡Tu juego está listo! ✨');
      onResult(r);
      onClose();
    }
    setBusy(false);
  };

  return (
    <AppModal visible={visible} onClose={busy ? () => {} : onClose} title={base ? 'Cambiar con IA 🪄' : 'Crear con IA 🤖'} subtitle={base ? `¿Qué le cambiamos a "${base.title}"?` : 'Cuéntame tu idea y armo el juego. Después lo puedes editar.'} maxWidth={480}>
      <TextField
        label={base ? 'Tu cambio' : 'Tu idea'}
        value={idea}
        onChangeText={(t) => setIdea(t.slice(0, LIMITS.idea))}
        placeholder={base ? 'Hazlo más rápido…' : 'Un panda que atrapa empanadas…'}
        multiline
        maxLength={LIMITS.idea}
        error={error}
        hint={`${idea.length}/${LIMITS.idea} · No escribas nombres ni datos tuyos.`}
        editable={!busy}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(base ? CHANGE_IDEAS : NEW_IDEAS).map((s) => (
          <Chip key={s} label={s} small onPress={busy ? undefined : () => setIdea(s)} />
        ))}
      </View>
      <Button label={busy ? 'Armando tu juego…' : base ? 'Cambiar mi juego' : 'Crear mi juego'} icon={base ? Wand2 : Sparkles} size="lg" loading={busy} disabled={busy} onPress={go} />
    </AppModal>
  );
}

/* ───────────── preview tile ───────────── */

/** Little "screenshot" of a game: scene color, hero and its things. */
export function GamePreview({ spec, size = 96 }: { spec: GameSpec; size?: number }) {
  const scene = SCENE_INFO[spec.scene];
  const things = [...spec.good.map((g) => g.emoji), ...spec.bad.map((b) => b.emoji)].slice(0, 3);
  const spots = [
    { left: '8%', top: '10%' },
    { left: '58%', top: '6%' },
    { left: '64%', top: '44%' },
  ] as const;
  return (
    <View style={{ width: size, height: size, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: scene.bg, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: size * 0.2, backgroundColor: scene.ground, borderTopWidth: 2, borderColor: palette.ink }} />
      {things.map((e, i) => (
        <Text key={i} style={{ position: 'absolute', ...spots[i]!, fontSize: size * 0.2, lineHeight: size * 0.26 }}>
          {e}
        </Text>
      ))}
      <View style={{ position: 'absolute', left: size * 0.14, bottom: size * 0.1 }}>
        {spec.hero.kind === 'bicho' ? (
          <Critter size={size * 0.42} look={{ body: 'round', color: colorOf(spec.hero.color), ears: 'cat', pattern: 'belly', accent: palette.cream }} shadow={false} blink={false} />
        ) : (
          <Text style={{ fontSize: size * 0.32, lineHeight: size * 0.42 }}>{spec.hero.emoji}</Text>
        )}
      </View>
      <View style={{ position: 'absolute', right: 4, bottom: 4, paddingHorizontal: 4, borderRadius: 6, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: palette.cream }}>
        <Text style={{ fontSize: 11, lineHeight: 16 }}>{MECHANIC_INFO[spec.mechanic].emoji}</Text>
      </View>
    </View>
  );
}

/* ───────────── level picker ───────────── */

/** Row of big numbered steps (1..max) with emoji ends: easier for small fingers than a slider. */
export function LevelPicker({ label, value, max, onChange, low, high }: { label: string; value: number; max: number; onChange: (v: number) => void; low: string; high: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodyBold">{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 1, max, now: value }}>
        <Text style={{ fontSize: 20, lineHeight: 26 }}>{low}</Text>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
          const on = n <= value;
          return (
            <Pressable
              key={n}
              onPress={() => onChange(n)}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${n} de ${max}`}
              accessibilityState={{ selected: n === value }}
              style={{ flex: 1, maxWidth: 64, height: 40, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, backgroundColor: on ? palette.tangerine : c.surfaceAlt, alignItems: 'center', justifyContent: 'center', boxShadow: n === value ? `2px 2px 0px ${c.shadow}` : undefined }}
            >
              <Text variant="bodyBold" color={on ? palette.ink : c.textMuted}>
                {n}
              </Text>
            </Pressable>
          );
        })}
        <Text style={{ fontSize: 20, lineHeight: 26 }}>{high}</Text>
      </View>
    </View>
  );
}
