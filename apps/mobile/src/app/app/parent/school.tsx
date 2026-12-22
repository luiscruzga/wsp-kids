/**
 * Parents: link the school account (Betel+), map students to kids, homework-check settings,
 * upcoming duties, permission requests and the confirmations log.
 */
import { Check, Link2, RefreshCw, School, Trash2, UserPlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AppModal, Avatar, Badge, Button, Card, Chip, EmptyState, Screen, SectionTitle, Segmented, Select, SkeletonCard, SkeletonList, Switch, Text, TextField, useDialog, useToast } from '@/components/ui';
import { useChildDuties, useLinkProfiles, useSchoolActions, useSchoolChecks, useSchoolOverview } from '@/features/school/api';
import { dutyTitle, KIND_META, whenLabel } from '@/features/school/text';
import { errorMessage } from '@/lib/api';
import type { ChildSchool, SchoolCheck, SchoolLink, SchoolOverview, SchoolProfile } from '@/lib/api-types';
import { formatDateTime, formatRelativePast } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';

const OTHER = '__other';

// ───────────── Link account ─────────────

function AssignProfiles({ profiles, linkId, kids, allKids, onDone }: { profiles: SchoolProfile[]; linkId: string; kids: ChildSchool[]; allKids?: ChildSchool[]; onDone: () => void }) {
  const toast = useToast();
  const { assign } = useSchoolActions();
  const nameOf = (id: string) => (allKids ?? kids).find((k) => k.childId === id)?.child.displayName ?? 'tu peque';
  const pending = profiles.filter((p) => !p.assignedChildId);
  // students whose RUN matches a kid's RUT come preselected
  const [map, setMap] = useState<Record<string, string>>(() =>
    Object.fromEntries(pending.filter((p) => p.suggestedChildId && kids.some((k) => k.childId === p.suggestedChildId)).map((p) => [p.id, p.suggestedChildId!])),
  );
  const save = async () => {
    const assignAll = async () => {
      for (const [profileId, childId] of Object.entries(map)) if (childId) await assign.mutateAsync({ childId, linkId, betelProfileId: profileId });
    };
    try {
      await assignAll();
      toast.success('¡Listo! Ya vemos sus pruebas y tareas');
      onDone();
    } catch (e) {
      toast.error('No se pudo asociar', errorMessage(e));
    }
  };
  if (!profiles.length) return <EmptyState emoji="🔎" title="No encontramos alumnos" message="La cuenta se vinculó, pero el colegio no mostró alumnos todavía. Intenta en unos minutos." />;
  return (
    <View style={{ gap: 12 }}>
      {profiles
        .filter((p) => p.assignedChildId)
        .map((p) => (
          <Card key={p.id} lift={2} tint={palette.mint}>
            <Text variant="bodyBold">
              ✓ {p.studentName || p.alias} → {nameOf(p.assignedChildId!)}
            </Text>
            <Text variant="small">{p.courseName} · asociado con su RUT</Text>
          </Card>
        ))}
      {pending.length > 0 && kids.length > 0 ? (
        <>
          <Text>¿A cuál de tus peques corresponde cada alumno?</Text>
          {pending.map((p) => (
            <Card key={p.id} lift={2}>
              <View style={{ gap: 8 }}>
                <Text variant="bodyBold">{p.studentName || p.alias}</Text>
                <Text variant="small" muted>
                  {p.courseName}
                  {p.suggestedChildId ? ` · su RUN coincide con el de ${nameOf(p.suggestedChildId)}` : ''}
                </Text>
                <Select
                  label="Peque en Pandi"
                  value={map[p.id] ?? ''}
                  placeholder="No asociar"
                  options={kids.map((k) => ({ value: k.childId, label: k.child.displayName }))}
                  onChange={(v) => setMap((m) => ({ ...m, [p.id]: v }))}
                />
              </View>
            </Card>
          ))}
          <Button label="Guardar" icon={Check} loading={assign.isPending} disabled={!Object.values(map).some(Boolean)} onPress={save} />
        </>
      ) : (
        <Button label="Listo" icon={Check} onPress={onDone} />
      )}
    </View>
  );
}

