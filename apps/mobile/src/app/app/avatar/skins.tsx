/** Skins hub: mine, saved, friends' skins and the built-in gallery. */
import { router } from 'expo-router';
import { Brush, ImagePlus, Shirt } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AppModal, Button, EmptyState, Screen, Segmented, SkeletonCard, useToast } from '@/components/ui';
import { normalizeConfig } from '@/features/avatar3d/catalog';
import { uploadPng } from '@/features/avatar3d/hooks';
import { BUILTIN_SKINS, builtinSkinImg, type BuiltinSkin } from '@/features/skins/builtins';
import { SkinDetailModal, SkinPreview3D } from '@/features/skins/SkinDetailModal';
import { SkinTile } from '@/features/skins/SkinTile';
import { useLocks } from '@/features/progress/cosmetics';
import { LockTag } from '@/features/progress/ui';
import { useMyAvatar, useSaveAvatar, useSkinMutations, useSkins } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Skin } from '@/lib/api-types';

type Tab = 'mine' | 'saved' | 'friends' | 'gallery';

export default function SkinsHub() {
  const [tab, setTab] = useState<Tab>('mine');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Skin | null>(null);
  const [builtin, setBuiltin] = useState<BuiltinSkin | null>(null);
  const list = useSkins(tab === 'gallery' ? 'mine' : tab, page, 30);
  const items = tab === 'gallery' ? [] : (list.data?.items ?? []);
  const locks = useLocks(); // progress: some gallery skins unlock with the level
  const toast = useToast();

  return (
    <Screen
      title="Skins"
      subtitle="Pinta, comparte y prueba skins con tus amigos"
      back
      maxWidth={1000}
      actions={
        <>
          <Button icon={Brush} label="Pintar" size="sm" variant="sunshine" onPress={() => router.push('/app/avatar/editor')} />
          <Button icon={ImagePlus} label="Desde un dibujo" size="sm" variant="secondary" onPress={() => router.push('/app/avatar/from-image')} />
        </>
      }
    >
      <Segmented<Tab>
        value={tab}
        onChange={(t) => {
          setTab(t);
          setPage(1);
        }}
        options={[
          { value: 'mine', label: 'Mías' },
          { value: 'saved', label: 'Guardadas' },
          { value: 'friends', label: 'De amigos' },
          { value: 'gallery', label: 'Galería' },
        ]}
      />
      {tab === 'gallery' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
          {BUILTIN_SKINS.map((s, i) => (
            <Animated.View key={s.id} entering={FadeInDown.delay(Math.min(i, 12) * 40)}>
              <SkinTile
                name={`${s.emoji} ${s.name}`}
                img={builtinSkinImg(s.id)}
                width={110}
                onPress={() => {
                  const lv = locks.lockLevel(`skin:${s.id}`);
                  if (lv) toast.error('🔒 Todavía no', `Esta skin se desbloquea en el nivel ${lv}. ¡Sigue jugando!`);
                  else setBuiltin(s);
                }}
              />
              {!!locks.lockLevel(`skin:${s.id}`) && <LockTag level={locks.lockLevel(`skin:${s.id}`)!} />}
            </Animated.View>
          ))}
        </View>
      ) : list.isLoading ? (
        <SkeletonCard height={180} />
      ) : items.length === 0 ? (
        <EmptyState
          emoji={tab === 'friends' ? '🤝' : tab === 'saved' ? '💾' : '🎨'}
          title={tab === 'friends' ? 'Tus amigos aún no comparten skins' : tab === 'saved' ? 'No has guardado skins' : 'Aún no tienes skins'}
          message={tab === 'mine' ? 'Pinta una, hazla desde un dibujo o elige una de la galería.' : undefined}
          action={tab === 'mine' ? <Button icon={Shirt} label="Ver galería" onPress={() => setTab('gallery')} /> : undefined}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
            {items.map((s, i) => (
              <Animated.View key={s.id} entering={FadeInDown.delay(Math.min(i, 12) * 40)}>
                <SkinTile
                  name={s.name}
                  url={s.textureUrl}
                  width={110}
                  onPress={() => setOpen(s)}
                  badge={tab === 'mine' ? (s.shared ? '🤝' : undefined) : undefined}
                />
              </Animated.View>
            ))}
          </View>
          {(list.data?.totalPages ?? 1) > 1 && (
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
              <Button label="Anterior" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
              <Button label="Siguiente" size="sm" variant="secondary" disabled={page >= (list.data?.totalPages ?? 1)} onPress={() => setPage((p) => p + 1)} />
            </View>
          )}
        </>
      )}
      <SkinDetailModal skin={open} onClose={() => setOpen(null)} />
      <BuiltinModal skin={builtin} onClose={() => setBuiltin(null)} />
    </Screen>
  );
}

function BuiltinModal({ skin, onClose }: { skin: BuiltinSkin | null; onClose: () => void }) {
  const toast = useToast();
  const m = useSkinMutations();
  const mine = useMyAvatar();
  const saveAvatar = useSaveAvatar();
  const [busy, setBusy] = useState(false);
  if (!skin) return null;
  const img = builtinSkinImg(skin.id);
  const use = async () => {
    setBusy(true);
    const base = normalizeConfig(mine.data?.config);
    try {
      const media = await uploadPng(img);
      const created = await m.create.mutateAsync({ name: skin.name, mediaId: media.id, source: 'template', shared: false });
      await saveAvatar.mutateAsync({ config: { ...base, skinId: created.id } });
      toast.success(`¡Ahora eres ${skin.name}! ${skin.emoji}`);
      onClose();
      router.push('/app/avatar');
    } catch (e) {
      toast.error('No se pudo usar', errorMessage(e));
    }
    setBusy(false);
  };
  return (
    <AppModal visible={!!skin} onClose={onClose} title={`${skin.emoji} ${skin.name}`} subtitle="Skin de la galería Pandi" maxWidth={560}>
      <View style={{ gap: 14 }}>
        <SkinPreview3D img={img} />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button icon={Shirt} label="Usar esta skin" loading={busy} onPress={use} />
          <Button icon={Brush} label="Editarla" variant="secondary" onPress={() => { onClose(); router.push({ pathname: '/app/avatar/editor', params: { template: skin.id } }); }} />
        </View>
      </View>
    </AppModal>
  );
}
