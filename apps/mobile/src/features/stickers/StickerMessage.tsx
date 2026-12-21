import { Check, Download, Plus, Volume2 } from 'lucide-react-native';
import { memo, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';

import { AppModal, Button, Skeleton, Text, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { Message } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useSavePack, useSaveStickerFromMessage, useStickerPack } from './api';
import { getSticker } from './catalog';
import { playStickerSound } from './sounds';
import { StickerArt } from './StickerArt';
import { CustomStickerImage } from './StickerPicker';

const SIZE = 132;
/** Messages whose sound already auto-played (per app session). */
const autoPlayed = new Set<string>();
const openedAt = Date.now();

function PackCard({ packId, mine, parentView }: { packId: string; mine: boolean; parentView?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const pack = useStickerPack(packId);
  const save = useSavePack();
  const p = pack.data;
  return (
    <View style={{ width: 240, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: palette.sunshine, overflow: 'hidden', boxShadow: `3px 3px 0px ${c.shadow}` }}>
      <View style={{ padding: 10, gap: 2, borderBottomWidth: 2, borderColor: c.border }}>
        <Text variant="tiny" color={palette.ink}>
          PACK DE STICKERS
        </Text>
        {pack.isLoading ? (
          <Skeleton width={140} height={18} />
        ) : (
          <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
            {p ? `${p.emoji} ${p.name}` : 'Pack no disponible'}
          </Text>
        )}
        {!!p?.owner && (
          <Text variant="small" color={palette.ink2}>
            de {p.owner.displayName} · {p.stickerCount} stickers
          </Text>
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 8, backgroundColor: palette.paper, minHeight: 64 }}>
        {(p?.stickers ?? []).slice(0, 6).map((s) => (
          <CustomStickerImage key={s.id} uri={s.imageUrl} size={52} />
        ))}
      </View>
      {p && !mine && !p.mine && !parentView && (
        <View style={{ padding: 8, backgroundColor: palette.paper }}>
          {p.saved ? (
            <Button label="Ya lo tienes" icon={Check} size="sm" variant="secondary" disabled full />
          ) : (
            <Button
              label="Agregar a mis stickers"
              icon={Plus}
              size="sm"
              loading={save.isPending}
              full
              onPress={() => save.mutate(p.id, { onSuccess: () => toast.success('¡Pack agregado! 🎉', 'Lo encuentras en "Mis stickers".'), onError: (e) => toast.error('No se pudo', errorMessage(e)) })}
            />
          )}
        </View>
      )}
    </View>
  );
}

/** Body of a `kind: 'sticker'` message: built-in art, custom image, shared pack card, optional sound. */
export const StickerMessage = memo(function StickerMessage({ message: m, mine, parentView }: { message: Message; mine: boolean; parentView?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const saveSticker = useSaveStickerFromMessage();
  const [open, setOpen] = useState(false);
  const meta = m.meta ?? {};
  const hasSound = !!(meta.soundId || meta.audioUrl);
  const bump = useSharedValue(1);
  const bumpStyle = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));

  const play = (force: boolean) => {
    if (!hasSound) return;
    bump.value = withSequence(withSpring(1.15, { damping: 5, stiffness: 300 }), withSpring(1));
    playStickerSound({ soundId: meta.soundId, url: meta.audioUrl, effect: meta.voiceEffect }, { force });
  };

  // auto-play once when it arrives while the chat is open (never for my own, old or parent-view messages)
  useEffect(() => {
    if (!hasSound || mine || parentView || m.pending || autoPlayed.has(m.id)) return;
    autoPlayed.add(m.id);
    if (Date.parse(m.createdAt) < openedAt || Date.now() - Date.parse(m.createdAt) > 15_000) return;
    play(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id]);

  if (meta.stickerPackId) return <PackCard packId={meta.stickerPackId} mine={mine} parentView={parentView} />;

  const isCustom = !!meta.stickerId;
  const def = isCustom ? null : getSticker(meta.sticker ?? m.body);
  const canSave = isCustom && !mine && !parentView && !m.pending;

  return (
    <View>
      <Pressable
        onPress={() => (hasSound ? play(true) : canSave ? setOpen(true) : undefined)}
        onLongPress={canSave ? () => setOpen(true) : undefined}
        delayLongPress={350}
        accessibilityRole={hasSound || canSave ? 'button' : undefined}
        accessibilityLabel={hasSound ? 'Sticker con sonido. Toca para escuchar' : 'Sticker'}
        accessibilityHint={canSave ? 'Mantén presionado para guardar el sticker' : undefined}
      >
        <Animated.View style={bumpStyle}>
          {isCustom ? meta.mediaUrl ? <CustomStickerImage uri={meta.mediaUrl} size={SIZE} /> : <Skeleton width={SIZE} height={SIZE} radius={radius.lg} /> : <StickerArt def={def} id={meta.sticker ?? m.body} size={SIZE - 12} />}
        </Animated.View>
        {hasSound && (
          <View
            style={{ position: 'absolute', bottom: 2, [mine ? 'left' : 'right']: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center', boxShadow: `2px 2px 0px ${c.shadow}` }}
            accessibilityElementsHidden
          >
            <Volume2 size={15} color={palette.ink} strokeWidth={2.6} />
          </View>
        )}
      </Pressable>
      {parentView && meta.audioUrl && (
        <Text variant="tiny" muted style={{ marginTop: 2 }}>
          🎙️ Audio grabado{meta.audioDurationMs ? ` · ${Math.round(meta.audioDurationMs / 100) / 10} s` : ''}{meta.voiceEffect ? ` · efecto ${meta.voiceEffect}` : ''} · toca para escuchar
        </Text>
      )}
      <AppModal visible={open} onClose={() => setOpen(false)} title="Sticker" maxWidth={380}>
        <View style={{ alignItems: 'center', gap: 14 }}>
          {meta.mediaUrl && <CustomStickerImage uri={meta.mediaUrl} size={200} />}
          {!!m.sender && (
            <Text variant="small" muted>
              Lo envió {m.sender.displayName}
            </Text>
          )}
          <Button
            label="Guardar sticker"
            icon={Download}
            full
            loading={saveSticker.isPending}
            onPress={() =>
              saveSticker.mutate(m.id, {
                onSuccess: () => {
                  toast.success('¡Guardado! 💾', 'Está en "Mis stickers".');
                  setOpen(false);
                },
                onError: (e) => toast.error('No se pudo guardar', errorMessage(e)),
              })
            }
          />
        </View>
      </AppModal>
    </View>
  );
});