function LinkModal({ visible, onClose, overview }: { visible: boolean; onClose: () => void; overview: SchoolOverview }) {
  const toast = useToast();
  const { link } = useSchoolActions();
  const [school, setSchool] = useState(overview.schools[0]?.host ?? OTHER);
  const [custom, setCustom] = useState('');
  // kids with a saved RUT: their RUN is the portal user, so it comes filled in
  const withRun = overview.children.filter((k) => k.portalUser);
  const firstRun = (withRun.find((k) => !k.link) ?? withRun[0])?.portalUser ?? '';
  const [username, setUsername] = useState(firstRun);
  const [password, setPassword] = useState('');
  const [result, setResult] = useState<{ linkId: string; profiles: SchoolProfile[] } | null>(null);
  const host = school === OTHER ? custom.trim().toLowerCase() : school;
  const hostOk = /^[a-z0-9-]{2,40}$/.test(host);
  const userOk = /^\d{5,9}$/.test(username.trim());
  const close = () => {
    setResult(null);
    setPassword('');
    onClose();
  };
  const submit = () =>
    link.mutate(
      { schoolHost: host, username: username.trim(), password },
      {
        onSuccess: (r) => {
          setPassword('');
          if (r.autoAssigned.length) {
            const names = r.autoAssigned.map((id) => overview.children.find((k) => k.childId === id)?.child.displayName).filter(Boolean);
            toast.success('¡Colegio conectado!', `Asociamos a ${names.join(' y ')} con su RUT.`);
          }
          setResult({ linkId: r.link.id, profiles: r.profiles });
        },
        onError: (e) => toast.error('No pudimos vincular la cuenta', errorMessage(e)),
      },
    );
  return (
    <AppModal
      visible={visible}
      onClose={close}
      title={result ? 'Asocia a tus peques' : 'Vincular cuenta del colegio'}
      subtitle={result ? undefined : 'Usa los mismos datos con los que entras al portal Betel del colegio'}
      maxWidth={560}
      footer={
        result ? undefined : (
          <>
            <Button label="Cancelar" variant="ghost" onPress={close} />
            <Button label="Vincular" icon={Link2} loading={link.isPending} disabled={!hostOk || !userOk || !password} onPress={submit} />
          </>
        )
      }
    >
      {result ? (
        <AssignProfiles profiles={result.profiles} linkId={result.linkId} kids={overview.children.filter((k) => !k.link && !result.profiles.some((p) => p.assignedChildId === k.childId))} allKids={overview.children} onDone={close} />
      ) : (
        <View style={{ gap: 12 }}>
          <Select
            label="Colegio"
            value={school}
            allowEmpty={false}
            options={[...overview.schools.map((s) => ({ value: s.host, label: s.name })), { value: OTHER, label: 'Otro colegio…' }]}
            onChange={(v) => setSchool(v || OTHER)}
          />
          {school === OTHER && (
            <TextField
              label="Dirección del colegio en Betel"
              type="username"
              placeholder="micolegio"
              value={custom}
              onChangeText={setCustom}
              maxLength={40}
              hint="Es lo que va en www.<colegio>.betelcolegios.cl (solo letras minúsculas, números y guiones)."
              error={custom && !hostOk ? 'Usa solo letras minúsculas, números y guiones' : null}
            />
          )}
          <TextField
            label="Usuario (RUN del alumno)"
            type="username"
            keyboardType="number-pad"
            placeholder="12345678"
            value={username}
            onChangeText={(t) => setUsername(t.replace(/[^\d]/g, ''))}
            maxLength={9}
            hint="Como pide el portal: el RUN de tu hijo/a sin puntos, sin guion y sin dígito verificador."
          />
          {withRun.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {withRun.map((k) => (
                <Chip key={k.childId} label={`RUN de ${k.child.displayName}`} selected={username === k.portalUser} onPress={() => setUsername(k.portalUser!)} />
              ))}
            </View>
          )}
          <TextField label="Clave del portal" type="password" value={password} onChangeText={setPassword} maxLength={100} onSubmitEditing={() => hostOk && userOk && password && submit()} />
          <Card tint={palette.grape} lift={2}>
            <Text variant="small" color={palette.cream}>
              🔒 Pandi no guarda tu clave: se usa una sola vez para conectarse con Betel+ y luego solo queda un permiso cifrado. Las pruebas y tareas solo las ven tu peque y ustedes; no se comparten con otros niños ni con IA.
            </Text>
          </Card>
        </View>
      )}
    </AppModal>
  );
}

