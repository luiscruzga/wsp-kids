import { Pressable, View } from 'react-native';

import { Card, Screen, SectionTitle, Text } from '@/components/ui';
import { MyFilters, useFilterStudio } from '@/features/call/filters/MyFilters';
import { PRESETS } from '@/features/call/filters/recipe';
import { palette, radius } from '@/theme/tokens';

/** "Mis filtros": the kid's video-call filters, gifts from friends and ready-made ideas to remix. */
export default function FiltersScreen() {
  const studio = useFilterStudio(true);
  return (
    <Screen title="Mis filtros 🎭" subtitle="Crea caras graciosas para tus videollamadas y regálalas a tus amigos." maxWidth={900}>
      <View style={{ gap: 20 }}>
        <Card>
          <View style={{ gap: 12 }}>
            <SectionTitle title="Mi colección" subtitle="Toca uno para editarlo. Los que tienen 🎁 te los regalaron." />
            <MyFilters />
          </View>
        </Card>
        <Card>
          <View style={{ gap: 12 }}>
            <SectionTitle title="Ideas para empezar" subtitle="Toca una y cámbiala a tu gusto." />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {PRESETS.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => studio.open(null, p.recipe)}
                  accessibilityRole="button"
                  accessibilityLabel={`Usar ${p.label} de base`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, boxShadow: pressed ? undefined : `2px 2px 0px ${palette.ink}` })}
                >
                  <Text style={{ fontSize: 18, lineHeight: 22 }}>{p.emoji}</Text>
                  <Text variant="small" color={palette.ink}>
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </Card>
      </View>
      {studio.element}
    </Screen>
  );
}
