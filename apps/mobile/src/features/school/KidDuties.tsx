/** "Mis deberes": upcoming tests and tasks from school, in kid language. Renders nothing when not linked. */
import { router, type Href } from 'expo-router';
import { BookOpen } from 'lucide-react-native';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, Card, SkeletonCard, Text } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { palette } from '@/theme/tokens';
import { useSchoolStatus } from './api';
import { dutyBadgeStyle } from './HomeworkGate';
import { dutyTitle, KIND_META, whenLabel } from './text';

export function KidDuties() {
  const isKid = useMe().data?.role === 'child';
  const st = useSchoolStatus(isKid);
  if (!isKid) return null;
  if (st.isLoading) return <SkeletonCard height={120} />;
  const s = st.data;
  if (!s?.linked) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="h2">Mis deberes 🎒</Text>
      {s.upcoming.length === 0 ? (
        <Card tint={palette.mint}>
          <Text variant="h3" color={palette.ink}>
            ¡No tienes pruebas ni tareas esta semana! 🎉
          </Text>
          <Text color={palette.ink2}>Igual un repasito nunca está de más.</Text>
        </Card>
      ) : (
        s.upcoming.map((d, i) => {
          const meta = KIND_META[d.kind];
          return (
            <Animated.View key={d.key} entering={FadeInDown.delay(i * 50).springify()}>
              <Card lift={3}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text style={{ fontSize: 30, lineHeight: 38 }}>{meta.emoji}</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyBold" numberOfLines={2}>
                      {dutyTitle(d)}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <View style={dutyBadgeStyle(meta.color)}>
                        <Text variant="tiny" color={palette.ink}>
                          {meta.label}
                        </Text>
                      </View>
                      <Text variant="small" muted>
                        {whenLabel(d.dueOn, s.today)}
                      </Text>
                      {d.answerToday === 'done' && <Text variant="small">✅ ¡Listo!</Text>}
                    </View>
                  </View>
                  {d.kind === 'test' && d.pandiSubject && (
                    <Button label="Repasar" icon={BookOpen} size="sm" variant="secondary" onPress={() => router.push(`/app/learn?subject=${d.pandiSubject}` as Href)} />
                  )}
                </View>
              </Card>
            </Animated.View>
          );
        })
      )}
    </View>
  );
}