function AssignModal({ child, links, kids, onClose }: { child: ChildSchool | null; links: SchoolLink[]; kids: ChildSchool[]; onClose: () => void }) {
  const own = links.filter((l) => l.mine && l.status === 'active');
  const [linkId, setLinkId] = useState<string>(own[0]?.id ?? '');
  const profiles = useLinkProfiles(child ? linkId || null : null);
  return (
    <AppModal visible={!!child} onClose={onClose} title={`Asociar a ${child?.child.displayName ?? ''}`} maxWidth={560}>
      {own.length === 0 ? (
        <EmptyState emoji="🏫" title="Primero vincula una cuenta del colegio" message="Luego podrás elegir el alumno que corresponde." />
      ) : (
        <View style={{ gap: 12 }}>
          {own.length > 1 && <Select label="Cuenta" value={linkId} allowEmpty={false} options={own.map((l) => ({ value: l.id, label: `${l.schoolHost} · ${l.usernameHint}` }))} onChange={(v) => setLinkId(v)} />}
          {profiles.isLoading ? (
            <SkeletonList count={2} />
          ) : profiles.isError ? (
            <Text color={palette.danger}>{errorMessage(profiles.error)}</Text>
          ) : (
            <AssignProfiles profiles={profiles.data?.items ?? []} linkId={linkId} kids={kids.filter((k) => k.childId === child?.childId)} allKids={kids} onDone={onClose} />
          )}
        </View>
      )}
    </AppModal>
  );
}

// ───────────── Per child ─────────────

const SYNC_LABEL: Record<ChildSchool['sync']['status'], { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }> = {
  ok: { label: 'Al día', tone: 'success' },
  error: { label: 'Con problemas', tone: 'warning' },
  expired: { label: 'Conexión vencida', tone: 'danger' },
  never: { label: 'Sin actualizar', tone: 'neutral' },
};

function Duties({ childId }: { childId: string }) {
  const duties = useChildDuties(childId);
  if (duties.isLoading) return <SkeletonList count={3} avatar={32} />;
  const items = duties.data?.items ?? [];
  if (!items.length) return <Text muted>No hay pruebas ni tareas próximas 🎉</Text>;
  return (
    <View style={{ gap: 6 }}>
      {items.slice(0, 12).map((d) => (
        <View key={d.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 20 }}>{KIND_META[d.kind].emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold" numberOfLines={2}>
              {dutyTitle(d)}
            </Text>
            <Text variant="tiny" muted>
              {KIND_META[d.kind].label}
              {d.subject ? ` · ${d.subject}` : ''} · {whenLabel(d.dueOn)}
            </Text>
          </View>
          {d.answerToday === 'done' && <Badge label="Confirmó hoy" tone="success" />}
          {d.answerToday === 'not_yet' && <Badge label="Todavía no" tone="warning" />}
        </View>
      ))}
      {items.length > 12 && (
        <Text variant="tiny" muted>
          y {items.length - 12} más…
        </Text>
      )}
    </View>
  );
}

