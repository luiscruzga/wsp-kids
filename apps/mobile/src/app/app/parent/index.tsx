import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Bell, ChevronRight, Gamepad2, HandCoins, KeyRound, MapPin, MessageCircle, Phone, ShieldAlert, UserPlus, UsersRound, Video } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { StatTile } from '@/components/charts';
import { AppModal, Avatar, Badge, Button, Card, EmptyState, Screen, SectionTitle, SkeletonCard, Text, TextField, useToast } from '@/components/ui';
import { FamilyGroupCard } from '@/features/family/FamilyGroupCard';
import { useFamilyChat } from '@/features/family/useFamilyChat';
import { ChildForm } from '@/features/parent/ChildForm';
import { post, useAlerts, useChildren, useFriendRequests, useMe, usePurchaseRequests } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/api-types';
import { formatChatStamp, formatDateTime, formatNumber } from '@/lib/format';
import { mapsUrl } from '@/lib/location';
import { notificationPermission, registerPush } from '@/lib/push';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

export default function ParentHome() {
  const { theme } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const me = useMe();
  const children = useChildren();
  const alerts = useAlerts({ status: 'new', pageSize: 5, sort: 'createdAt', order: 'desc' });
  const requests = useFriendRequests();
  const purchases = usePurchaseRequests('pending');
  const [form, setForm] = useState(false);
  const [coparent, setCoparent] = useState(false);
  const [code, setCode] = useState('');
  const [pushOff, setPushOff] = useState(false);
  const familyChat = useFamilyChat();

  useEffect(() => {
    notificationPermission().then((p) => setPushOff(p !== 'granted'));
  }, []);

  const pendingIncoming = requests.data?.filter((r) => r.status === 'pending' && r.direction === 'incoming').length ?? 0;

  return (
    <Screen
      title={`${greeting()}, ${me.data?.displayName.split(' ')[0] ?? ''}`}
      subtitle="Así va la pandilla de tus peques"
      actions={<Button label="Agregar hijo/a" icon={UserPlus} size="sm" onPress={() => setForm(true)} />}
      refreshing={children.isRefetching}
      onRefresh={() => {
        children.refetch();
        alerts.refetch();
      }}
    >
      {pushOff && (
        <Card tint={palette.sunshine}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Bell size={26} color={palette.ink} />
            <View style={{ flex: 1, minWidth: 200 }}>
              <Text variant="bodyBold" color={palette.ink}>
                Activa las notificaciones
              </Text>
              <Text variant="small" color={palette.ink2}>
                Te avisaremos al instante si hay malas palabras, temas de grandes o si piden ayuda.
              </Text>
            </View>
            <Button
              label="Activar"
              variant="secondary"
              onPress={async () => {
                const ok = await registerPush();
                setPushOff(!ok);
                ok ? toast.success('¡Notificaciones activadas!') : toast.error('Revisa los permisos del navegador o del teléfono');
              }}
            />
          </View>
        </Card>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        <StatTile emoji="🚨" label="Alertas nuevas" value={formatNumber(alerts.data?.total ?? 0)} tint={palette.tangerine} />
        <StatTile emoji="🤝" label="Solicitudes de amistad" value={formatNumber(pendingIncoming)} tint={palette.sunshine} />
        <StatTile emoji="🪙" label="Compras por aprobar" value={formatNumber(purchases.data?.length ?? 0)} tint={palette.mint} />
      </View>

      <SectionTitle title="Tus peques" action={<Button label="Unirme con un código" icon={KeyRound} size="sm" variant="ghost" onPress={() => setCoparent(true)} />} />
      {children.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          <View style={{ flex: 1, minWidth: 260 }}><SkeletonCard /></View>
          <View style={{ flex: 1, minWidth: 260 }}><SkeletonCard /></View>
        </View>
      ) : !children.data?.length ? (
        <EmptyState emoji="👧🧒" title="Agrega a tu primer peque" message="Crea su usuario y contraseña. Luego compartes su código de amistad con otras familias." action={<Button label="Agregar hijo/a" icon={UserPlus} onPress={() => setForm(true)} />} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {children.data.map((ch, i) => (
            <Animated.View key={ch.id} entering={FadeInDown.delay(i * 80).springify()} style={{ flexGrow: 1, flexBasis: 300 }}>
              <Card>
                <View style={{ gap: 12 }}>
                  {/* only the header navigates: the action buttons below can't live inside a pressable (nested <button> on web) */}
                  <Pressable
                    onPress={() => router.push(`/app/parent/child/${ch.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Ver a ${ch.displayName}`}
                    style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}
                  >
                    <Avatar uri={ch.avatarUrl} name={ch.displayName} size={60} online={!!ch.lastSeenAt && Date.now() - new Date(ch.lastSeenAt).getTime() < 5 * 60_000} />
                    <View style={{ flex: 1 }}>
                      <Text variant="h2">{ch.displayName}</Text>
                      <Text variant="small" muted>
                        @{ch.username} · código {ch.friendCode}
                      </Text>
                    </View>
                    <ChevronRight color={theme.colors.textMuted} />
                  </Pressable>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {(ch.unreadAlerts ?? 0) > 0 ? <Badge label={`${ch.unreadAlerts} alertas`} tone="danger" /> : <Badge label="Sin alertas ✓" tone="success" />}
                    {ch.settings.quietHoursEnabled && <Badge label={`🌙 ${ch.settings.quietStart}–${ch.settings.quietEnd}`} />}
                    {!ch.settings.canVideo && <Badge label="Sin video" />}
                    {(ch.guardianCount ?? 1) > 1 && <Badge label={`👨‍👩‍👧 ${ch.guardianCount} adultos`} />}
                    <Badge label={ch.lastSeenAt ? `Activo ${formatChatStamp(ch.lastSeenAt)}` : 'Aún no entra'} tone="info" />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <Button label="Chatear" icon={MessageCircle} size="sm" loading={familyChat.busy === `${ch.id}:chat`} onPress={() => familyChat.chat(ch.id)} />
                    <Button label="Llamar" icon={Phone} size="sm" variant="mint" loading={familyChat.busy === `${ch.id}:voice`} onPress={() => familyChat.call(ch.id, 'voice')} />
                    <Button label="Video" icon={Video} size="sm" variant="secondary" loading={familyChat.busy === `${ch.id}:video`} onPress={() => familyChat.call(ch.id, 'video')} />
                    <Button label="Sus juegos" icon={Gamepad2} size="sm" variant="sunshine" onPress={() => router.push({ pathname: '/app/parent/games', params: { childId: ch.id } })} />
                  </View>
                  {ch.lastLocation && (
                    <Button
                      label={`Ubicación · ${formatChatStamp(ch.lastLocation.updatedAt)}`}
                      icon={MapPin}
                      size="sm"
                      variant="secondary"
                      onPress={() => Linking.openURL(mapsUrl(ch.lastLocation!.lat, ch.lastLocation!.lng))}
                    />
                  )}
                </View>
              </Card>
            </Animated.View>
          ))}
        </View>
      )}

      <FamilyGroupCard />

      <SectionTitle title="Últimas alertas" action={<Button label="Ver todas" size="sm" variant="ghost" iconRight={ChevronRight} onPress={() => router.push('/app/parent/alerts')} />} />
      {alerts.isLoading ? (
        <SkeletonCard height={160} />
      ) : !alerts.data?.items.length ? (
        <Card>
          <Text muted center>
            🎉 Nada que revisar. ¡La pandilla se está portando bien!
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {alerts.data.items.map((a) => (
            <Card key={a.id} lift={2} onPress={() => (a.roomId ? router.push(`/app/parent/watch/${a.roomId}`) : router.push('/app/parent/alerts'))}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: a.severity === 'high' ? palette.danger : a.severity === 'medium' ? palette.tangerine : palette.sunshine, borderWidth: 2, borderColor: palette.ink }}>
                  <ShieldAlert size={22} color={palette.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyBold" numberOfLines={1}>
                    {CATEGORY_LABEL[a.category]} · {a.meta?.senderName ?? a.child.displayName}
                  </Text>
                  <Text variant="small" muted numberOfLines={1}>
                    “{a.excerpt}” {a.roomName ? `en ${a.roomName}` : ''}
                  </Text>
                </View>
                <Text variant="tiny" muted>
                  {formatDateTime(a.createdAt)}
                </Text>
              </View>
            </Card>
          ))}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        <Button label={`Amistades${pendingIncoming ? ` (${pendingIncoming})` : ''}`} icon={UsersRound} variant="secondary" onPress={() => router.push('/app/parent/friends')} />
        <Button label={`Compras${purchases.data?.length ? ` (${purchases.data.length})` : ''}`} icon={HandCoins} variant="secondary" onPress={() => router.push('/app/parent/purchases')} />
      </View>

      <ChildForm visible={form} onClose={() => setForm(false)} />
      <AppModal visible={coparent} onClose={() => setCoparent(false)} title="Acompañar a un peque" subtitle="Pide el código a otro adulto que ya acompaña al peque (Panel → peque → Perfil → Adultos que acompañan)." maxWidth={420}>
        <TextField label="Código de invitación" type="username" value={code} onChangeText={(t) => setCode(t.toUpperCase())} placeholder="ABCD-1234" maxLength={12} autoCapitalize="characters" />
        <Button
          label="Unirme"
          disabled={code.length < 4}
          onPress={async () => {
            try {
              await post('/v1/parent/coparent/accept', { code });
              await qc.invalidateQueries({ queryKey: ['parent'] });
              await qc.invalidateQueries({ queryKey: ['me'] });
              toast.success('¡Listo! Ahora también acompañas a este peque.');
              setCoparent(false);
              setCode('');
            } catch (e) {
              toast.error('Código no válido', errorMessage(e));
            }
          }}
        />
      </AppModal>
      {Platform.OS === 'web' && <View style={{ height: 8 }} />}
    </Screen>
  );
}
