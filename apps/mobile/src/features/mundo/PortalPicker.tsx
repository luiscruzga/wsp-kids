/**
 * "¿A dónde lleva este portal?": pick one of my other worlds, a brand-new one (made with a portal
 * back), or a friend's shared world. Linking two of my own worlds adds the way back on the other side.
 */
import { Check, Sparkles, Unlink } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { AppModal, Button, Text, useToast } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

import { localTarget, sharedTarget } from './logic';
import { createPortalWorld, linkBack } from './portals';
import { MAX_WORLDS, useMundo, type WorldMeta } from './store';
import { useConquestWorlds } from './walk/api';

function Row({ emoji, title, subtitle, selected, onPress }: { emoji: string; title: string; subtitle?: string; selected: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 10,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: selected ? palette.grape : theme.colors.surface,
        boxShadow: pressed ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
        transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }],
      })}
    >
      <Text style={{ fontSize: 24, lineHeight: 30 }}>{emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="bodyBold" numberOfLines={1} color={selected ? palette.cream : undefined}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="tiny" muted={!selected} color={selected ? palette.cream : undefined} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {selected ? <Check size={20} color={palette.cream} strokeWidth={3} /> : null}
    </Pressable>
  );
}

export function PortalPicker({
  visible,
  meta,
  start,
  current,
  onClose,
  onPick,
}: {
  visible: boolean;
  meta: WorldMeta;
  /** Starting size of this world (a new world behind the portal gets the same). */
  start: number;
  /** Where the portal leads now. */
  current: string | null;
  onClose: () => void;
  /** null = unlink. */
  onPick: (target: string | null) => void;
}) {
  const toast = useToast();
  const store = useMundo();
  const friends = useConquestWorlds(1, 50);
  const mine = store.worlds.filter((w) => w.id !== meta.id);
  const theirs = (friends.data?.items ?? []).filter((c) => !c.mine);

  const pickMine = (w: WorldMeta) => {
    onPick(localTarget(w.id));
    void linkBack(w.id, meta.id);
    fx.play('coin');
    toast.success('¡Portal listo! 🌀', `Lleva a ${w.name}. Allá también hay un portal para volver.`);
  };

  const makeNew = () => {
    const id = createPortalWorld(meta.id, meta.name, start);
    if (!id) return toast.show({ title: 'Ya tienes muchos mundos', message: `Puedes guardar hasta ${MAX_WORLDS}. Elige uno de los tuyos o borra uno que no uses.` });
    onPick(localTarget(id));
    fx.play('levelup');
    toast.success('¡Mundo nuevo creado! ✨', 'Ya tiene un portal para volver aquí.');
  };

  return (
    <AppModal visible={visible} onClose={onClose} title="¿A dónde lleva este portal? 🌀" subtitle="Cuando pasees por tu mundo, entra al portal para viajar." maxWidth={480}>
      <View style={{ gap: 14 }}>
        <Button label="Un mundo nuevo" icon={Sparkles} variant="sunshine" onPress={makeNew} full />

        {mine.length ? (
          <View style={{ gap: 8 }}>
            <Text variant="h3">Mis mundos</Text>
            {mine.map((w) => (
              <Row key={w.id} emoji="🧱" title={w.name} subtitle={`${formatNumber(w.blocks)} ${w.blocks === 1 ? 'bloque' : 'bloques'}`} selected={current === localTarget(w.id)} onPress={() => pickMine(w)} />
            ))}
          </View>
        ) : null}

        {theirs.length ? (
          <View style={{ gap: 8 }}>
            <Text variant="h3">Mundos de mis amigos</Text>
            {theirs.map((c) => (
              <Row
                key={c.id}
                emoji="🌍"
                title={c.title}
                subtitle={`de ${c.owner?.displayName ?? 'un amigo'}`}
                selected={current === sharedTarget(c.id)}
                onPress={() => {
                  onPick(sharedTarget(c.id));
                  fx.play('coin');
                  toast.success('¡Portal listo! 🌀', `Lleva al mundo de ${c.owner?.displayName ?? 'tu amigo'}.`);
                }}
              />
            ))}
          </View>
        ) : null}

        {current ? <Button label="Que no lleve a ningún lado" icon={Unlink} variant="ghost" onPress={() => onPick(null)} full /> : null}
        {!mine.length && !theirs.length ? (
          <Text variant="small" muted>
            Crea un mundo nuevo o pídele a un amigo que comparta el suyo para unirlos con portales.
          </Text>
        ) : null}
      </View>
    </AppModal>
  );
}