function ChildCard({ c, onAssign, index }: { c: ChildSchool; onAssign: () => void; index: number }) {
  const toast = useToast();
  const dialog = useDialog();
  const { settings, sync, unassign } = useSchoolActions();
  const set = (b: Parameters<typeof settings.mutate>[0]) => settings.mutate(b, { onSuccess: () => toast.success('Ajuste guardado'), onError: (e) => toast.error('No se pudo', errorMessage(e)) });
  const s = SYNC_LABEL[c.sync.status];
  return (
    <Animated.View entering={FadeInDown.delay(index * 60).springify()}>
      <Card>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Avatar uri={c.child.avatarUrl} name={c.child.displayName} size={48} />
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text variant="h3">{c.child.displayName}</Text>
              {c.link ? (
                <Text variant="small" muted>
                  {c.link.studentName} · {c.link.courseName} · {c.link.schoolHost}
                </Text>
              ) : (
                <Text variant="small" muted>
                  Sin vincular con el colegio
                </Text>
              )}
            </View>
            {c.link ? <Badge label={s.label} tone={s.tone} /> : <Button label="Asociar alumno" icon={UserPlus} size="sm" onPress={onAssign} />}
          </View>
          {c.link && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text variant="small" muted style={{ flex: 1 }}>
                  {c.sync.lastSyncAt ? `Actualizado ${formatRelativePast(c.sync.lastSyncAt)}` : 'Aún no se actualiza'}
                  {c.sync.error ? ` · ${c.sync.error}` : ''}
                </Text>
                <Button
                  label="Actualizar"
                  icon={RefreshCw}
                  size="sm"
                  variant="secondary"
                  loading={sync.isPending}
                  onPress={() => sync.mutate(c.childId, { onSuccess: () => toast.success('Datos del colegio actualizados'), onError: (e) => toast.error('No se pudo actualizar', errorMessage(e)) })}
                />
              </View>
              <SectionTitle title="Antes de jugar" subtitle="Le preguntamos por las pruebas y trabajos que se acercan" />
              <Switch value={c.settings.gateEnabled} onChange={(v) => set({ childId: c.childId, gateEnabled: v })} label="Preguntar por los deberes antes de jugar" description="Aprender nunca se bloquea." />
              {c.settings.gateEnabled && (
                <>
                  <Segmented
                    options={[
                      { value: 'strict', label: 'Debe confirmar' },
                      { value: 'remind', label: 'Solo recordar' },
                    ]}
                    value={c.settings.mode}
                    onChange={(v) => set({ childId: c.childId, mode: v })}
                  />
                  <Text variant="tiny" muted>
                    {c.settings.mode === 'strict'
                      ? 'Para jugar debe decir que ya estudió o terminó. Si no, puede repasar o pedirles permiso.'
                      : 'Le recordamos sus deberes una vez al día y puede jugar igual.'}
                  </Text>
                  <Text variant="small">¿Con cuánta anticipación?</Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {[1, 2, 3].map((n) => (
                      <Chip key={n} small label={n === 1 ? '1 día hábil' : `${n} días hábiles`} selected={c.settings.daysAhead === n} onPress={() => set({ childId: c.childId, daysAhead: n })} />
                    ))}
                  </View>
                </>
              )}
              <SectionTitle title="Próximas pruebas y tareas" />
              <Duties childId={c.childId} />
              <Button
                label="Desvincular a este peque"
                icon={X}
                size="sm"
                variant="ghost"
                onPress={async () => {
                  if (await dialog.confirm({ title: `¿Desvincular a ${c.child.displayName}?`, message: 'Dejaremos de leer sus pruebas y tareas. El registro de confirmaciones se mantiene.', confirmLabel: 'Desvincular', tone: 'danger' }))
                    unassign.mutate(c.childId, { onError: (e) => toast.error('No se pudo', errorMessage(e)) });
                }}
              />
            </>
          )}
        </View>
      </Card>
    </Animated.View>
  );
}

// ───────────── Requests and log ─────────────

const OUTCOME: Record<SchoolCheck['outcome'], { label: string; tone: 'success' | 'warning' | 'info' }> = {
  play: { label: 'Fue a jugar', tone: 'success' },
  not_yet: { label: 'Fue a repasar', tone: 'warning' },
  request: { label: 'Pidió permiso', tone: 'info' },
};

