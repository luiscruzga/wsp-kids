/**
 * App-wide side effects for signed-in users:
 * - registers native/web push (parents get alerts in the background)
 * - kids with "share location" report their position on open (foreground only)
 * - incoming call ringer (from /v1/sync)
 * - comunicados from the family, played out loud (from /v1/sync; closed app: lib/push.ts)
 * - Android APK auto-update prompt (GitHub Releases)
 * - "Compartir con Pandi" from the Android share sheet (screenshots from Roblox, etc.)
 */
import { router, usePathname } from 'expo-router';
import { Phone, PhoneOff, Video } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { AppModal, Avatar, Button, Text, useToast } from '@/components/ui';
import { useForegroundInterval, useMe, useSync } from '@/hooks/queries';
import { listenNotificationTaps, notificationPermission, registerPush, setCurrentPath } from '@/lib/push';
import { reportLocation } from '@/lib/location';
import { prefs } from '@/lib/storage';
import { setPendingLink, setPendingShare } from '@/features/share-store';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { UpdatePrompt } from './UpdatePrompt';
import { AnnouncementCenter } from './announcements/AnnouncementCenter';
import { ShareIntentBridge } from './share-intent';
import { isPlayBuild } from '@/lib/distribution';

function Ringer() {
  const me = useMe();
  const sync = useSync(!!me.data);
  const path = usePathname();
  const { theme } = useTheme();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const call = sync.data?.incomingCalls.find((c) => !dismissed.includes(c.id) && c.startedBy.id !== me.data?.id);
  const inCall = path.startsWith('/app/call/');
  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = withRepeat(withSequence(withTiming(1.12, { duration: 420 }), withTiming(1, { duration: 420 })), -1);
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  // kids and adults (family chats with their kids) both get the ringing dialog
  if (!call || inCall) return null;
  return (
    <AppModal visible onClose={() => setDismissed((d) => [...d, call.id])} variant="dialog" maxWidth={380} dismissable={false} scroll={false}>
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 16 }}>
        <Animated.View style={[{ padding: 8, borderRadius: radius.xl, backgroundColor: theme.colors.success, borderWidth: 2, borderColor: theme.colors.border }, ring]}>
          <Avatar uri={call.startedBy.avatarUrl} name={call.startedBy.displayName} size={88} />
        </Animated.View>
        <Text variant="h2" center>
          {call.startedBy.displayName}
        </Text>
        <Text muted center>
          {call.kind === 'video' ? 'Videollamada' : 'Llamada'} en {call.roomName}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12, alignSelf: 'stretch' }}>
          <Button label="Rechazar" icon={PhoneOff} variant="danger" style={{ flex: 1 }} onPress={() => setDismissed((d) => [...d, call.id])} />
          <Button
            label="Contestar"
            icon={call.kind === 'video' ? Video : Phone}
            variant="mint"
            style={{ flex: 1 }}
            onPress={() => {
              setDismissed((d) => [...d, call.id]);
              router.push({ pathname: '/app/call/[id]', params: { id: call.roomId, callId: call.id, kind: call.kind } });
            }}
          />
        </View>
      </View>
    </AppModal>
  );
}

export function GlobalEffects() {
  const me = useMe();
  const toast = useToast();
  const asked = useRef(false);
  const role = me.data?.role;
  const shareLocation = !!me.data?.settings?.shareLocation;

  const path = usePathname();
  useEffect(() => setCurrentPath(path), [path]);
  useEffect(() => listenNotificationTaps(), []);

  useEffect(() => {
    if (!me.data || asked.current) return;
    asked.current = true;
    (async () => {
      const perm = await notificationPermission();
      if (perm === 'granted') return registerPush();
      // Native: ask once right away. Web: browsers require a click → profile/dashboard banner.
      if (Platform.OS !== 'web' && (await prefs.get('pushAsked')) !== '1') {
        await prefs.set('pushAsked', '1');
        const ok = await registerPush();
        if (!ok && role === 'parent') toast.show({ title: 'Activa las notificaciones', message: 'Así te avisamos al instante si pasa algo en los chats.', tone: 'warning' });
      }
    })();
  }, [me.data, role, toast]);

  useEffect(() => {
    if (role === 'child' && shareLocation) reportLocation();
  }, [role, shareLocation]);
  useForegroundInterval(() => reportLocation(), 10 * 60_000, role === 'child' && shareLocation);

  return (
    <>
      <Ringer />
      <AnnouncementCenter />
      {Platform.OS === 'android' && !isPlayBuild && <UpdatePrompt />}
      {Platform.OS === 'android' && (
        <ShareIntentBridge
          onImage={(uri) => {
            setPendingShare(uri);
            router.push('/app/quick-share');
          }}
          onLink={(url) => {
            setPendingLink(url);
            router.push({ pathname: '/app/share-link', params: { t: String(Date.now()) } });
          }}
        />
      )}
    </>
  );
}
