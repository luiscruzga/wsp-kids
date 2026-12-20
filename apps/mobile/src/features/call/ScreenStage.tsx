/**
 * "Stage" for screen shares: the shared screen is shown big (contain, never cropped), with a
 * label, a switcher when several kids share at once and an expand button (fills the whole screen,
 * landscape friendly). Works for kids and for hidden observers (parents) alike.
 */
import type { Participant, TrackPublication } from 'livekit-client';
import { Maximize2, Minimize2 } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { VideoTile } from './VideoTile';

export interface ScreenShareItem {
  participant: Participant;
  publication: TrackPublication;
  name: string;
}

export function ScreenStage({
  items,
  activeId,
  onSelect,
  expanded,
  onToggleExpand,
}: {
  items: ScreenShareItem[];
  activeId: string;
  onSelect: (id: string) => void;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const active = items.find((i) => i.participant.identity === activeId) ?? items[0];
  if (!active) return null;
  return (
    <Animated.View entering={FadeIn} style={{ flex: 1, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: palette.sky, borderWidth: 2, borderColor: palette.ink }}>
          <Text variant="small" color={palette.ink} numberOfLines={1}>
            📺 {active.name} está compartiendo su pantalla
          </Text>
        </View>
        {items.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
            {items.map((it) => {
              const sel = it.participant.identity === active.participant.identity;
              return (
                <Pressable
                  key={it.participant.identity}
                  onPress={() => onSelect(it.participant.identity)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: sel }}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: sel ? palette.sunshine : palette.night3, borderWidth: 2, borderColor: palette.ink }}
                >
                  <Text variant="tiny" color={sel ? palette.ink : palette.moon}>
                    {it.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
      <Pressable onPress={onToggleExpand} accessibilityRole="button" accessibilityLabel={expanded ? 'Achicar pantalla compartida' : 'Agrandar pantalla compartida'} style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 3, borderColor: palette.sky, backgroundColor: '#000' }}>
        <VideoTile participant={active.participant} publication={active.publication} fit="contain" style={{ width: '100%', height: '100%' }} />
        <View style={{ position: 'absolute', right: 8, bottom: 8, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: palette.ink }}>
          {expanded ? <Minimize2 size={18} color="#fff" /> : <Maximize2 size={18} color="#fff" />}
        </View>
      </Pressable>
    </Animated.View>
  );
}