function itemsSummary(ch: SchoolCheck) {
  return ch.items.map((i) => `${i.answer === 'done' ? '✅' : '⏳'} ${i.title}`).join(' · ') || 'Sin deberes pendientes';
}

function PendingRequests() {
  const toast = useToast();
  const { resolve } = useSchoolActions();
  const q = useSchoolChecks({ pending: true, pageSize: 20 });
  const items = q.data?.items ?? [];
  if (!items.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Piden permiso para jugar" />
      {items.map((r) => (
        <Card key={r.id} tint={palette.sunshine} lift={3}>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar uri={r.child?.avatarUrl} name={r.child?.displayName} size={40} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyBold" color={palette.ink}>
                  {r.child?.displayName ?? 'Tu peque'} quiere jugar{r.game ? ` ${r.game}` : ''}
                </Text>
                <Text variant="tiny" color={palette.ink2}>
                  {formatDateTime(r.createdAt)}
                </Text>
              </View>
            </View>
            <Text variant="small" color={palette.ink}>
              {itemsSummary(r)}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button label="Dar permiso hoy" icon={Check} size="sm" variant="mint" onPress={() => resolve.mutate({ id: r.id, approve: true }, { onSuccess: () => toast.success('Le avisamos que puede jugar'), onError: (e) => toast.error('No se pudo', errorMessage(e)) })} />
              <Button label="Primero los deberes" icon={X} size="sm" variant="secondary" onPress={() => resolve.mutate({ id: r.id, approve: false }, { onSuccess: () => toast.success('Le avisamos con cariño'), onError: (e) => toast.error('No se pudo', errorMessage(e)) })} />
            </View>
          </View>
        </Card>
      ))}
    </View>
  );
}

function ChecksLog() {
  const { theme } = useTheme();
  const [page, setPage] = useState(1);
  const q = useSchoolChecks({ page, pageSize: 10 });
  const d = q.data;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Registro de confirmaciones" subtitle="Lo que respondieron antes de jugar" />
      {q.isLoading ? (
        <SkeletonList count={3} />
      ) : !d?.items.length ? (
        <EmptyState emoji="📝" title="Aún no hay registros" message="Cuando tu peque responda antes de jugar, lo verás aquí." />
      ) : (
        <Card padded={false}>
          {d.items.map((ch, i) => (
            <View key={ch.id} style={{ padding: 12, gap: 4, borderTopWidth: i ? 1 : 0, borderColor: theme.colors.borderSoft }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text variant="bodyBold">{ch.child?.displayName}</Text>
                <Badge label={OUTCOME[ch.outcome].label} tone={OUTCOME[ch.outcome].tone} />
                {ch.requestStatus === 'approved' && <Badge label="Permiso dado" tone="success" />}
                {ch.requestStatus === 'denied' && <Badge label="Permiso no dado" tone="warning" />}
                {ch.mode === 'remind' && <Badge label="Solo recordar" />}
                <Text variant="tiny" muted style={{ marginLeft: 'auto' }}>
                  {formatDateTime(ch.createdAt)}
                </Text>
              </View>
              {!!ch.game && (
                <Text variant="small" muted>
                  🎮 {ch.game}
                </Text>
              )}
              <Text variant="small">{itemsSummary(ch)}</Text>
            </View>
          ))}
        </Card>
      )}
      {!!d && d.totalPages > 1 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
          <Button label="Anterior" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
          <Text variant="small" muted>
            Página {page} de {d.totalPages}
          </Text>
          <Button label="Siguiente" size="sm" variant="secondary" disabled={page >= d.totalPages} onPress={() => setPage((p) => p + 1)} />
        </View>
      )}
    </View>
  );
}

// ───────────── Screen ─────────────

