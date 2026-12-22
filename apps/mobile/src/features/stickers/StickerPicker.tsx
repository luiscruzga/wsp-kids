import { Image } from 'expo-image';
import { ArrowLeft, Play, Plus, Search, Send, Share2, Trash2, Volume2, VolumeX } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppModal, Button, Chip, EmptyState, IconButton, Skeleton, Text, TextField, useDialog, useToast } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { CustomSticker, StickerPack, VoiceEffect } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { pushRecentSticker, uploadStickerAudio, useDeletePack, useDeleteSticker, useRecentStickers, useStickerFavorites, useStickerPacks, useToggleFavorite, type StickerSend } from './api';
import { getSticker, searchStickers, STICKER_PACKS, type StickerDef } from './catalog';
import { useLocks } from '@/features/progress/cosmetics';
import { SoundRecorder, type Clip } from './SoundRecorder';
import { playStickerSound, setStickerSoundsMuted, SOUNDS, useStickerSoundsMuted, VOICE_EFFECTS } from './sounds';
import { StickerArt } from './StickerArt';
import { StickerCreator } from './StickerCreator';

type Picked = { kind: 'builtin'; def: StickerDef } | { kind: 'custom'; sticker: CustomSticker };
const refOf = (p: Picked) => (p.kind === 'builtin' ? p.def.id : p.sticker.id);
const TILE = 78;

export function CustomStickerImage({ uri, size }: { uri: string; size: number }) {
  return <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" transition={120} accessibilityLabel="Sticker" />;
}

function Tile({ picked, onPress, onLongPress, fav, animate }: { picked: Picked; onPress: () => void; onLongPress: () => void; fav: boolean; animate: boolean }) {
  const { theme } = useTheme();
  const label = picked.kind === 'builtin' ? picked.def.label : (picked.sticker.text ?? 'Mi sticker');
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`Sticker ${label}`}
      accessibilityHint="Mantén presionado para agregar a favoritos"
      style={({ pressed, hovered }: any) => ({
        width: TILE + 8,
        height: TILE + 8,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: hovered || pressed ? theme.colors.surfaceAlt : 'transparent',
        transform: [{ scale: pressed ? 1.12 : 1 }, { rotate: pressed ? '-6deg' : '0deg' }],
      })}
    >
      {picked.kind === 'builtin' ? <StickerArt def={picked.def} size={TILE} animate={animate} /> : <CustomStickerImage uri={picked.sticker.imageUrl} size={TILE} />}
      {fav && (
        <Text style={{ position: 'absolute', top: 0, right: 2, fontSize: 14 }} allowFontScaling={false}>
          ⭐
        </Text>
      )}
    </Pressable>
  );
}

/**
 * Sticker library: favorites, recents, "Mis stickers" (created + saved packs), built-in packs and search.
 * "🔊 Con sonido" mode: after choosing a sticker the kid picks a built-in sound or records one (≤ 5 s).
 */
