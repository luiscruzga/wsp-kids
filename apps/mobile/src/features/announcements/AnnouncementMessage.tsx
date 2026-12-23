/** A comunicado in the chat: yellow card with the text and/or the voice clip (to hear it again) and who heard it. */
import { Megaphone } from 'lucide-react-native';
import { View } from 'react-native';

import { Text } from '@/components/ui';
import type { Message } from '@/lib/api-types';
import { VoiceMessage } from '@/features/chat-extras/VoiceMessage';
import { palette, radius } from '@/theme/tokens';

export function AnnouncementMessage({ message: m, mine }: { message: Message; mine: boolean }) {
  const heard = m.meta?.heardBy?.length ?? 0;
  return (
    <View style={{ width: 260, maxWidth: '100%', gap: 8, padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, boxShadow: `3px 3px 0px ${palette.ink}` }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Megaphone size={20} color={palette.ink} />
        <Text variant="tiny" color={palette.ink}>
          COMUNICADO{m.sender && !mine ? ` DE ${m.sender.displayName.toUpperCase()}` : ''}
        </Text>
      </View>
      {!!m.body && (
        <Text variant="bodyBold" color={palette.ink}>
          {m.body}
        </Text>
      )}
      {!!m.meta?.mediaUrl && (
        <View style={{ borderRadius: radius.md, backgroundColor: palette.cream, borderWidth: 2, borderColor: palette.ink, padding: 4 }}>
          <VoiceMessage message={m} mine={false} />
        </View>
      )}
      {mine && !m.pending && (
        <Text variant="tiny" color={palette.ink}>
          {heard === 0 ? '🔊 Sonando en sus celulares…' : `👂 Lo ${heard === 1 ? 'escuchó 1 persona' : `escucharon ${heard} personas`}`}
        </Text>
      )}
    </View>
  );
}
