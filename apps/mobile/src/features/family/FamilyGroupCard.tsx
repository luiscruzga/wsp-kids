import { UsersRound } from 'lucide-react-native';
import { View } from 'react-native';

import { AvatarStack, Button, Card, Text } from '@/components/ui';
import { useFamily, useMe } from '@/hooks/queries';
import { palette } from '@/theme/tokens';
import { useFamilyChat } from './useFamilyChat';

/**
 * "Grupo familiar": one group with everyone in the family (kids who share an adult + all their adults).
 * Hidden while the family has fewer than 3 people (the one-on-one chat covers that).
 */
export function FamilyGroupCard() {
  const me = useMe();
  const family = useFamily(!!me.data);
  const familyChat = useFamilyChat();
  const info = family.data;
  if (!info || (!info.group && !info.canCreateGroup)) return null;
  const isKid = me.data?.role === 'child';
  const everyone = me.data ? [me.data, ...info.members] : info.members;
  return (
    <Card tint={palette.sunshine} lift={4}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200, gap: 6 }}>
          <Text variant="h3" color={palette.ink}>
            🏠 Grupo familiar
          </Text>
          <Text variant="small" color={palette.ink2}>
            {isKid ? 'Un chat con toda tu familia. ¡Solo ustedes!' : 'Un chat y videollamadas con toda la familia. Nadie de fuera puede entrar.'}
          </Text>
          <AvatarStack users={everyone} size={26} max={8} />
        </View>
        <Button label={info.group ? 'Abrir grupo' : 'Crear grupo'} icon={UsersRound} loading={familyChat.busy === 'group'} onPress={familyChat.group} />
      </View>
    </Card>
  );
}
