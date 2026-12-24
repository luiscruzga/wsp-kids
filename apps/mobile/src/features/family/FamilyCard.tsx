import { MessageCircle, Phone, Video } from 'lucide-react-native';
import { View } from 'react-native';

import { Avatar, Card, IconButton, Text } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { palette } from '@/theme/tokens';
import { useFamilyChat } from './useFamilyChat';

/** With time up or the app paused, the kid can still write to or call their adults (family chats are always open). */
export function FamilyCard() {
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
