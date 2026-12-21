import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { Lock, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { AppModal, Button, Card, EmptyState, IconButton, Screen, SkeletonCard, Text, TextField, useDialog, useToast } from '@/components/ui';
import { BLOCKS, isUnlocked } from '@/features/mundo/blocks';
import { BLUEPRINTS } from '@/features/mundo/blueprints';
import { cleanName, createWorld, deleteWorld, MAX_NAME, MAX_WORLDS, renameWorld, useMundo, type WorldMeta } from '@/features/mundo/store';
import { HOW_TO_LEVEL_UP, useMundoLevel } from '@/features/mundo/useMundoLevel';
import { formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';

const open = (id: string) => router.push(`/app/mundo/${id}` as Href);
const IDEAS = ['Mi isla', 'Ciudad Pandi', 'El castillo', 'Parque de juegos', 'Mi casa soñada', 'Puerto pirata'];

export default function MundoHub() {
  const { theme } = useTheme();
  const store = useMundo();
  const level = useMundoLevel();
  const dialog = useDialog();
  const toast = useToast();
  const reduced = useReducedMotion();
  const [gridW, setGridW] = useState(0);
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);

  const cols = gridW < 520 ? 2 : gridW < 820 ? 3 : 4;
  const gap = 14;
  const cardW = gridW ? Math.floor((gridW - gap * (cols - 1) - 4) / cols) : 0;
  const full = store.worlds.length >= MAX_WORLDS;

  const locked = [...BLUEPRINTS.filter((p) => !isUnlocked(p.level, level)), ...BLOCKS.filter((b) => !isUnlocked(b.level, level))].sort((a, b) => a.level! - b.level!);
  const next = locked[0];
  const unlockedPlans = BLUEPRINTS.filter((p) => isUnlocked(p.level, level)).length;

  const startNew = () => {
    if (full) return void dialog.alert({ title: 'Ya tienes muchos mundos', message: `Puedes guardar hasta ${MAX_WORLDS}. Borra uno que ya no uses para crear otro.` });
    setNaming({ id: null, name: IDEAS[store.worlds.length % IDEAS.length]! });
  };

  const confirmName = () => {
    if (!naming) return;
    const name = cleanName(naming.name);
    if (!name) return;
    if (naming.id) {
      renameWorld(naming.id, name);
      setNaming(null);
      return;
    }
    const id = createWorld(name);
    setNaming(null);
    if (id) open(id);
  };

  const remove = async (w: WorldMeta) => {
    const ok = await dialog.confirm({ title: `¿Borrar "${w.name}"?`, message: 'Se borran todos sus bloques y no se puede recuperar.', confirmLabel: 'Sí, borrar', cancelLabel: 'No, dejarlo', tone: 'danger' });
    if (!ok) return;
    deleteWorld(w.id);
    toast.show({ title: 'Mundo borrado' });
  };

  return (
    <Screen title="Mundo Pandi" subtitle="Construye lo que imagines 🧱" back maxWidth={1100} actions={<Button label="Nuevo mundo" icon={Plus} size="sm" onPress={startNew} />}>
      <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(16)}>
        <Card tint={palette.sunshine} lift={5}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 64, height: 64, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.mint, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-5deg' }] }}>
              <Text style={{ fontSize: 36, lineHeight: 44 }}>🏰</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="tiny" color={palette.ink}>
                {level ? `NIVEL ${level} · ` : ''}
                {unlockedPlans} DE {BLUEPRINTS.length} PLANOS
              </Text>
              <Text variant="h3" color={palette.ink}>
                {next ? `Próximo premio: ${next.emoji} ${next.name} en el nivel ${next.level}` : '¡Tienes todos los planos y bloques!'}
              </Text>
              {next && (
                <Text variant="small" color={palette.ink}>
                  {HOW_TO_LEVEL_UP}
                </Text>
              )}
            </View>
          </View>
        </Card>
      </Animated.View>

      <View onLayout={(e) => setGridW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {!store.loaded && cardW > 0 && [0, 1].map((i) => <View key={i} style={{ width: cardW }}><SkeletonCard height={cardW * 0.9} /></View>)}
        {store.loaded &&
          cardW > 0 &&
          store.worlds.map((w, i) => (
            <Animated.View key={w.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 10) * 55).springify().damping(16)} style={{ width: cardW }}>
              <Card padded={false}>
                <Pressable onPress={() => open(w.id)} accessibilityRole="button" accessibilityLabel={`Abrir el mundo ${w.name}`} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
                  <View style={{ height: cardW * 0.72, borderTopLeftRadius: radius.lg - 2, borderTopRightRadius: radius.lg - 2, overflow: 'hidden', backgroundColor: candy[i % candy.length], alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderColor: theme.colors.border }}>
                    {store.thumbs[w.id] ? <Image source={{ uri: store.thumbs[w.id] }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ fontSize: 44, lineHeight: 52 }}>🧱</Text>}
                  </View>
                  <View style={{ paddingHorizontal: 10, paddingTop: 10, gap: 2 }}>
                    <Text variant="bodyBold" numberOfLines={1}>
                      {w.name}
                    </Text>
                    <Text variant="tiny" muted numberOfLines={1}>
                      {formatNumber(w.blocks)} {w.blocks === 1 ? 'bloque' : 'bloques'} · {formatDate(w.updatedAt)}
                    </Text>
                  </View>
                </Pressable>
                <View style={{ flexDirection: 'row', gap: 6, padding: 10 }}>
                  <Button label="Abrir" size="sm" onPress={() => open(w.id)} style={{ flex: 1 }} />
                  <IconButton icon={Pencil} label={`Cambiar el nombre de ${w.name}`} size={36} onPress={() => setNaming({ id: w.id, name: w.name })} />
                  <IconButton icon={Trash2} label={`Borrar ${w.name}`} size={36} color={theme.colors.danger} onPress={() => void remove(w)} />
                </View>
              </Card>
            </Animated.View>
          ))}
      </View>
      {store.loaded && !store.worlds.length && <EmptyState emoji="🏝️" title="Tu primer mundo te espera" message="Pon bloques de colores, arma castillos y casas, y guárdalos aquí." action={<Button label="Crear mi primer mundo" icon={Plus} onPress={startNew} />} />}

      <View style={{ gap: 8 }}>
        <Text variant="h3">Planos para construir rápido</Text>
        <Text muted>Un plano arma una construcción completa de una sola vez. Después la cambias como quieras.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {BLUEPRINTS.map((p) => {
            const isLocked = !isUnlocked(p.level, level);
            return (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: isLocked ? theme.colors.surfaceAlt : theme.colors.surface }}>
                <Text style={{ fontSize: 20, lineHeight: 26, opacity: isLocked ? 0.4 : 1 }}>{p.emoji}</Text>
                <Text variant="small" muted={isLocked}>
                  {p.name}
                </Text>
                {isLocked && (
                  <>
                    <Lock size={12} color={theme.colors.textMuted} strokeWidth={2.6} />
                    <Text variant="tiny" muted>
                      Nivel {p.level}
                    </Text>
                  </>
                )}
              </View>
            );
          })}
        </View>
      </View>

      <AppModal
        visible={!!naming}
        onClose={() => setNaming(null)}
        title={naming?.id ? 'Cambiar el nombre' : 'Nuevo mundo'}
        subtitle={naming?.id ? undefined : '¿Cómo se va a llamar?'}
        maxWidth={420}
        footer={<Button label={naming?.id ? 'Guardar' : '¡A construir!'} full disabled={!cleanName(naming?.name ?? '')} onPress={confirmName} />}
      >
        <TextField label="Nombre del mundo" value={naming?.name ?? ''} onChangeText={(name) => setNaming((n) => (n ? { ...n, name } : n))} maxLength={MAX_NAME} autoFocus onSubmitEditing={confirmName} returnKeyType="done" />
      </AppModal>
    </Screen>
  );
}
