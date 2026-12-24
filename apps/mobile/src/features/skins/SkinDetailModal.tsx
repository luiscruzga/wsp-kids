/** Skin detail: 3D preview on my avatar + actions (probar, editar/copiar, compartir, enviar a un chat, guardar, borrar). */
import { router } from 'expo-router';
import { Bookmark, BookmarkX, Brush, Copy, Send, Shirt, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { AppModal, Avatar, Button, Chip, Switch, Text, useDialog, useToast } from '@/components/ui';
import { Avatar3D } from '@/features/avatar3d/Avatar3D';
import { normalizeConfig } from '@/features/avatar3d/catalog';
import { useAvatarTexture, useSkinImg } from '@/features/avatar3d/hooks';
import type { Img } from '@/features/avatar3d/pixels';
import { useMyAvatar, useRooms, useSkinMutations } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Skin } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export function SkinPreview3D({ img, height = 260 }: { img: Img | null | undefined; height?: number }) {
  const { theme } = useTheme();
  const mine = useMyAvatar();
  const cfg = useMemo(() => ({ ...normalizeConfig(mine.data?.config), faceOverSkin: true }), [mine.data]);
  const texture = useAvatarTexture(cfg, img ?? null);
  return (
    <View style={{ height, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sunshine, overflow: 'hidden' }}>
      {img ? <Avatar3D config={cfg} texture={texture} style={{ flex: 1 }} accessibilityLabel="Vista previa 3D de la skin" /> : null}
    </View>
  );
}

export function SkinDetailModal({ skin, onClose }: { skin: Skin | null; onClose: () => void }) {
  const toast = useToast();
  const dialog = useDialog();
  const m = useSkinMutations();
  const img = useSkinImg(skin?.textureUrl);
  const rooms = useRooms();
  const [picking, setPicking] = useState(false);
  if (!skin) return null;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error('Ups', errorMessage(e));
    }
  };

  return (
    <AppModal visible={!!skin} onClose={onClose} title={skin.name} subtitle={skin.mine ? 'Tu skin' : skin.owner ? `De ${skin.owner.displayName}` : undefined} maxWidth={560}>
      <View style={{ gap: 14 }}>
        <SkinPreview3D img={img.data} />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button icon={Shirt} label="Probar en mi avatar" size="sm" onPress={() => { onClose(); router.push({ pathname: '/app/avatar', params: { trySkin: skin.id } }); }} />
          <Button
            icon={skin.mine ? Brush : Copy}
            label={skin.mine ? 'Editar' : 'Hacer una copia'}
            size="sm"
            variant="secondary"
            onPress={() => { onClose(); router.push({ pathname: '/app/avatar/editor', params: { skinId: skin.id } }); }}
          />
          <Button icon={Send} label="Enviar a un chat" size="sm" variant="secondary" onPress={() => setPicking((v) => !v)} />
          {!skin.mine &&
            (skin.saved ? (
              <Button icon={BookmarkX} label="Quitar de guardadas" size="sm" variant="ghost" onPress={() => run(() => m.unsave.mutateAsync(skin.id), 'Listo')} />
            ) : (
              <Button icon={Bookmark} label="Guardar" size="sm" variant="mint" onPress={() => run(() => m.save.mutateAsync(skin.id), '¡Guardada en tus skins! 💾')} />
            ))}
        </View>
        {picking && (
          <View style={{ gap: 8 }}>
            <Text variant="small">¿A qué chat la mandas?</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {(rooms.data ?? []).filter((r) => !r.blocked).map((r) => (
                <Chip
                  key={r.id}
                  label={`${r.emoji} ${r.name}`}
                  onPress={() =>
                    run(async () => {
                      await m.send.mutateAsync({ id: skin.id, roomId: r.id });
                      setPicking(false);
                    }, `¡Enviada a ${r.name}! 👕`)
                  }
                />
              ))}
              {!rooms.data?.length && <Text variant="small" muted>Aún no tienes chats.</Text>}
            </View>
          </View>
        )}
        {skin.mine && (
          <>
            <Switch
              label="Compartir con mis amigos"
              value={skin.shared}
              onChange={(shared) => run(() => m.update.mutateAsync({ id: skin.id, shared }), shared ? 'Tus amigos ya la pueden ver 🙌' : 'Ahora es solo tuya')}
            />
            <Button
              icon={Trash2}
              label="Borrar skin"
              size="sm"
              variant="danger"
              onPress={async () => {
                if (await dialog.confirm({ title: '¿Borrar esta skin?', message: 'No se puede deshacer.', confirmLabel: 'Borrar', tone: 'danger' })) {
                  await run(() => m.remove.mutateAsync(skin.id), 'Skin borrada');
                  onClose();
                }
              }}
            />
          </>
        )}
        {skin.owner && !skin.mine && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Avatar uri={skin.owner.avatarUrl} name={skin.owner.displayName} size={28} />
            <Text variant="small" muted>
              Hecha por {skin.owner.displayName}
            </Text>
          </View>
        )}
      </View>
    </AppModal>
  );
}
