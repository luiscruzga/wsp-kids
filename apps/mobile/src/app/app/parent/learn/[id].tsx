import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, EyeOff, Pencil, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Avatar, Badge, Button, Card, EmptyState, IconButton, Screen, SectionTitle, SkeletonCard, Text, TextField, useDialog, useToast } from '@/components/ui';
import { useChildren } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { StudyPack, StudyQuestion, StudyVocab } from '@/lib/api-types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { deletePack, isMissingEndpoint, learnKeys, regeneratePack, updatePack, useChildStudy, useParentPack } from '@/features/learn/api';
import { availableGames, GAMES } from '@/features/learn/games';
import { Generating } from '@/features/learn/parent/Generating';
import { QuestionEditor, TYPE_LABEL, validateQuestion } from '@/features/learn/parent/QuestionEditor';
import { statusBadge } from '@/features/learn/parent/StatusBadge';
import { subjectMeta } from '@/features/learn/subjects';
import { Stars } from '@/features/learn/ui/kit';

const TYPE_ORDER: StudyQuestion['type'][] = ['mc', 'tf', 'fill', 'order', 'match'];

function answerText(q: StudyQuestion): string {
  switch (q.type) {
    case 'mc':
      return typeof q.answer === 'number' ? (q.options?.[q.answer] ?? '—') : '—';
    case 'tf':
      return q.answer === true ? 'Verdadero' : q.answer === false ? 'Falso' : '—';
    case 'fill':
      return Array.isArray(q.answer) ? q.answer.join(' / ') : '—';
    case 'order':
      return (q.options ?? []).join(' → ');
    case 'match':
      return (q.pairs ?? []).map((p) => `${p.a} = ${p.b}`).join(' · ');
  }
}

function KidProgress({ childId, name, avatarUrl, packId }: { childId: string; name: string; avatarUrl: string | null; packId: string }) {
  const q = useChildStudy(childId);
  const p = q.data?.packs.find((x) => x.id === packId)?.progress;
  if (q.isError && isMissingEndpoint(q.error)) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Avatar uri={avatarUrl} name={name} size={36} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyBold">{name}</Text>
        <Text variant="small" muted>
          {q.isLoading ? 'Cargando…' : p?.plays ? `${p.plays} ${p.plays === 1 ? 'partida' : 'partidas'} · mejor ${formatNumber(p.bestScore)} pts${p.lastPlayedAt ? ` · ${formatDateTime(p.lastPlayedAt)}` : ''}` : 'Aún no juega'}
        </Text>
      </View>
      <Stars value={p?.stars ?? 0} size={16} />
    </View>
  );
}

