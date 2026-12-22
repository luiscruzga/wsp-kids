import { router } from 'expo-router';
import { ArrowLeft, ArrowRight, Camera, ChevronLeft, ChevronRight, FileText, ImagePlus, RotateCcw, ShieldCheck, Sparkles, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { Avatar, Button, Card, Chip, EmptyState, Screen, Select, SkeletonCard, Text, TextField, useToast } from '@/components/ui';
import { useChildren } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { Subject } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { createPack } from '@/features/learn/api';
import { base64Bytes, canPickPdf, MAX_BYTES, MAX_PAGES, pickPdfs, pickPhotos, takePhoto, uploadPage, type LocalPage } from '@/features/learn/parent/upload';
import { PARENT_GRADES, SUBJECTS } from '@/features/learn/subjects';
import { SubjectChips } from '@/features/learn/ui/PackCard';

type Kind = 'material' | 'book';
const STEPS = ['Para quién', 'Tipo', 'Contenido', 'Crear'];
const MAX_TEXT = 20000;

function Stepper({ step }: { step: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Paso ${step + 1} de ${STEPS.length}: ${STEPS[step]}`}>
      {STEPS.map((s, i) => (
        <View key={s} style={{ flex: 1, gap: 4 }}>
          <View style={{ height: 8, borderRadius: 4, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: i <= step ? palette.tangerine : theme.colors.surfaceAlt }} />
          <Text variant="tiny" muted={i !== step} numberOfLines={1}>
            {i + 1}. {s}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function NewStudyPack() {
  const { theme } = useTheme();
  const toast = useToast();
  const children = useChildren();
  const kids = children.data ?? [];
  const [step, setStep] = useState(0);
  const [childIds, setChildIds] = useState<string[] | null>(null);
  const [subject, setSubject] = useState<Subject | ''>('');
  const [grade, setGrade] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  const [focus, setFocus] = useState('');
  const [pages, setPages] = useState<LocalPage[]>([]);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'photos' | 'text'>('photos');
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);

  const selected = childIds ?? (kids.length === 1 ? [kids[0]!.id] : []);
  const names = kids.filter((k) => selected.includes(k.id)).map((k) => k.displayName.split(' ')[0]);

  const startUpload = (list: LocalPage[]) => {
    for (const p of list) {
      uploadPage(p)
        .then((id) => setPages((cur) => cur.map((x) => (x.key === p.key ? { ...x, mediaId: id, status: 'done' } : x))))
        .catch((e) => {
          setPages((cur) => cur.map((x) => (x.key === p.key ? { ...x, status: 'error' } : x)));
          toast.error('No se pudo subir una página', errorMessage(e));
        });
    }
  };
  const add = async (fn: () => Promise<LocalPage[]>) => {
    setAdding(true);
    const r = await fn().then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    setAdding(false);
    if (!r.ok) {
      toast.error('No pudimos abrir las fotos', errorMessage(r.e));
      return;
    }
    const list = r.v.filter((p) => {
      if (base64Bytes(p.base64) > MAX_BYTES) {
        toast.error('Archivo muy grande', `${p.name} pesa más de 4 MB.`);
        return false;
      }
      return true;
    });
    if (!list.length) return;
    setPages((cur) => [...cur, ...list].slice(0, MAX_PAGES));
    startUpload(list);
  };
  const remaining = MAX_PAGES - pages.length;
  const move = (i: number, d: -1 | 1) =>
    setPages((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = cur.slice();
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const retry = (p: LocalPage) => {
    setPages((cur) => cur.map((x) => (x.key === p.key ? { ...x, status: 'uploading' } : x)));
    startUpload([p]);
  };

  const uploading = pages.some((p) => p.status === 'uploading');
  const ready = pages.filter((p) => p.status === 'done' && p.mediaId);
  const hasContent = mode === 'text' ? text.trim().length >= 200 : ready.length > 0;
  const canNext = [selected.length > 0 && !!subject, !!kind, hasContent && !uploading, true][step]!;
  const subjectLabel = SUBJECTS.find((s) => s.id === subject)?.label ?? '';
  const finalTitle = title.trim() || (kind === 'book' ? 'Libro de lectura' : `${subjectLabel}${grade ? ` ${grade}` : ''}`);

  const create = async () => {
    if (!kind || !subject) return;
    setCreating(true);
    const body = {
      title: finalTitle.slice(0, 120),
      subject,
      grade: grade || undefined,
      kind,
      childIds: selected,
      mediaIds: mode === 'photos' ? ready.map((p) => p.mediaId!) : [],
      text: mode === 'text' ? text.trim().slice(0, MAX_TEXT) : undefined,
      focus: focus.trim() ? focus.trim().slice(0, 300) : undefined,
    };
    try {
      const pack = await createPack(body);
      toast.success('¡Manos a la obra! ✨', 'Estamos creando los juegos.');
      router.replace({ pathname: '/app/parent/learn/[id]', params: { id: pack.id } });
    } catch (e) {
      toast.error('No pudimos empezar', errorMessage(e));
      setCreating(false);
    }
  };

  if (children.isLoading) {
    return (
      <Screen back="/app/parent/learn" title="Nuevo material" maxWidth={760}>
        <SkeletonCard />
      </Screen>
    );
  }

  return (
    <Screen back="/app/parent/learn" title="Nuevo material" subtitle="Pandi lo convierte en juegos para repasar" maxWidth={760}>
      <Stepper step={step} />

      {step === 0 && (
        <Animated.View entering={FadeIn} style={{ gap: 16 }}>
          <Text variant="h3">¿Para quién es?</Text>
          {!kids.length ? (
            <EmptyState emoji="👧" title="Primero agrega a tu peque" message="Desde el panel familiar puedes crear su cuenta." />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {kids.map((k) => {
                const on = selected.includes(k.id);
                return (
                  <Pressable key={k.id} onPress={() => setChildIds(on ? selected.filter((x) => x !== k.id) : [...selected, k.id])} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={k.displayName}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 6, paddingRight: 14, borderRadius: radius.pill, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: on ? palette.mint : theme.colors.surface }}>
                      <Avatar uri={k.avatarUrl} name={k.displayName} size={32} />
                      <Text variant="bodyBold" color={on ? palette.ink : undefined}>
                        {k.displayName}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Text variant="h3">Materia</Text>
          <SubjectChips value={subject} onChange={setSubject} withAll={false} include={['matematicas', 'lenguaje', 'ingles', 'historia', 'ciencias', 'otro']} />
          <Select label="Curso (opcional)" value={grade} onChange={setGrade} placeholder="Sin indicar" options={PARENT_GRADES.map((g) => ({ value: g, label: g }))} />
          <TextField label="Nombre del material (opcional)" placeholder="Ej: Fracciones, Unidad 3 · La Colonia · El Principito" value={title} onChangeText={setTitle} maxLength={120} />
        </Animated.View>
      )}

      {step === 1 && (
        <Animated.View entering={FadeIn} style={{ gap: 14 }}>
          <Text variant="h3">¿Qué vas a subir?</Text>
          {(
            [
              { k: 'material' as Kind, emoji: '📚', title: 'Material del colegio', text: 'Fotos de páginas del libro, apuntes del cuaderno o guías. Se crean trivias, aventuras, memorice y más.', color: palette.sky },
              { k: 'book' as Kind, emoji: '📖', title: 'Libro de lectura', text: 'Fotos de capítulos, un PDF o el texto. Se crea una trivia del libro y el juego “Detective del libro”.', color: palette.bubblegum },
            ]
          ).map((o) => (
            <Card key={o.k} lift={kind === o.k ? 0 : 3} tint={kind === o.k ? o.color : undefined} onPress={() => setKind(o.k)} accessibilityLabel={o.title}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Text style={{ fontSize: 40, lineHeight: 48 }}>{o.emoji}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="h3" color={kind === o.k ? palette.ink : undefined}>
                    {o.title}
                  </Text>
                  <Text variant="small" color={kind === o.k ? palette.ink : theme.colors.textMuted}>
                    {o.text}
                  </Text>
                </View>
              </View>
            </Card>
          ))}
          <TextField
            label="¿En qué enfocarse? (opcional)"
            placeholder={kind === 'book' ? 'Ej: capítulos 1 al 3, los personajes principales' : 'Ej: fracciones y decimales, la prueba del viernes'}
            value={focus}
            onChangeText={setFocus}
            maxLength={300}
            hint={`${focus.length}/300`}
          />
        </Animated.View>
      )}

      {step === 2 && (
        <Animated.View entering={FadeIn} style={{ gap: 14 }}>
          {kind === 'book' && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label="📸 Fotos o PDF" selected={mode === 'photos'} onPress={() => setMode('photos')} />
              <Chip label="📝 Pegar texto" selected={mode === 'text'} onPress={() => setMode('text')} />
            </View>
          )}
          {mode === 'text' && kind === 'book' ? (
            <TextField label="Texto del libro o capítulo" multiline value={text} onChangeText={(t) => setText(t.slice(0, MAX_TEXT))} placeholder="Pega aquí el texto…" inputStyle={{ minHeight: 220, textAlignVertical: 'top' }} hint={`${formatNumber(text.length)}/${formatNumber(MAX_TEXT)} caracteres (mínimo 200)`} />
          ) : (
            <>
              <Text variant="h3">
                Sube las páginas ({pages.length}/{MAX_PAGES})
              </Text>
              <Text variant="small" muted>
                Fotos nítidas, con buena luz y la página completa. Puedes reordenarlas: el orden ayuda a entender el contenido.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <Button label="Tomar foto" icon={Camera} variant="secondary" size="sm" disabled={remaining <= 0 || adding} onPress={() => add(async () => ((p) => (p ? [p] : []))(await takePhoto()))} />
                <Button label="Elegir fotos" icon={ImagePlus} variant="secondary" size="sm" disabled={remaining <= 0 || adding} onPress={() => add(() => pickPhotos(remaining))} />
                {canPickPdf && (
                  <Button
                    label="Subir PDF"
                    icon={FileText}
                    variant="secondary"
                    size="sm"
                    disabled={remaining <= 0 || adding}
                    onPress={() =>
                      add(async () => {
                        const r = await pickPdfs(remaining);
                        if (r.tooBig.length) toast.error('PDF muy grande', `${r.tooBig.join(', ')} pesa más de 4 MB. Sube solo los capítulos que necesitas.`);
                        return r.pages;
                      })
                    }
                  />
                )}
              </View>
              {!canPickPdf && (
                <Text variant="tiny" muted>
                  Los PDF se pueden subir desde la versión web de Pandi.
                </Text>
              )}
              {adding && <ActivityIndicator color={theme.colors.primary} />}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {pages.map((p, i) => (
                  <Animated.View key={p.key} entering={FadeInDown} style={{ width: 120, gap: 4 }}>
                    <View style={{ width: 120, height: 150, borderRadius: radius.md, borderWidth: 2, borderColor: p.status === 'error' ? palette.danger : theme.colors.border, overflow: 'hidden', backgroundColor: theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                      {p.kind === 'image' && p.uri ? <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ fontSize: 40 }}>📄</Text>}
                      <View style={{ position: 'absolute', top: 6, left: 6, minWidth: 24, height: 24, paddingHorizontal: 4, borderRadius: 12, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
                        <Text variant="tiny" color={palette.ink}>
                          {i + 1}
                        </Text>
                      </View>
                      {p.status === 'uploading' && (
                        <View style={{ position: 'absolute', inset: 0, backgroundColor: theme.colors.overlay, alignItems: 'center', justifyContent: 'center' }}>
                          <ActivityIndicator color={palette.paper} />
                        </View>
                      )}
                      {p.status === 'error' && (
                        <Pressable onPress={() => retry(p)} accessibilityLabel="Reintentar subida" style={{ position: 'absolute', inset: 0, backgroundColor: theme.colors.overlay, alignItems: 'center', justifyContent: 'center' }}>
                          <RotateCcw size={26} color={palette.paper} />
                        </Pressable>
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Pressable onPress={() => move(i, -1)} disabled={i === 0} accessibilityLabel="Mover antes" hitSlop={6} style={{ opacity: i === 0 ? 0.3 : 1 }}>
                        <ChevronLeft size={22} color={theme.colors.text} />
                      </Pressable>
                      <Pressable onPress={() => setPages((cur) => cur.filter((x) => x.key !== p.key))} accessibilityLabel="Quitar página" hitSlop={6}>
                        <X size={22} color={palette.danger} />
                      </Pressable>
                      <Pressable onPress={() => move(i, 1)} disabled={i === pages.length - 1} accessibilityLabel="Mover después" hitSlop={6} style={{ opacity: i === pages.length - 1 ? 0.3 : 1 }}>
                        <ChevronRight size={22} color={theme.colors.text} />
                      </Pressable>
                    </View>
                  </Animated.View>
                ))}
              </View>
            </>
          )}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <ShieldCheck size={18} color={theme.colors.success} />
            <Text variant="small" muted style={{ flex: 1 }}>
              Las fotos se usan solo para crear los juegos de tus peques.
            </Text>
          </View>
        </Animated.View>
      )}

      {step === 3 && (
        <Animated.View entering={FadeIn} style={{ gap: 14 }}>
          <Card lift={3}>
            <View style={{ gap: 6 }}>
              <Text variant="h3">{finalTitle}</Text>
              <Text muted>
                {kind === 'book' ? '📖 Libro de lectura' : '📚 Material del colegio'} · {subjectLabel}
                {grade ? ` · ${grade}` : ''}
              </Text>
              <Text muted>Para: {names.join(', ')}</Text>
              <Text muted>{mode === 'text' && kind === 'book' ? `Texto de ${text.trim().length} caracteres` : `${ready.length} ${ready.length === 1 ? 'archivo' : 'archivos'}`}</Text>
              {!!focus.trim() && <Text muted>Enfoque: {focus.trim()}</Text>}
            </View>
          </Card>
          <Text variant="small" muted>
            Crear los juegos toma uno o dos minutos. Después podrás revisar cada pregunta, editarla o borrarla antes de publicarla para {names.join(' y ') || 'tus peques'}.
          </Text>
          <Button label="Crear juegos" icon={Sparkles} size="lg" loading={creating} onPress={create} />
        </Animated.View>
      )}

      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'space-between', marginTop: 8 }}>
        {step > 0 ? <Button label="Atrás" icon={ArrowLeft} variant="ghost" onPress={() => setStep(step - 1)} /> : <View />}
        {step < STEPS.length - 1 && <Button label={uploading && step === 2 ? 'Subiendo…' : 'Siguiente'} iconRight={ArrowRight} disabled={!canNext} onPress={() => setStep(step + 1)} />}
      </View>
    </Screen>
  );
}