export function StickerPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (s: StickerSend) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const dialog = useDialog();
  const me = useMe();
  const canImages = me.data?.settings?.canImages !== false;
  const canVoice = me.data?.settings?.canVoice !== false;
  const packs = useStickerPacks(visible);
  const favs = useStickerFavorites(visible);
  const recents = useRecentStickers();
  const toggleFav = useToggleFavorite();
  const delPack = useDeletePack();
  const delSticker = useDeleteSticker();
  const muted = useStickerSoundsMuted();
  const locks = useLocks(); // progress: some packs unlock with the level
  const packLock = (packId: string) => locks.lockLevel(`sticker:${packId}`);

  const [tab, setTab] = useState<string>('pandi');
  const [q, setQ] = useState('');
  const [soundMode, setSoundMode] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [creating, setCreating] = useState(false);

  // sound step
  const [soundId, setSoundId] = useState<string | null>('boing');
  const [recordMode, setRecordMode] = useState(false);
  const [clip, setClip] = useState<Clip | null>(null);
  const [effect, setEffect] = useState<VoiceEffect>('normal');
  const [sending, setSending] = useState(false);

  const customById = new Map<string, CustomSticker>();
  for (const p of packs.data ?? []) for (const s of p.stickers) customById.set(s.id, s);
  for (const f of favs.data ?? []) if (f.sticker) customById.set(f.sticker.id, f.sticker);
  const favSet = new Set((favs.data ?? []).map((f) => f.ref));

  const resolve = (ref: string): Picked | null => {
    const def = getSticker(ref);
    if (def) return { kind: 'builtin', def };
    const s = customById.get(ref);
    return s ? { kind: 'custom', sticker: s } : null;
  };

  const closeAll = () => {
    setPicked(null);
    setClip(null);
    setRecordMode(false);
    setEffect('normal');
    onClose();
  };

  const sendPicked = (p: Picked, extra: Partial<StickerSend> = {}) => {
    pushRecentSticker(refOf(p));
    onPick({ ...(p.kind === 'builtin' ? { sticker: p.def.id } : { stickerId: p.sticker.id, preview: { imageUrl: p.sticker.imageUrl } }), ...extra });
    closeAll();
  };

  const choose = (p: Picked) => {
    if (p.kind === 'builtin') {
      const lv = packLock(p.def.id.split(':')[0]!);
      if (lv) return toast.error('🔒 Todavía no', `Este pack se desbloquea en el nivel ${lv}. ¡Sigue jugando y aprendiendo!`);
    }
    if (p.kind === 'custom' && !canImages) return toast.error('Uy', 'Tus papás desactivaron las imágenes');
    if (soundMode) {
      setPicked(p);
      return;
    }
    sendPicked(p);
  };

  const fav = (p: Picked) => {
    const ref = refOf(p);
    const on = !favSet.has(ref);
    toggleFav.mutate({ ref, favorite: on, sticker: p.kind === 'custom' ? p.sticker : null }, { onError: (e) => toast.error('No se pudo', errorMessage(e)) });
    toast.show({ title: on ? 'Agregado a favoritos ⭐' : 'Quitado de favoritos', tone: on ? 'success' : 'info', duration: 1800 });
  };

  const preview = async () => {
    if (recordMode && clip) await playStickerSound({ url: clip.uri, effect }, { force: true });
    else if (!recordMode && soundId) await playStickerSound({ soundId, effect }, { force: true });
  };

  const sendWithSound = async () => {
    if (!picked) return;
    if (recordMode) {
      if (!clip) return toast.error('Falta el sonido', 'Graba algo primero 🎙️');
      setSending(true);
      const preview = { ...(picked.kind === 'custom' ? { imageUrl: picked.sticker.imageUrl } : {}), audioUrl: clip.uri, durationMs: clip.durationMs };
      const up = await uploadStickerAudio(clip.uri, clip.durationMs).catch((e: unknown) => {
        toast.error('No se pudo subir el sonido', errorMessage(e));
        return null;
      });
      if (up) sendPicked(picked, { audioMediaId: up.id, voiceEffect: effect, preview });
      setSending(false);
    } else sendPicked(picked, soundId ? { soundId, voiceEffect: effect } : {});
  };

  const grid = (list: Picked[], empty: { emoji: string; title: string; message?: string }) =>
    list.length ? (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
        {list.map((p) => (
          <Tile key={refOf(p)} picked={p} onPress={() => choose(p)} onLongPress={() => fav(p)} fav={favSet.has(refOf(p))} animate={visible} />
        ))}
      </View>
    ) : (
      <EmptyState emoji={empty.emoji} title={empty.title} message={empty.message} />
    );

  const sharePack = (p: StickerPack) => {
    onPick({ stickerPackId: p.id });
    toast.success('¡Pack compartido! 🎁', 'Tus amigos pueden agregarlo con un toque.');
    closeAll();
  };

  const removePack = async (p: StickerPack) => {
    const ok = await dialog.confirm({ title: p.mine ? `¿Borrar "${p.name}"?` : `¿Quitar "${p.name}"?`, message: p.mine ? 'Los stickers que ya enviaste se quedan en los chats.' : 'Lo puedes volver a agregar desde el chat.', tone: 'danger', confirmLabel: p.mine ? 'Borrar' : 'Quitar' });
    if (ok) delPack.mutate(p.id, { onError: (e) => toast.error('No se pudo', errorMessage(e)) });
  };

  const removeSticker = async (s: CustomSticker) => {
    const ok = await dialog.confirm({ title: '¿Borrar este sticker?', tone: 'danger', confirmLabel: 'Borrar' });
    if (ok) delSticker.mutate(s.id, { onError: (e) => toast.error('No se pudo', errorMessage(e)) });
  };

  const mine = () => (
    <View style={{ gap: 14 }}>
      {canImages ? (
        <Button label="Crear sticker" icon={Plus} variant="sunshine" onPress={() => setCreating(true)} full />
      ) : (
        <Text variant="small" muted center>
          Tus papás desactivaron las imágenes, así que por ahora no puedes crear stickers.
        </Text>
      )}
      {packs.isLoading ? (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} width={TILE} height={TILE} radius={radius.md} />
          ))}
        </View>
      ) : !(packs.data ?? []).length ? (
        <EmptyState emoji="🎨" title="Aún no tienes stickers" message="Crea uno con una foto o tu dibujo." />
      ) : (
        (packs.data ?? []).map((p) => (
          <View key={p.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text variant="bodyBold" style={{ flex: 1 }} numberOfLines={1}>
                {p.emoji} {p.name} {!p.mine && p.owner ? `· de ${p.owner.displayName}` : ''}
              </Text>
              {p.mine && p.stickerCount > 0 && <Button label="Compartir" icon={Share2} size="sm" variant="secondary" onPress={() => sharePack(p)} />}
              {(!p.mine || !p.isDefault) && <IconButton icon={Trash2} label={p.mine ? 'Borrar pack' : 'Quitar pack'} size={36} variant="ghost" onPress={() => removePack(p)} />}
            </View>
            {p.stickers.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                {p.stickers.map((s) => (
                  <Tile key={s.id} picked={{ kind: 'custom', sticker: s }} onPress={() => choose({ kind: 'custom', sticker: s })} onLongPress={() => (p.mine ? removeSticker(s) : fav({ kind: 'custom', sticker: s }))} fav={favSet.has(s.id)} animate={false} />
                ))}
              </View>
            ) : (
              <Text variant="small" muted>
                Este pack está vacío.
              </Text>
            )}
          </View>
        ))
      )}
      {(packs.data ?? []).some((p) => p.mine) && (
        <Text variant="tiny" muted center>
          Mantén presionado un sticker tuyo para borrarlo.
        </Text>
      )}
    </View>
  );

  const searching = q.trim().length > 0;
  const pack = STICKER_PACKS.find((p) => p.id === tab);
  let body: React.ReactNode;
  if (searching) body = grid(searchStickers(q).map((def) => ({ kind: 'builtin', def }) as Picked), { emoji: '🔎', title: 'No encontramos ese sticker', message: 'Prueba con otra palabra.' });
  else if (tab === 'favs') body = grid((favs.data ?? []).map((f) => resolve(f.ref)).filter(Boolean) as Picked[], { emoji: '⭐', title: 'Sin favoritos', message: 'Mantén presionado un sticker para guardarlo aquí.' });
  else if (tab === 'recent') body = grid(recents.map(resolve).filter(Boolean) as Picked[], { emoji: '🕘', title: 'Nada por aquí', message: 'Los stickers que envíes aparecerán aquí.' });
  else if (tab === 'mine') body = mine();
  else body = grid((pack?.stickers ?? []).map((def) => ({ kind: 'builtin', def }) as Picked), { emoji: '🫧', title: 'Pack vacío' });

  const soundStep = picked && (
    <Animated.View entering={FadeIn.duration(160)} style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <IconButton icon={ArrowLeft} label="Volver" variant="ghost" onPress={() => setPicked(null)} />
        <Text variant="h3" style={{ flex: 1 }}>
          Ponle sonido 🔊
        </Text>
      </View>
      <View style={{ alignItems: 'center' }}>{picked.kind === 'builtin' ? <StickerArt def={picked.def} size={130} /> : <CustomStickerImage uri={picked.sticker.imageUrl} size={130} />}</View>
      <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>
        <Chip label="🎵 Sonidos" selected={!recordMode} onPress={() => setRecordMode(false)} />
        {canVoice && <Chip label="🎙️ Grabar" selected={recordMode} onPress={() => setRecordMode(true)} />}
      </View>
      {recordMode ? (
        <SoundRecorder onClip={setClip} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
          <Chip label="🔇 Sin sonido" selected={soundId === null} onPress={() => setSoundId(null)} small />
          {SOUNDS.map((s) => (
            <Chip
              key={s.id}
              label={`${s.emoji} ${s.label}`}
              selected={soundId === s.id}
              onPress={() => {
                setSoundId(s.id);
                playStickerSound({ soundId: s.id, effect }, { force: true });
              }}
              small
            />
          ))}
        </View>
      )}
      {(recordMode ? !!clip : !!soundId) && (
        <View style={{ gap: 6 }}>
          <Text variant="small" center>
            Efecto de voz
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {VOICE_EFFECTS.map((v) => (
              <Chip key={v.id} label={`${v.emoji} ${v.label}`} selected={effect === v.id} onPress={() => setEffect(v.id)} small />
            ))}
          </View>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Escuchar" icon={Play} variant="secondary" onPress={preview} disabled={recordMode ? !clip : !soundId} style={{ flex: 1 }} />
        <Button label="Enviar" icon={Send} onPress={sendWithSound} loading={sending} style={{ flex: 1 }} />
      </View>
    </Animated.View>
  );

  return (
    <>
      <AppModal visible={visible && !creating} onClose={closeAll} title={picked ? undefined : 'Stickers'} maxWidth={600}>
        {soundStep || (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <TextField type="search" icon={Search} placeholder="Busca: risa, gato, bacán…" value={q} onChangeText={setQ} />
              </View>
              <IconButton icon={muted ? VolumeX : Volume2} label={muted ? 'Activar sonidos de stickers' : 'Silenciar sonidos de stickers'} onPress={() => setStickerSoundsMuted(!muted)} />
            </View>
            <Pressable
              onPress={() => setSoundMode(!soundMode)}
              accessibilityRole="switch"
              accessibilityState={{ checked: soundMode }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: soundMode ? c.accent : c.surface }}
            >
              <Text style={{ fontSize: 20 }}>🔊</Text>
              <Text variant="bodyBold" style={{ flex: 1 }} color={soundMode ? '#1E1B2E' : undefined}>
                {soundMode ? 'Modo sonido: elige un sticker y ponle sonido' : 'Enviar con sonido'}
              </Text>
              <Text variant="small" color={soundMode ? '#1E1B2E' : c.textMuted}>
                {soundMode ? 'Activado' : 'Tócame'}
              </Text>
            </Pressable>
            {!searching && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
                <Chip label="⭐ Favoritos" selected={tab === 'favs'} onPress={() => setTab('favs')} small />
                <Chip label="🕘 Recientes" selected={tab === 'recent'} onPress={() => setTab('recent')} small />
                <Chip label="🎨 Mis stickers" selected={tab === 'mine'} onPress={() => setTab('mine')} small />
                {STICKER_PACKS.map((p) => (
                  <Chip key={p.id} label={`${packLock(p.id) ? '🔒 ' : ''}${p.emoji} ${p.name}`} selected={tab === p.id} onPress={() => setTab(p.id)} small />
                ))}
              </ScrollView>
            )}
            {body}
          </View>
        )}
      </AppModal>
      <StickerCreator
        visible={visible && creating}
        onClose={() => setCreating(false)}
        onCreated={(s, send) => {
          setCreating(false);
          setTab('mine');
          if (send) choose({ kind: 'custom', sticker: s });
        }}
      />
    </>
  );
}
