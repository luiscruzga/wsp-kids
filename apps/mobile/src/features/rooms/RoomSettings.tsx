/** Room sheet: wallpaper (just for me or the whole room) and, for groups, name/icon/color. */
import { useQueryClient } from '@tanstack/react-query';
import { Check, ImagePlus, Pencil, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AppModal, Button, Segmented, Text, TextField, useToast } from '@/components/ui';
import { uploadPublicImage } from '@/features/games/api';
import { patch, put, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Room, Wallpaper } from '@/lib/api-types';
import { pickImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, radius } from '@/theme/tokens';
import { IconPicker, type IconChoice } from './IconPicker';
import { RoomIcon } from './RoomIcon';
import { ANIMATED, PRESETS, WallpaperSwatch } from './wallpapers';
import { useLocks } from '@/features/progress/cosmetics';
import { LockTag } from '@/features/progress/ui';

type Scope = 'me' | 'room';
type Section = 'fondo' | 'sala';

/** Pick a photo and upload it; null if the kid cancels. Outside the component so the React Compiler can optimize it. */
async function pickAndUpload(onStart: () => void): Promise<string | null> {
  const img = await pickImage();
  if (!img) return null;
  onStart();
  const media = await uploadPublicImage(img);
  return media.url;
}

function Swatch({ wallpaper, label, selected, onPress, animated, lockLevel }: { wallpaper: Wallpaper; label: string; selected: boolean; onPress: () => void; animated?: boolean; lockLevel?: number | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Fondo ${label}`} accessibilityState={{ selected }} style={({ pressed }) => ({ alignItems: 'center', gap: 4, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      <View style={{ borderRadius: radius.md, borderWidth: selected ? 3 : 2, borderColor: selected ? c.primary : c.border, overflow: 'hidden', boxShadow: selected ? `3px 3px 0px ${c.shadow}` : undefined }}>
        <WallpaperSwatch wallpaper={wallpaper} size={78} preview />
        {!!lockLevel && <LockTag level={lockLevel} />}
        {animated && (
          <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 8, paddingHorizontal: 5 }}>
            <Text variant="tiny" color="#fff">
              ✨
            </Text>
          </View>
        )}
        {selected && (
          <View style={{ position: 'absolute', bottom: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={14} color="#fff" strokeWidth={3} />
          </View>
        )}
      </View>
      <Text variant="tiny" numberOfLines={1} style={{ maxWidth: 82 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function RoomSettings({ room, visible, onClose }: { room: Room; visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const locks = useLocks(); // progress: some wallpapers unlock with the level
  const tryApply = (w: Wallpaper) => {
    const lv = locks.lockLevel(`wallpaper:${w.value}`);
    if (lv) return toast.error('🔒 Todavía no', `Este fondo se desbloquea en el nivel ${lv}. ¡Sigue jugando!`);
    void apply(w);
  };
  const qc = useQueryClient();
  const me = useMe();
  const isChild = me.data?.role === 'child';
  const canPhoto = !isChild || me.data?.settings?.canImages !== false;
  const [section, setSection] = useState<Section>('fondo');
  const [scope, setScope] = useState<Scope>(room.myWallpaper ? 'me' : 'room');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(room.name);
  const [icon, setIcon] = useState<IconChoice & { emoji: string }>({ emoji: room.emoji, iconUrl: room.iconUrl ?? null });
  const [color, setColor] = useState(room.color);
  const [iconOpen, setIconOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(room.name);
    setIcon({ emoji: room.emoji, iconUrl: room.iconUrl ?? null });
    setColor(room.color);
  }, [visible, room]);

  const current = scope === 'me' ? room.myWallpaper : room.wallpaper;
  const same = (w: Wallpaper) => current?.kind === w.kind && current.value === w.value;

  const apply = async (wallpaper: Wallpaper | null) => {
    setBusy(true);
    const done = wallpaper ? (scope === 'room' ? '¡Fondo nuevo para todos! 🎨' : '¡Fondo nuevo! Solo tú lo ves 🎨') : 'Fondo quitado';
    try {
      const updated = await put<Room>(`/v1/rooms/${room.id}/wallpaper`, { scope, wallpaper });
      qc.setQueryData(['room', room.id], updated);
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['room', room.id] });
      toast.success(done);
    } catch (e) {
      toast.error('No se pudo cambiar el fondo', errorMessage(e));
    }
    setBusy(false);
  };

  const uploadPhoto = async () => {
    try {
      const url = await pickAndUpload(() => setBusy(true));
      if (url) await apply({ kind: 'photo', value: url });
    } catch (e) {
      toast.error('No se pudo subir', errorMessage(e));
    }
    setBusy(false);
  };

  const saveRoom = async () => {
    setBusy(true);
    const body = { name: name.trim() || room.name, emoji: icon.emoji, color, iconUrl: icon.iconUrl };
    try {
      const updated = await patch<Room>(`/v1/rooms/${room.id}`, body);
      qc.setQueryData(['room', room.id], updated);
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['room', room.id] });
      toast.success('¡Sala actualizada!');
      onClose();
    } catch (e) {
      toast.error('No se pudo guardar', errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <AppModal visible={visible} onClose={onClose} title={room.kind === 'group' ? 'Personalizar sala' : 'Personalizar chat'} maxWidth={640}>
      {room.kind === 'group' && (
        <Segmented
          value={section}
          onChange={setSection}
          options={[
            { value: 'fondo', label: '🎨 Fondo' },
            { value: 'sala', label: '✏️ Nombre e ícono' },
          ]}
        />
      )}

      {section === 'fondo' ? (
        <>
          <View style={{ gap: 6 }}>
            <Text variant="small">¿Quién lo verá?</Text>
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { value: 'me', label: '🙋 Solo yo' },
                { value: 'room', label: room.kind === 'group' ? '👫 Toda la sala' : '👫 Los dos' },
              ]}
            />
            <Text variant="tiny" muted>
              {scope === 'me' ? 'Solo cambia en tu pantalla. Tus amigos siguen viendo el suyo.' : 'Todos verán este fondo, y avisaremos en el chat que lo cambiaste.'}
            </Text>
          </View>

          <Text variant="h3">Fondos</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>
            {PRESETS.map((p) => {
              const w: Wallpaper = { kind: 'preset', value: p.id };
              return <Swatch key={p.id} wallpaper={w} label={p.label} selected={same(w)} onPress={() => tryApply(w)} lockLevel={locks.lockLevel(`wallpaper:${p.id}`)} />;
            })}
          </ScrollView>

          <Text variant="h3">Animados ✨</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>
            {ANIMATED.map((a) => {
              const w: Wallpaper = { kind: 'animated', value: a.id };
              return <Swatch key={a.id} wallpaper={w} label={a.label} selected={same(w)} onPress={() => tryApply(w)} animated lockLevel={locks.lockLevel(`wallpaper:${a.id}`)} />;
            })}
          </ScrollView>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {canPhoto && <Button label="Foto de la galería" icon={ImagePlus} variant="secondary" onPress={uploadPhoto} loading={busy} />}
            {!!current && <Button label="Quitar fondo" icon={Trash2} variant="ghost" onPress={() => apply(null)} disabled={busy} />}
          </View>
          {scope === 'me' && !!room.wallpaper && (
            <Text variant="tiny" muted>
              La sala tiene un fondo para todos; el tuyo lo reemplaza solo en tu pantalla.
            </Text>
          )}
        </>
      ) : (
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable onPress={() => setIconOpen(true)} accessibilityRole="button" accessibilityLabel="Cambiar ícono">
              <RoomIcon room={{ emoji: icon.emoji, color, iconUrl: icon.iconUrl }} size={76} />
              <View style={{ position: 'absolute', right: -6, bottom: -6, width: 28, height: 28, borderRadius: 14, backgroundColor: c.primary, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
                <Pencil size={13} color="#fff" />
              </View>
            </Pressable>
            <View style={{ flex: 1 }}>
              <TextField label="Nombre de la sala" value={name} onChangeText={setName} maxLength={40} />
            </View>
          </View>
          <Text variant="small">Color</Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {candy.map((col) => (
              <Pressable key={col} onPress={() => setColor(col)} accessibilityLabel={`Color ${col}`} style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: col, borderWidth: color === col ? 3 : 2, borderColor: c.border, transform: [{ scale: color === col ? 1.12 : 1 }] }} />
            ))}
          </View>
          <Button label="Guardar" icon={Check} onPress={saveRoom} loading={busy} />
          <IconPicker visible={iconOpen} onClose={() => setIconOpen(false)} value={icon} onChange={(v) => setIcon((cur) => ({ emoji: v.emoji ?? cur.emoji, iconUrl: v.iconUrl }))} />
        </View>
      )}
    </AppModal>
  );
}
