/**
 * With the app open (any screen: games, calls, other chats), plays the comunicados `/v1/sync` reports as unheard
 * and shows who is talking in a banner on top. The background task (lib/push.ts) covers the app closed.
 */
import { Megaphone, VolumeX } from 'lucide-react-native';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, Text } from '@/components/ui';
import { useMe, useSync } from '@/hooks/queries';
import { palette, radius } from '@/theme/tokens';
import { playAnnouncement, skipAnnouncement, useAnnouncementNow } from './player';

function Pulse() {
  const s = useSharedValue(1);
  useEffect(() => {
    s.set(withRepeat(withSequence(withTiming(1.18, { duration: 380 }), withTiming(1, { duration: 380 })), -1));
  }, [s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return (
    <Animated.View style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.cream, borderWidth: 2, borderColor: palette.ink }, style]}>
      <Megaphone size={22} color={palette.ink} />
    </Animated.View>
  );
}

export function AnnouncementCenter() {
  const me = useMe();
  const sync = useSync(!!me.data);
  const now = useAnnouncementNow();
  const insets = useSafeAreaInsets();
  const list = sync.data?.announcements;

  useEffect(() => {
    list?.forEach((a) => {
      if (a.sender?.id !== me.data?.id) playAnnouncement(a);
    });
  }, [list, me.data?.id]);

  if (!now) return null;
  return (
    <Animated.View
      entering={FadeInUp.duration(240)}
      exiting={FadeOutUp.duration(200)}
      accessibilityLiveRegion="assertive"
      style={{ position: 'absolute', top: insets.top + 8, left: 12, right: 12, alignItems: 'center', zIndex: 2000, elevation: 20 }}
    >
      <View style={{ width: '100%', maxWidth: 520, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, boxShadow: `4px 4px 0px ${palette.ink}` }}>
        <Pulse />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
            📢 Comunicado de {now.sender?.displayName ?? 'tu familia'}
          </Text>
          <Text variant="small" color={palette.ink} numberOfLines={2}>
            {now.body || (now.audioUrl ? '🎤 Escucha…' : now.roomName)}
          </Text>
        </View>
        {!!now.sender && <Avatar uri={now.sender.avatarUrl} name={now.sender.displayName} size={36} />}
        <Button label="Detener" icon={VolumeX} size="sm" variant="secondary" onPress={skipAnnouncement} />
      </View>
    </Animated.View>
  );
}