export default function ParentSchool() {
  const toast = useToast();
  const dialog = useDialog();
  const ov = useSchoolOverview();
  const { unlink } = useSchoolActions();
  const [linking, setLinking] = useState(false);
  const [assignFor, setAssignFor] = useState<ChildSchool | null>(null);
  const data = ov.data;

  return (
    <Screen title="Colegio" subtitle="Pruebas, trabajos y un “¿ya estudiaste?” antes de jugar" maxWidth={900} refreshing={ov.isRefetching} onRefresh={() => ov.refetch()}>
      {ov.isLoading ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : ov.isError ? (
        <EmptyState emoji="🔌" title="No pudimos cargar esta sección" message={errorMessage(ov.error)} action={<Button label="Reintentar" onPress={() => ov.refetch()} />} />
      ) : !data?.available ? (
        <EmptyState emoji="🏫" title="La conexión con el colegio aún no está disponible" message="Cuando se active, podrás vincular la cuenta del portal Betel de tu colegio para ver pruebas y tareas." />
      ) : (
        <>
          <PendingRequests />
          <SectionTitle
            title="Cuentas del colegio"
            subtitle="Portal Betel Colegios, a través de Betel+"
            action={<Button label="Vincular cuenta" icon={School} size="sm" onPress={() => setLinking(true)} />}
          />
          {data.links.length === 0 ? (
            <Card tint={palette.sky}>
              <View style={{ gap: 8 }}>
                <Text variant="h3" color={palette.ink}>
                  Conecta Pandi con el colegio 🏫
                </Text>
                <Text color={palette.ink2}>
                  Antes de jugar, tu peque verá sus pruebas y trabajos que se acercan y nos contará si ya estudió. Ustedes reciben un aviso con lo que confirmó.
                </Text>
                <Button label="Vincular cuenta del colegio" icon={Link2} onPress={() => setLinking(true)} style={{ alignSelf: 'flex-start' }} />
              </View>
            </Card>
          ) : (
            data.links.map((l) => (
              <Card key={l.id} lift={2}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 24 }}>🏫</Text>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text variant="bodyBold">{data.schools.find((s) => s.host === l.schoolHost)?.name ?? l.schoolHost}</Text>
                    <Text variant="tiny" muted>
                      Usuario {l.usernameHint}
                      {l.mine ? '' : ' · la vinculó otro adulto'}
                    </Text>
                  </View>
                  {l.status === 'expired' ? <Badge label="Conexión vencida" tone="danger" /> : <Badge label="Conectada" tone="success" />}
                  {l.mine && l.status === 'expired' && <Button label="Volver a vincular" icon={Link2} size="sm" onPress={() => setLinking(true)} />}
                  {l.mine && (
                    <Button
                      label="Quitar"
                      icon={Trash2}
                      size="sm"
                      variant="ghost"
                      onPress={async () => {
                        if (await dialog.confirm({ title: '¿Quitar esta cuenta del colegio?', message: 'Dejaremos de leer sus pruebas y tareas y no se preguntará antes de jugar. El registro se mantiene.', confirmLabel: 'Quitar', tone: 'danger' }))
                          unlink.mutate(l.id, { onSuccess: () => toast.success('Cuenta quitada'), onError: (e) => toast.error('No se pudo', errorMessage(e)) });
                      }}
                    />
                  )}
                </View>
              </Card>
            ))
          )}
          <SectionTitle title="Tus peques" />
          {data.children.length === 0 ? (
            <EmptyState emoji="🧒" title="Aún no tienes peques en Pandi" message="Agrégalos desde el Panel." />
          ) : (
            data.children.map((c, i) => <ChildCard key={c.childId} c={c} index={i} onAssign={() => setAssignFor(c)} />)
          )}
          <ChecksLog />
          {linking && <LinkModal visible={linking} onClose={() => setLinking(false)} overview={data} />}
          <AssignModal key={assignFor?.childId ?? 'none'} child={assignFor} links={data.links} kids={data.children} onClose={() => setAssignFor(null)} />
        </>
      )}
    </Screen>
  );
}