export default function ReviewPack() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const packId = String(id ?? '');
  const { theme } = useTheme();
  const toast = useToast();
  const dialog = useDialog();
  const qc = useQueryClient();
  const q = useParentPack(packId);
  const children = useChildren();
  const kids = children.data ?? [];
  const pack = q.data;

  const [title, setTitle] = useState('');
  const [childIds, setChildIds] = useState<string[]>([]);
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [vocab, setVocab] = useState<StudyVocab[]>([]);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<StudyQuestion | null>(null);
  const [saving, setSaving] = useState<'draft' | 'publish' | 'unpublish' | null>(null);
  const [regen, setRegen] = useState(false);
  const [focus, setFocus] = useState('');

  // load server state into the editor (unless there are unsaved edits)
  useEffect(() => {
    if (!pack || dirty) return;
    setTitle(pack.title);
    setChildIds(pack.childIds);
    setQuestions(pack.questions);
    setVocab(pack.vocabulary);
  }, [pack, dirty]);

  const grouped = useMemo(() => TYPE_ORDER.map((t) => ({ t, items: questions.filter((x) => x.type === t) })).filter((g) => g.items.length), [questions]);
  const invalid = questions.filter((x) => validateQuestion(x));
  const games = useMemo(() => (pack ? availableGames({ questions, vocabulary: vocab, kind: pack.kind }) : []), [pack, questions, vocab]);
  const names = kids.filter((k) => childIds.includes(k.id)).map((k) => k.displayName.split(' ')[0]);

  const refresh = (p: StudyPack) => {
    qc.setQueryData(learnKeys.parentPack(p.id), p);
    qc.invalidateQueries({ queryKey: ['learn', 'parent', 'packs'] });
  };

  const save = async (mode: 'draft' | 'publish' | 'unpublish') => {
    if (!pack) return;
    if (mode === 'publish') {
      if (!childIds.length) return toast.error('Elige al menos un peque', 'Así sabremos para quién publicarlo.');
      if (questions.length < 4) return toast.error('Faltan preguntas', 'Deja al menos 4 preguntas para que los juegos funcionen bien.');
      if (invalid.length) return toast.error('Revisa las preguntas marcadas', `${invalid.length} tienen datos incompletos.`);
    }
    setSaving(mode);
    const body = {
      title: title.trim() || pack.title,
      childIds,
      questions,
      vocabulary: vocab.filter((v) => v.term.trim() && v.meaning.trim()),
      ...(mode === 'publish' ? { status: 'published' as const } : mode === 'unpublish' ? { status: 'draft' as const } : {}),
    };
    const done = mode === 'publish' ? `¡Publicado para ${names.join(' y ')}! 🎉` : mode === 'unpublish' ? 'Vuelto a borrador' : 'Cambios guardados';
    try {
      const p = await updatePack(pack.id, body);
      setDirty(false);
      refresh(p);
      toast.success(done);
    } catch (e) {
      toast.error('No se pudo guardar', errorMessage(e));
    }
    setSaving(null);
  };

  const doRegen = async () => {
    if (!pack) return;
    setRegen(false);
    const nextFocus = focus.trim() || undefined;
    try {
      const p = await regeneratePack(pack.id, nextFocus);
      setDirty(false);
      refresh(p);
      toast.success('Creando de nuevo ✨');
    } catch (e) {
      toast.error('No se pudo regenerar', errorMessage(e));
    }
  };

  const remove = async () => {
    if (!pack) return;
    if (!(await dialog.confirm({ title: '¿Eliminar este material?', message: 'Tus peques dejarán de verlo y se borrará su progreso en estos juegos.', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await deletePack(pack.id);
      qc.invalidateQueries({ queryKey: ['learn', 'parent'] });
      toast.success('Material eliminado');
      router.replace('/app/parent/learn');
    } catch (e) {
      toast.error('No se pudo eliminar', errorMessage(e));
    }
  };

  const edit = (fn: () => void) => {
    fn();
    setDirty(true);
  };

  if (q.isLoading) {
    return (
      <Screen back="/app/parent/learn" title="Material" maxWidth={900}>
        <SkeletonCard height={140} />
        <SkeletonCard height={300} />
      </Screen>
    );
  }
  if (!pack) {
    return (
      <Screen back="/app/parent/learn" title="Material" maxWidth={900}>
        <EmptyState emoji="🔎" title="No encontramos este material" message={q.error ? errorMessage(q.error) : undefined} />
      </Screen>
    );
  }

  const meta = subjectMeta(pack.subject);
  const regenModal = (
    <AppModal visible={regen} onClose={() => setRegen(false)} title="Crear de nuevo" subtitle="Se reemplazarán las preguntas actuales (también tus ediciones)." maxWidth={460}>
      <TextField label="¿En qué enfocarse? (opcional)" placeholder="Ej: más preguntas de fracciones, más fáciles" value={focus} onChangeText={setFocus} maxLength={300} />
      <Button label="Crear de nuevo" icon={RefreshCw} onPress={doRegen} />
    </AppModal>
  );

  if (pack.status === 'generating' || pack.status === 'failed') {
    return (
      <Screen back="/app/parent/learn" title={pack.title} subtitle={`${meta.emoji} ${meta.label}${pack.grade ? ` · ${pack.grade}` : ''}`} maxWidth={760}>
        {pack.status === 'generating' ? (
          <Generating since={pack.updatedAt || pack.createdAt} />
        ) : (
          <Card lift={3} tint={theme.colors.notice}>
            <View style={{ gap: 8 }}>
              <Text variant="h3">No pudimos crear los juegos</Text>
              <Text>{pack.error || 'Puede que las fotos no se lean bien. Prueba con fotos más nítidas o con otro enfoque.'}</Text>
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <Button label="Intentar de nuevo" icon={RefreshCw} onPress={() => setRegen(true)} />
                <Button label="Eliminar" icon={Trash2} variant="ghost" onPress={remove} />
              </View>
            </View>
          </Card>
        )}
        {regenModal}
      </Screen>
    );
  }

  return (
    <Screen
      back="/app/parent/learn"
      title={pack.title}
      subtitle={`${meta.emoji} ${meta.label}${pack.grade ? ` · ${pack.grade}` : ''} · ${pack.kind === 'book' ? 'Libro de lectura' : 'Material del colegio'}`}
      maxWidth={900}
      actions={
        <>
          {statusBadge(pack.status)}
          <IconButton icon={RefreshCw} label="Crear de nuevo" size={40} onPress={() => setRegen(true)} />
          <IconButton icon={Trash2} label="Eliminar" size={40} onPress={remove} color={palette.danger} />
        </>
      }
    >
      <Card lift={3}>
        <View style={{ gap: 12 }}>
          <TextField label="Nombre" value={title} onChangeText={(t) => edit(() => setTitle(t))} maxLength={120} />
          <Text variant="small">Para</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {kids.map((k) => {
              const on = childIds.includes(k.id);
              return (
                <Pressable key={k.id} onPress={() => edit(() => setChildIds(on ? childIds.filter((x) => x !== k.id) : [...childIds, k.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={k.displayName}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, paddingLeft: 4, paddingRight: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: on ? palette.mint : theme.colors.surface }}>
                    <Avatar uri={k.avatarUrl} name={k.displayName} size={28} />
                    <Text variant="small" color={on ? palette.ink : undefined}>
                      {k.displayName}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {!!pack.summary && (
            <View style={{ gap: 4 }}>
              <Text variant="small">Resumen</Text>
              <Text muted numberOfLines={pack.kind === 'book' ? 6 : undefined}>
                {pack.summary}
              </Text>
            </View>
          )}
          <Text variant="small" muted>
            Juegos disponibles: {games.map((g) => `${GAMES[g].emoji} ${GAMES[g].title}`).join(' · ') || 'ninguno todavía'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {pack.status === 'draft' ? (
              <Button label={`Publicar para ${names.join(' y ') || '…'}`} icon={Send} variant="mint" loading={saving === 'publish'} onPress={() => save('publish')} />
            ) : (
              <Button label="Volver a borrador" icon={EyeOff} variant="secondary" loading={saving === 'unpublish'} onPress={() => save('unpublish')} />
            )}
            <Button label={pack.status === 'draft' ? 'Guardar borrador' : 'Guardar cambios'} icon={Save} variant="secondary" disabled={!dirty} loading={saving === 'draft'} onPress={() => save('draft')} />
          </View>
          {dirty && (
            <Text variant="tiny" color={theme.colors.primary}>
              Tienes cambios sin guardar
            </Text>
          )}
        </View>
      </Card>

      {pack.status === 'published' && !!childIds.length && (
        <Card lift={2}>
          <View style={{ gap: 10 }}>
            <Text variant="h3">Cómo les va</Text>
            {kids
              .filter((k) => childIds.includes(k.id))
              .map((k) => (
                <KidProgress key={k.id} childId={k.id} name={k.displayName} avatarUrl={k.avatarUrl} packId={pack.id} />
              ))}
          </View>
        </Card>
      )}

      <SectionTitle title={`Palabras (${vocab.length})`} subtitle="Se usan en Memorice, Tarjetas y Salva el globo" action={<Button label="Agregar" icon={Plus} size="sm" variant="secondary" onPress={() => edit(() => setVocab([...vocab, { term: '', meaning: '', example: null }]))} />} />
      {!vocab.length ? (
        <Text muted>Sin palabras. Puedes agregar algunas para más juegos.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {vocab.map((v, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <View style={{ flexBasis: 160, flexGrow: 1 }}>
                <TextField placeholder="Palabra" value={v.term} onChangeText={(t) => edit(() => setVocab(vocab.map((x, k) => (k === i ? { ...x, term: t } : x))))} maxLength={60} />
              </View>
              <View style={{ flexBasis: 240, flexGrow: 2 }}>
                <TextField placeholder="Significado" value={v.meaning} onChangeText={(t) => edit(() => setVocab(vocab.map((x, k) => (k === i ? { ...x, meaning: t } : x))))} maxLength={200} />
              </View>
              <IconButton icon={Trash2} label="Quitar palabra" size={44} variant="ghost" onPress={() => edit(() => setVocab(vocab.filter((_, k) => k !== i)))} />
            </View>
          ))}
        </View>
      )}

      <SectionTitle title={`Preguntas (${questions.length})`} subtitle="Revisa que las respuestas estén correctas antes de publicar" />
      {!questions.length && <EmptyState emoji="❓" title="Sin preguntas" message="Prueba “Crear de nuevo” con otro enfoque." />}
      {grouped.map(({ t, items }) => (
        <View key={t} style={{ gap: 8 }}>
          <Text variant="h3">
            {TYPE_LABEL[t]} ({items.length})
          </Text>
          {items.map((item) => {
            const err = validateQuestion(item);
            return (
              <Card key={item.id} lift={2} tint={err ? theme.colors.notice : undefined}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text variant="bodyBold">{item.prompt}</Text>
                    {item.type === 'mc' && (
                      <View style={{ gap: 2 }}>
                        {(item.options ?? []).map((o, k) => (
                          <Text key={k} variant="small" color={k === item.answer ? theme.colors.success : theme.colors.textMuted}>
                            {k === item.answer ? '✓ ' : '· '}
                            {o}
                          </Text>
                        ))}
                      </View>
                    )}
                    {item.type !== 'mc' && (
                      <Text variant="small" color={theme.colors.success}>
                        ✓ {answerText(item)}
                      </Text>
                    )}
                    {!!item.explanation && (
                      <Text variant="tiny" muted>
                        💡 {item.explanation}
                      </Text>
                    )}
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {!!item.topic && <Badge label={item.topic} />}
                      <Badge label={item.difficulty === 1 ? 'Fácil' : item.difficulty === 2 ? 'Media' : 'Difícil'} tone="info" />
                      {err && <Badge label={err} tone="warning" />}
                    </View>
                  </View>
                  <IconButton icon={Pencil} label="Editar pregunta" size={38} onPress={() => setEditing(item)} />
                  <IconButton
                    icon={Trash2}
                    label="Borrar pregunta"
                    size={38}
                    color={palette.danger}
                    onPress={async () => {
                      if (await dialog.confirm({ title: '¿Borrar esta pregunta?', confirmLabel: 'Borrar', tone: 'danger' })) edit(() => setQuestions(questions.filter((x) => x.id !== item.id)));
                    }}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      ))}

      {dirty && <Button label="Guardar cambios" icon={Check} onPress={() => save('draft')} loading={saving === 'draft'} />}

      <QuestionEditor
        question={editing}
        onClose={() => setEditing(null)}
        onSave={(nq) => {
          edit(() => setQuestions(questions.map((x) => (x.id === nq.id ? nq : x))));
          setEditing(null);
        }}
      />
      {regenModal}
    </Screen>
  );
}
