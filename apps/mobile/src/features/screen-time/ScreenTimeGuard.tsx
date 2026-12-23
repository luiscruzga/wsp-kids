/**
 * Daily screen-time limit for kids:
 * - Server counts usage (via /v1/sync); here we interpolate a local countdown between syncs.
 * - Friendly heads-up at 10, 5 and 1 minutes left, then a live countdown pill.
 * - When time is up, a full-screen panel covers the app (SOS always available) where the kid can ask
 *   for more time or do chores their parents assigned to earn minutes.
 */
import { router, usePathname } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Hourglass, MessageCircle, Phone, Video } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppModal, Avatar, Button, Card, IconButton, Text } from '@/components/ui';
import { useFamilyChat } from '@/features/family/useFamilyChat';
import { SosButton } from '@/features/SosButton';
import { useMe, useRooms, useSync } from '@/hooks/queries';
import { formatCountdown } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useScreenTime } from './api';
import { KidTaskList, RequestTimeCard } from './KidTime';

const WARN_AT = [10 * 60, 5 * 60, 60];

/** Seconds left right now (null = no limit), ticking locally between syncs. */
export function useRemainingSeconds(): number | null {
  const me = useMe();
  const sync = useSync(!!me.data);
  const limits = sync.data?.limits;
  const base = limits?.remainingSeconds ?? (limits && limits.limitMinutes > 0 ? (limits.limitMinutes + (limits.bonusMinutes ?? 0)) * 60 - limits.minutesToday * 60 : null);
  const at = sync.dataUpdatedAt;
  const [now, setNow] = useState(() => Date.now());
  const close = base != null && base < 15 * 60;
  useEffect(() => {
    if (base == null) return;
    const t = setInterval(() => setNow(Date.now()), close ? 1000 : 30_000);
    return () => clearInterval(t);
  }, [base, close]);
  if (base == null) return null;
  return Math.max(0, base - Math.max(0, (now - at) / 1000));
}

function Pill({ seconds, onPress }: { seconds: number; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  const urgent = seconds <= 60;
  useEffect(() => {
    if (reduced) return;
    pulse.value = withRepeat(withSequence(withTiming(urgent ? 1.08 : 1.03, { duration: 500 }), withTiming(1, { duration: 500 })), -1);
  }, [pulse, urgent, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  return (
    <Animated.View entering={FadeInDown} pointerEvents="box-none" style={[styles.pillWrap, { top: insets.top + 8 }]}>
      <Animated.View style={style}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`Te quedan ${formatCountdown(seconds)} de tiempo. Toca para pedir más.`}
          style={[styles.pill, { backgroundColor: urgent ? palette.danger : palette.sunshine, borderColor: palette.ink }]}
        >
          <Hourglass size={16} color={urgent ? '#fff' : palette.ink} />
          <Text variant="bodyBold" color={urgent ? '#fff' : palette.ink} style={{ fontVariant: ['tabular-nums'] }}>
            {formatCountdown(seconds)}
          </Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/** With time up, the kid can still write to or call their adults (family chats are always open). */
function FamilyCard() {
  const me = useMe();
  const familyChat = useFamilyChat();
  const adults = me.data?.parents ?? [];
  if (!adults.length) return null;
  return (
    <Card tint={palette.mint}>
      <View style={{ gap: 10 }}>
        <Text variant="h3" color={palette.ink}>
          Habla con tu familia 🏠
        </Text>
        {adults.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 140, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar uri={p.avatarUrl} name={p.displayName} size={40} />
              <Text variant="bodyBold" color={palette.ink} numberOfLines={1} style={{ flexShrink: 1 }}>
                {p.displayName}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <IconButton variant="secondary" label={`Chatear con ${p.displayName}`} icon={MessageCircle} onPress={() => familyChat.chat(p.id)} />
              <IconButton variant="secondary" label={`Llamar a ${p.displayName}`} icon={Phone} onPress={() => familyChat.call(p.id, 'voice')} />
              <IconButton variant="secondary" label={`Videollamada con ${p.displayName}`} icon={Video} onPress={() => familyChat.call(p.id, 'video')} />
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

function TimeUp() {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const st = useScreenTime(true);
  return (
    <Animated.View entering={FadeIn.duration(400)} style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, zIndex: 2000 }]}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32, paddingHorizontal: 18, gap: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <Animated.View entering={ZoomIn.springify().damping(12).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 76, lineHeight: 90 }}>😴</Text>
          <Text variant="h1" center>
            ¡Se acabó el tiempo de hoy!
          </Text>
          <Text muted center>
            Lo pasaste genial. Ahora toca descansar los ojos, jugar afuera o ayudar en casa. Si necesitas más, pídeselo a tus papás.
          </Text>
        </Animated.View>
        <FamilyCard />
        <RequestTimeCard status={st.data} />
        <Text variant="h3">Misiones para ganar tiempo ⭐</Text>
        <KidTaskList tasks={st.data?.tasks ?? []} />
        <View style={{ alignItems: 'center', gap: 6, paddingTop: 8 }}>
          <Text variant="small" muted>
            ¿Necesitas ayuda? Este botón siempre funciona:
          </Text>
          <SosButton />
        </View>
      </ScrollView>
    </Animated.View>
  );
}

export function ScreenTimeGuard() {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const remaining = useRemainingSeconds();
  const path = usePathname();
  const rooms = useRooms();
  // a family chat or call stays usable when time is up
  const roomId = /^\/app\/(chats|call)\/([^/]+)/.exec(path)?.[2];
  const inFamily = !!roomId && !!rooms.data?.some((r) => r.id === roomId && r.family);
  const [warn, setWarn] = useState<number | null>(null);
  const shown = useRef(new Set<number>());
  const prev = useRef<number | null>(null);

  useEffect(() => {
    if (!isKid || remaining == null) return;
    // more time was granted: allow the warnings again
    if (prev.current != null && remaining > prev.current + 30) shown.current.clear();
    prev.current = remaining;
    const hit = WARN_AT.find((t) => remaining <= t && remaining > 0 && !shown.current.has(t));
    if (hit != null) {
      WARN_AT.filter((t) => t >= hit).forEach((t) => shown.current.add(t));
      setWarn(hit);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  }, [isKid, remaining]);

  if (!isKid || remaining == null) return null;
  if (remaining <= 0) return inFamily ? null : <TimeUp />;

  return (
    <>
      {remaining <= 5 * 60 && <Pill seconds={remaining} onPress={() => setWarn(remaining)} />}
      <AppModal visible={warn != null} onClose={() => setWarn(null)} title={warn != null && warn <= 60 ? '¡Último minuto! ⏰' : `Te quedan ${Math.ceil(remaining / 60)} minutos ⏳`} maxWidth={440}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: 56, lineHeight: 66, fontFamily: 'BricolageGrotesque_800ExtraBold', fontVariant: ['tabular-nums'] }}>{formatCountdown(remaining)}</Text>
          <Text muted center>
            Ve despidiéndote de tus amigos y guardando tu partida. Si necesitas un ratito más, pídelo.
          </Text>
        </View>
        <Button label="Pedir más tiempo" icon={Hourglass} variant="sunshine" onPress={() => (setWarn(null), router.push('/app/time'))} />
        <Button label="¡Entendido!" variant="ghost" onPress={() => setWarn(null)} />
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 950 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radius.pill, borderWidth: 2, boxShadow: `3px 3px 0px ${palette.ink}` },
});
