import { router } from 'expo-router';
import { Bell, Download, LogOut, MapPin, Moon, Pencil, Save, Sun, UserRound } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Avatar, Badge, Button, Card, DateField, Screen, Segmented, SectionTitle, Switch, Text, TextField, useDialog, useToast } from '@/components/ui';
import { DeleteAccountCard } from '@/features/account/DeleteAccountCard';
import { AnnouncementDiagnostics } from '@/features/announcements/AnnouncementDiagnostics';
import { AvatarPicker } from '@/features/AvatarPicker';
import { MyAvatarCard } from '@/features/avatar3d/MyAvatarCard';
import { statusLine } from '@/features/presence/presence';
import { ProfileEditor } from '@/features/profile/ProfileEditor';
import { SosButton } from '@/features/SosButton';
import { UpdatePanel } from '@/features/UpdatePrompt';
import { useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { useAuthApi } from '@/lib/auth';
import { isPlayBuild, openPlayStore, openPrivacyPolicy } from '@/lib/distribution';
import { formatDate } from '@/lib/format';
import { getCurrentLocation, locationPermission } from '@/lib/location';
import { notificationPermission, registerPush, unregisterPush } from '@/lib/push';
import { autoUpdateEnabled, checkForUpdate, currentVersion, setAutoUpdate, type UpdateInfo } from '@/lib/update-service';
import { useTheme } from '@/theme/ThemeProvider';

const ROLE_LABEL = { child: 'Peque', parent: 'Mamá / Papá', admin: 'Administración' } as const;

export default function Profile() {
  const { name: themeName, setThemeName } = useTheme();
  const toast = useToast();
  const dialog = useDialog();
  const auth = useAuthApi();
  const me = useMe();
  const u = me.data;
  const [displayName, setDisplayName] = useState(u?.displayName ?? '');
  const [birthday, setBirthday] = useState<string | null>(u?.birthday ?? null);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [push, setPush] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [loc, setLoc] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [autoUp, setAutoUp] = useState(true);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    notificationPermission().then(setPush);
    locationPermission().then(setLoc);
    autoUpdateEnabled().then(setAutoUp);
  }, []);
  useEffect(() => {
    if (u) {
      setDisplayName(u.displayName);
      setBirthday(u.birthday);
    }
  }, [u]);

  const save = async (patch: Parameters<typeof auth.updateProfile>[0]) => {
    setSaving(true);
    try {
      await auth.updateProfile(patch);
      toast.success('¡Perfil actualizado!');
    } catch (e) {
      toast.error('No se pudo guardar', errorMessage(e));
    }
    setSaving(false);
  };

  const isKid = u?.role === 'child';

  return (
    <Screen title="Mi perfil" maxWidth={760}>
      <Card lift={5}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <Pressable onPress={() => setPicker(true)} accessibilityRole="button" accessibilityLabel="Cambiar avatar">
            <Avatar uri={u?.avatarUrl} name={u?.displayName} size={96} />
            <View style={{ position: 'absolute', right: -6, bottom: -6 }}>
              <Button icon={Pencil} size="sm" variant="sunshine" onPress={() => setPicker(true)} accessibilityLabel="Cambiar avatar" />
            </View>
          </Pressable>
          <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
            <Text variant="h1">{u?.displayName}</Text>
            <Text muted>{u?.email ?? (u?.username ? `@${u.username}` : '')}</Text>
            {isKid && statusLine(u?.statusMessage) && <Text variant="bodyBold">{statusLine(u?.statusMessage)}</Text>}
            {isKid && u?.birthday && <Text variant="small" muted>🎂 Cumpleaños: {formatDate(u.birthday)}</Text>}
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Badge label={u ? ROLE_LABEL[u.role] : ''} tone="info" />
              <Badge label={auth.mode === 'clerk' ? 'Clerk' : 'Demo'} />
            </View>
          </View>
          {isKid && <SosButton />}
        </View>
      </Card>

      {isKid && u && (
        <>
          {/* "Mi avatar" slot: the 3D avatar / skins section lives here (owned by the avatar feature). */}
          <MyAvatarCard avatarUrl={u.avatarUrl} name={u.displayName} />
          <ProfileEditor me={u} />
        </>
      )}

      {!isKid && (
        <Card>
          <View style={{ gap: 14 }}>
            <SectionTitle title="Datos básicos" />
            <TextField label="Nombre para mostrar" type="name" icon={UserRound} value={displayName} onChangeText={setDisplayName} maxLength={40} />
            <DateField label="Fecha de nacimiento" value={birthday} onChange={setBirthday} max={new Date()} />
            <Button label="Guardar cambios" icon={Save} loading={saving} onPress={() => save({ displayName: displayName.trim(), birthday })} disabled={displayName.trim().length < 2} />
          </View>
        </Card>
      )}

      <Card>
        <View style={{ gap: 14 }}>
          <SectionTitle title="Apariencia" subtitle="Claro por defecto. ¡Prueba el cambio!" />
          <Segmented
            value={themeName}
            onChange={(v) => setThemeName(v)}
            options={[
              { value: 'light', label: 'Claro', icon: Sun },
              { value: 'dark', label: 'Oscuro', icon: Moon },
            ]}
          />
        </View>
      </Card>

      <Card>
        <View style={{ gap: 16 }}>
          <SectionTitle title="Permisos" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Bell size={22} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyBold">Notificaciones</Text>
              <Text variant="small" muted>
                {push === 'granted' ? 'Activadas en este dispositivo' : push === 'denied' ? 'Bloqueadas: actívalas en la configuración del dispositivo/navegador' : 'Te avisamos de mensajes, llamadas y alertas'}
              </Text>
            </View>
            {push === 'granted' ? (
              <Button label="Desactivar" size="sm" variant="secondary" onPress={async () => { await unregisterPush(); toast.success('Notificaciones desactivadas aquí'); }} />
            ) : (
              <Button label="Activar" size="sm" onPress={async () => { const ok = await registerPush(); setPush(await notificationPermission()); ok ? toast.success('¡Listo! Te avisaremos.') : toast.error('No se pudieron activar'); }} />
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <MapPin size={22} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyBold">Ubicación</Text>
              <Text variant="small" muted>
                {isKid ? 'Se usa para el botón de ayuda y si tus papás lo activan.' : 'Para ver la ubicación de tus hijos cuando lo autorizan.'}
              </Text>
            </View>
            <Button
              label={loc === 'granted' ? 'Probar' : 'Permitir'}
              size="sm"
              variant={loc === 'granted' ? 'secondary' : 'primary'}
              onPress={async () => {
                const c = await getCurrentLocation(true);
                setLoc(await locationPermission());
                c ? toast.success('Ubicación OK', `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`) : toast.error('Sin permiso de ubicación');
              }}
            />
          </View>
        </View>
      </Card>

      {isPlayBuild && (
        <Card>
          <View style={{ gap: 14 }}>
            <SectionTitle title="Actualizaciones" subtitle={`Versión instalada: v${currentVersion()}`} />
            <Text variant="small" muted>Pandi se actualiza desde Google Play.</Text>
            <Button label="Abrir en Google Play" icon={Download} variant="secondary" onPress={() => openPlayStore()} />
          </View>
        </Card>
      )}
      {Platform.OS === 'android' && !isPlayBuild && (
        <Card>
          <View style={{ gap: 14 }}>
            <SectionTitle title="Actualizaciones" subtitle={`Versión instalada: v${currentVersion()}`} />
            <Switch label="Buscar actualizaciones automáticamente" value={autoUp} onChange={(v) => { setAutoUp(v); setAutoUpdate(v); }} />
            {update?.hasUpdate ? (
              <UpdatePanel info={update} onClose={() => setUpdate(null)} />
            ) : (
              <Button
                label={update ? '¡Tienes la última versión!' : 'Buscar ahora'}
                icon={Download}
                variant="secondary"
                loading={checking}
                onPress={async () => {
                  setChecking(true);
                  setUpdate(await checkForUpdate(true));
                  setChecking(false);
                }}
              />
            )}
          </View>
        </Card>
      )}
      {Platform.OS === 'web' && <Text variant="small" muted center>Versión web v{currentVersion()} · siempre actualizada</Text>}

      {!isKid && u && <DeleteAccountCard childrenCount={u.children?.length ?? 0} />}
      <Button label="Política de privacidad" variant="ghost" onPress={openPrivacyPolicy} />
      {Platform.OS === 'android' && <AnnouncementDiagnostics />}

      <Button
        label="Cerrar sesión"
        icon={LogOut}
        variant="danger"
        onPress={async () => {
          if (await dialog.confirm({ title: '¿Cerrar sesión?', confirmLabel: 'Salir', tone: 'warning' })) {
            await unregisterPush();
            await auth.signOut();
            router.replace('/sign-in');
          }
        }}
      />
      <AvatarPicker
        visible={picker}
        onClose={() => setPicker(false)}
        current={u?.avatarUrl}
        onPickUrl={(url) => save({ avatarUrl: url, displayName: u?.displayName })}
        onPickImage={(img) => save({ imageDataUrl: img.dataUrl, displayName: u?.displayName })}
      />
    </Screen>
  );
}
