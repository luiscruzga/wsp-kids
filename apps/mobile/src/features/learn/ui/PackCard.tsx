import { ScrollView, View } from 'react-native';

import { Card, Chip, Text } from '@/components/ui';
import type { StudyPackSummary, StudyProgress, Subject } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { SUBJECTS, subjectMeta } from '../subjects';
import { Stars } from './kit';

export function PackCard({ pack, progress, downloaded, width, onPress, badge }: { pack: StudyPackSummary; progress?: StudyProgress | null; downloaded?: boolean; width?: number; onPress?: () => void; badge?: string }) {
  const { theme } = useTheme();
  const meta = subjectMeta(pack.subject);
  const color = pack.theme?.color || meta.color;
  return (
    <Card padded={false} lift={3} onPress={onPress} accessibilityLabel={`${pack.title}, ${meta.label}${progress ? `, ${progress.stars} estrellas` : ''}`} style={{ width, overflow: 'hidden' }}>
      <View style={{ backgroundColor: color, borderBottomWidth: 2, borderColor: theme.colors.border, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopLeftRadius: radius.lg - 2, borderTopRightRadius: radius.lg - 2 }}>
        <Text style={{ fontSize: 34, lineHeight: 42 }}>{pack.theme?.emoji || meta.emoji}</Text>
        <Text variant="tiny" color={palette.ink} style={{ flex: 1 }} numberOfLines={2}>
          {(pack.theme?.world ?? meta.label).toUpperCase()}
        </Text>
        {downloaded && <Text accessibilityLabel="Descargado para jugar sin internet">📥</Text>}
      </View>
      <View style={{ padding: 12, gap: 6 }}>
        <Text variant="bodyBold" numberOfLines={2}>
          {pack.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text variant="small" muted>
            {meta.emoji} {meta.label}
            {pack.grade ? ` · ${pack.grade}` : ''}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <Stars value={progress?.stars ?? 0} size={16} />
          {badge ? (
            <Text variant="tiny" color={theme.colors.primary}>
              {badge}
            </Text>
          ) : progress?.plays ? (
            <Text variant="tiny" muted>
              {progress.plays} {progress.plays === 1 ? 'partida' : 'partidas'}
            </Text>
          ) : (
            <Text variant="tiny" color={theme.colors.primary}>
              ¡NUEVO!
            </Text>
          )}
        </View>
      </View>
    </Card>
  );
}

export function SubjectChips({ value, onChange, withAll = true, include }: { value: Subject | ''; onChange: (s: Subject | '') => void; withAll?: boolean; include?: Subject[] }) {
  const list = SUBJECTS.filter((s) => (include ? include.includes(s.id) : s.id !== 'otro'));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {withAll && <Chip label="✨ Todas" selected={value === ''} onPress={() => onChange('')} />}
      {list.map((s) => (
        <Chip key={s.id} label={`${s.emoji} ${s.label}`} color={value === s.id ? undefined : s.color} selected={value === s.id} onPress={() => onChange(s.id)} />
      ))}
    </ScrollView>
  );
}
