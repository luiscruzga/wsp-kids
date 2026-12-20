import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AvatarStack, Button, Card, Chip, EmptyState, Screen, SectionTitle, Segmented, SkeletonCard, Text } from '@/components/ui';
import { useChildren } from '@/hooks/queries';
import type { Subject } from '@/lib/api-types';
import { formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { isMissingEndpoint, useParentPacks } from '@/features/learn/api';
import { ChildStudyCard } from '@/features/learn/ChildStudyCard';
import { statusBadge } from '@/features/learn/parent/StatusBadge';
import { SubjectChips } from '@/features/learn/ui/PackCard';
import { subjectMeta } from '@/features/learn/subjects';

type Status = '' | 'draft' | 'published' | 'generating';

export default function ParentLearn() {
  const { theme } = useTheme();
  const children = useChildren();
  const [childId, setChildId] = useState('');
  const [subject, setSubject] = useState<Subject | ''>('');
  const [status, setStatus] = useState<Status>('');
  const [page, setPage] = useState(1);
  const list = useParentPacks({ childId, subject, status, page, pageSize: 20, sort: 'createdAt', order: 'desc' });
  const kids = children.data ?? [];
  const missing = list.isError && isMissingEndpoint(list.error);

  return (
    <Screen
      title="Aprendizaje"
      subtitle="Convierte el material del colegio en juegos para repasar"
      maxWidth={980}
      actions={<Button label="Nuevo material" icon={Plus} size="sm" onPress={() => router.push('/app/parent/learn/new')} />}
      refreshing={list.isRefetching}
      onRefresh={() => list.refetch()}
    >
      {kids.length > 0 && (
        <View style={{ gap: 10 }}>
          <SectionTitle title="Cómo van" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {kids.map((k) => (
              <View key={k.id} style={{ flexGrow: 1, flexBasis: 300 }}>
                <ChildStudyCard childId={k.id} childName={k.displayName} maxPacks={3} />
              </View>
            ))}
          </View>
        </View>
      )}

      <SectionTitle title="Material" subtitle="Revisa y publica los juegos antes de que tus peques los vean" />
      {kids.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="Todos" selected={!childId} onPress={() => (setChildId(''), setPage(1))} />
          {kids.map((k) => (
            <Chip key={k.id} label={k.displayName} selected={childId === k.id} onPress={() => (setChildId(k.id), setPage(1))} />
          ))}
        </ScrollView>
      )}
      <SubjectChips value={subject} onChange={(s) => (setSubject(s), setPage(1))} include={['matematicas', 'lenguaje', 'ingles', 'historia', 'ciencias', 'otro']} />
      <Segmented
        value={status || 'all'}
        onChange={(v) => (setStatus(v === 'all' ? '' : (v as Status)), setPage(1))}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'draft', label: 'Borradores' },
          { value: 'published', label: 'Publicados' },
          { value: 'generating', label: 'Creando' },
        ]}
      />

      {list.isLoading ? (
        <View style={{ gap: 12 }}>
          <SkeletonCard height={96} />
          <SkeletonCard height={96} />
        </View>
      ) : missing ? (
        <EmptyState emoji="🛠️" title="Muy pronto" message="Estamos preparando la creación de juegos con el material del colegio. Mientras tanto, tus peques pueden usar “Para practicar” en Aprender." />
      ) : list.isError ? (
        <EmptyState emoji="📶" title="No pudimos cargar el material" message="Revisa tu conexión e intenta de nuevo." action={<Button label="Reintentar" variant="secondary" onPress={() => list.refetch()} />} />
      ) : !list.data?.items.length ? (
        <EmptyState
          emoji="📸"
          title="Sube el primer material"
          message="Saca fotos a las páginas del libro, la guía o el cuaderno (o sube un libro de lectura) y Pandi creará trivias, aventuras y juegos para repasar."
          action={<Button label="Nuevo material" icon={Plus} onPress={() => router.push('/app/parent/learn/new')} />}
        />
      ) : (
        <View style={{ gap: 12, opacity: list.isFetching && !list.isRefetching ? 0.7 : 1 }}>
          {list.data.items.map((p, i) => {
            const meta = subjectMeta(p.subject);
            const assigned = kids.filter((k) => p.childIds.includes(k.id));
            return (
              <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 8) * 40)}>
                <Card lift={3} onPress={() => router.push({ pathname: '/app/parent/learn/[id]', params: { id: p.id } })} accessibilityLabel={`${p.title}, ${meta.label}`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <View style={{ width: 52, height: 52, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: p.theme?.color || meta.color, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 26, lineHeight: 32 }}>{p.theme?.emoji || meta.emoji}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
                      <Text variant="bodyBold" numberOfLines={2}>
                        {p.kind === 'book' ? '📖 ' : ''}
                        {p.title}
                      </Text>
                      <Text variant="small" muted>
                        {meta.label}
                        {p.grade ? ` · ${p.grade}` : ''} · {p.status === 'generating' ? 'creando…' : `${formatNumber(p.questionCount)} preguntas`} · {formatDate(p.createdAt)}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        {statusBadge(p.status)}
                        {!!assigned.length && <AvatarStack users={assigned} size={22} />}
                      </View>
                    </View>
                    <ChevronRight size={20} color={theme.colors.textMuted} />
                  </View>
                </Card>
              </Animated.View>
            );
          })}
          {list.data.totalPages > 1 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <Button label="Anterior" icon={ChevronLeft} size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
              <Text variant="small" muted>
                Página {page} de {list.data.totalPages}
              </Text>
              <Button label="Siguiente" iconRight={ChevronRight} size="sm" variant="secondary" disabled={page >= list.data.totalPages} onPress={() => setPage((p) => p + 1)} />
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}
