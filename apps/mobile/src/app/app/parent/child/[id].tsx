import { router, useLocalSearchParams } from 'expo-router';
import { BarChart3, Eye, MapPin, MessagesSquare, Pencil, Phone, Save, SlidersHorizontal, Sparkles, UserRound } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AreaChart, Donut, Heatmap, RadialGauge, RankBars, StackedBars, StatTile } from '@/components/charts';
import { Avatar, AvatarStack, Badge, Button, Card, Chip, DateField, EmptyState, MoneyField, NumberField, PandiLoader, Screen, SectionTitle, Segmented, SkeletonCard, Switch, Text, TimeField, useToast } from '@/components/ui';
import { DeleteChildCard } from '@/features/account/DeleteAccountCard';
import { BlockButton, BlocksCard, roomTitle, useBlockActions } from '@/features/parent/BlocksCard';
import { ChildForm } from '@/features/parent/ChildForm';
import { GuardiansPanel } from '@/features/parent/ShareChild';
import { useChildRooms, useChildSummary, useChildren, useGames, useUpdateChildSettings } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { CATEGORY_LABEL, type ChildSettings, type ChildWithSettings } from '@/lib/api-types';
import { formatChatStamp, formatCLP, formatDate, formatDateTime, formatDuration, formatNumber, toIsoDate } from '@/lib/format';
import { mapsUrl } from '@/lib/location';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { ChildStudyCard } from '@/features/learn/ChildStudyCard';
import { ChildCreationsCard } from '@/features/creations/ChildCreationsCard';
import { ChildSkinsCard } from '@/features/skins/ChildSkinsCard';
import { ChildTycoonCard } from '@/features/tiendita/ChildTycoonCard';
import { ChildClubCard } from '@/features/club/ChildClubCard';
import { ChildProgressCard } from '@/features/progress/ChildProgressCard';
import { ChildProfilePanel } from '@/features/profile/ChildProfilePanel';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';

type Tab = 'summary' | 'rooms' | 'controls' | 'profile';

function SummaryTab({ child }: { child: ChildWithSettings }) {
  const { theme } = useTheme();
  const [preset, setPreset] = useState<'7' | '30' | 'custom'>('7');
  const [from, setFrom] = useState(toIsoDate(new Date(Date.now() - 6 * 86400000)));
  const [to, setTo] = useState(toIsoDate(new Date()));
  useEffect(() => {
    if (preset === 'custom') return;
    setFrom(toIsoDate(new Date(Date.now() - (Number(preset) - 1) * 86400000)));
    setTo(toIsoDate(new Date()));
  }, [preset]);
  const s = useChildSummary(child.id, from, to);
  const d = s.data;

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
        <View style={{ width: 280 }}>
          <Segmented value={preset} onChange={setPreset} options={[{ value: '7', label: '7 días' }, { value: '30', label: '30 días' }, { value: 'custom', label: 'Rango' }]} />
        </View>
        {preset === 'custom' && (
          <>
            <View style={{ width: 170 }}>
              <DateField label="Desde" value={from} onChange={(v) => v && setFrom(v)} max={new Date()} />
            </View>
            <View style={{ width: 170 }}>
              <DateField label="Hasta" value={to} onChange={(v) => v && setTo(v)} max={new Date()} />
            </View>
          </>
        )}
      </View>
      {!d ? (
        <View style={{ gap: 14 }}>
          <SkeletonCard height={120} />
          <SkeletonCard height={240} />
        </View>
      ) : (
        <Animated.View entering={FadeIn} style={{ gap: 16, opacity: s.isFetching ? 0.6 : 1 }}>
          {(d.aiSummary || d.highlights.length > 0) && (
            <Card tint={theme.colors.surfaceAlt}>
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Sparkles size={20} color={theme.colors.primary} />
                  <Text variant="h3">Resumen {d.aiSummary ? 'con IA' : 'de la semana'}</Text>
                </View>
                {d.aiSummary && <Text>{d.aiSummary}</Text>}
                {d.highlights.map((h) => (
                  <Text key={h}>• {h}</Text>
                ))}
              </View>
            </Card>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            <StatTile emoji="💬" label="Mensajes" value={formatNumber(d.totals.messages)} tint={palette.sky} />
            <StatTile emoji="⚑" label="Marcados" value={formatNumber(d.totals.flagged)} tint={palette.tangerine} />
            <StatTile emoji="📞" label={`Llamadas · ${formatDuration(d.totals.callMinutes)}`} value={formatNumber(d.totals.calls)} tint={palette.mint} />
            <StatTile emoji="📸" label="Imágenes" value={formatNumber(d.totals.images)} tint={palette.bubblegum} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Card style={{ flexGrow: 2, flexBasis: 420 }}>
              <SectionTitle title="Actividad por día" />
              <StackedBars data={d.perDay.map((p) => ({ date: p.date, a: p.messages, b: p.flagged }))} />
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 260, alignItems: 'center' }}>
              <SectionTitle title="Buena onda" />
              <RadialGauge value={d.totals.messages - d.totals.flagged} max={Math.max(1, d.totals.messages)} color={palette.mint} label="Mensajes sin ninguna alerta" />
            </Card>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Card style={{ flexGrow: 1, flexBasis: 340 }}>
              <SectionTitle title="¿A qué hora chatea?" />
              <Heatmap data={d.heatmap} />
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 340 }}>
              <SectionTitle title="Tipos de alerta" />
              {d.byCategory.length ? (
                <Donut data={d.byCategory.map((b) => ({ label: CATEGORY_LABEL[b.category] ?? b.category, value: b.count }))} centerLabel="ALERTAS" />
              ) : (
                <Text muted>Sin alertas en este periodo 🎉</Text>
              )}
            </Card>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Card style={{ flexGrow: 1, flexBasis: 340 }}>
              <SectionTitle title="Con quién habla más" />
              {d.byFriend.length ? (
                <RankBars data={d.byFriend.slice(0, 6).map((f) => ({ label: f.user.displayName, value: f.messages, secondary: f.flagged, avatar: <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={30} /> }))} />
              ) : (
                <Text muted>Aún no hay conversaciones.</Text>
              )}
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 340 }}>
              <SectionTitle title="Quién dijo malas palabras" subtitle="En las salas donde está tu peque" />
              {d.offenders.length ? (
                <View style={{ gap: 10 }}>
                  {d.offenders.map((o) => (
                    <View key={o.user.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                      <Avatar uri={o.user.avatarUrl} name={o.user.displayName} size={36} />
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyBold">
                          {o.user.displayName} {o.user.id === child.id && <Badge label="tu peque" tone="warning" />}
                        </Text>
                        <Text variant="small" muted numberOfLines={1}>
                          {o.terms.slice(0, 4).join(', ')}
                        </Text>
                      </View>
                      <Badge label={`${o.count}×`} tone="danger" />
                    </View>
                  ))}
                </View>
              ) : (
                <Text muted>¡Nadie! 🙌</Text>
              )}
            </Card>
          </View>
          {d.topGames.length > 0 && (
            <Card>
              <SectionTitle title="Juegos que más comparten" />
              <AreaChart data={d.topGames.map((g) => ({ x: g.game.name, y: g.count }))} label="Toca la línea para ver cada juego" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {d.topGames.map((g) => (
                  <Chip key={g.game.id} label={`${g.game.name} · ${g.count}`} small />
                ))}
              </View>
            </Card>
          )}
          <Text variant="small" muted center>
            Periodo: {formatDate(d.from)} al {formatDate(d.to)}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

function RoomsTab({ child }: { child: ChildWithSettings }) {
  const rooms = useChildRooms(child.id);
  const { busy, toggleIn } = useBlockActions(child);
  if (rooms.isLoading) return <SkeletonCard height={200} />;
  if (!rooms.data?.length) return <EmptyState emoji="💬" title="Aún no está en ninguna sala" />;
  return (
    <View style={{ gap: 10 }}>
      <Text muted>Entra en modo incógnito: puedes leer y escuchar sin que te vean ni aparecer como miembro.</Text>
      {rooms.data.map((r) => (
        <Card key={r.id} lift={3}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <RoomIcon room={r} size={48} />
            <View style={{ flex: 1, minWidth: 160, gap: 4 }}>
              <Text variant="bodyBold">
                {roomTitle(r, child.id)} {child.settings.blockedRoomIds?.includes(r.id) && <Badge label="Bloqueado" tone="danger" />}
              </Text>
              <AvatarStack users={r.members} size={22} max={6} />
              <Text variant="small" muted numberOfLines={1}>
                {r.lastMessage ? `${formatChatStamp(r.lastMessage.createdAt)} · ${r.lastMessage.body}` : 'Sin mensajes'}
              </Text>
            </View>
            {r.activeCall && <Button label="Escuchar llamada" icon={Phone} size="sm" variant="mint" onPress={() => router.push({ pathname: '/app/call/[id]', params: { id: r.id, listen: r.activeCall!.id } })} />}
            <Button label="Ver chat" icon={Eye} size="sm" onPress={() => router.push(`/app/parent/watch/${r.id}`)} />
            {!r.family && (
              <BlockButton
                blocked={!!child.settings.blockedRoomIds?.includes(r.id)}
                name={`el chat ${roomTitle(r, child.id)}`}
                disabled={busy}
                onPress={() => toggleIn('blockedRoomIds', r.id, roomTitle(r, child.id))}
              />
            )}
          </View>
        </Card>
      ))}
    </View>
  );
}

function ControlsTab({ child }: { child: ChildWithSettings }) {
  const toast = useToast();
  const update = useUpdateChildSettings(child.id);
  // only what was touched, so a block applied at once (or a refetch) doesn't throw the rest away
  const [draft, setDraft] = useState<Partial<ChildSettings>>({});
  const s: ChildSettings = { ...child.settings, ...draft };
  const games = useGames({ pageSize: 50, sort: 'name', order: 'asc' });
  const set = <K extends keyof ChildSettings>(k: K, v: ChildSettings[K]) => setDraft((p) => ({ ...p, [k]: v }));
  const dirty = JSON.stringify(s) !== JSON.stringify(child.settings);

  const save = () => {
    // only what changed (the settings object also carries read-only fields like childId)
    const changed = Object.fromEntries(
      (Object.keys(s) as (keyof ChildSettings)[]).filter((k) => k !== 'childId' && JSON.stringify(s[k]) !== JSON.stringify(child.settings[k])).map((k) => [k, s[k]]),
    ) as Partial<ChildSettings>;
    return update.mutate(changed, {
      onSuccess: () => {
        setDraft({});
        toast.success('Controles guardados');
      },
      onError: (e) => toast.error('No se pudo guardar', errorMessage(e)),
    });
  };

  return (
    <View style={{ gap: 16 }}>
      <BlocksCard child={child} />
      <Card>
        <View style={{ gap: 16 }}>
          <SectionTitle title="Qué puede hacer" />
          <Switch label="Llamadas de voz" value={s.canVoice} onChange={(v) => set('canVoice', v)} />
          <Switch label="Videollamadas" value={s.canVideo} onChange={(v) => set('canVideo', v)} />
          <Switch label="Enviar fotos y capturas" value={s.canImages} onChange={(v) => set('canImages', v)} />
          <Switch label="Crear salas" description="Si lo apagas, solo podrá chatear en salas existentes." value={s.canCreateRooms} onChange={(v) => set('canCreateRooms', v)} />
          <Switch label="Mandar zumbidos 📳" description="Hacen vibrar el celular de sus amigos (globo de agua, pastelazo, confeti…). Máximo 1 cada 30 s y 10 por hora." value={s.canBuzz !== false} onChange={(v) => set('canBuzz', v)} />
          <Switch
            label="Compartir videos y links 🎬"
            description="Videos de TikTok, Instagram, YouTube, Spotify o Roblox con vista previa, que se ven dentro del chat. Otros sitios no se pueden compartir. Puedes revisar todo en la vigilancia."
            value={s.canLinks === true}
            onChange={(v) => set('canLinks', v)}
          />
          <Switch label="Ocultar malas palabras a los demás" description="Se enmascaran (p***). Tú igual ves el texto original." value={s.maskBadWords} onChange={(v) => set('maskBadWords', v)} />
          <Switch label="Compartir ubicación conmigo" description="Solo cuando la app está abierta. Siempre se envía en el botón de ayuda." value={s.shareLocation} onChange={(v) => set('shareLocation', v)} />
          <Switch label="Puede cambiar su nombre" description="Si lo apagas, cada cambio de nombre te llegará como solicitud para aprobar." value={s.canChangeName !== false} onChange={(v) => set('canChangeName', v)} />
          <Switch label="Sus amigos ven lo que está haciendo" description="En videollamada, jugando o aprendiendo. Tú siempre lo ves." value={s.shareActivity !== false} onChange={(v) => set('shareActivity', v)} />
        </View>
      </Card>
      <Card>
        <View style={{ gap: 14 }}>
          <SectionTitle title="Horario de descanso" subtitle="En este horario el chat queda en pausa" />
          <Switch label="Activar horario de descanso" value={s.quietHoursEnabled} onChange={(v) => set('quietHoursEnabled', v)} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TimeField label="Desde" value={s.quietStart} onChange={(v) => set('quietStart', v)} />
            </View>
            <View style={{ flex: 1 }}>
              <TimeField label="Hasta" value={s.quietEnd} onChange={(v) => set('quietEnd', v)} />
            </View>
          </View>
          <NumberField label="Límite diario (minutos, 0 = sin límite)" value={s.dailyLimitMinutes} onChangeValue={(v) => set('dailyLimitMinutes', v ?? 0)} max={1440} suffix="min" />
        </View>
      </Card>
      <Card>
        <View style={{ gap: 14 }}>
          <SectionTitle title="Alertas" subtitle="Qué tan sensibles son las notificaciones" />
          <Segmented
            value={s.alertSensitivity}
            onChange={(v) => set('alertSensitivity', v)}
            options={[
              { value: 'low', label: 'Solo graves' },
              { value: 'medium', label: 'Normal' },
              { value: 'high', label: 'Todo' },
            ]}
          />
          <MoneyField label="Presupuesto mensual para juegos" value={s.monthlyBudgetClp} onChangeValue={(v) => set('monthlyBudgetClp', v ?? 0)} max={1_000_000} hint={`Te avisaremos si una solicitud supera ${formatCLP(s.monthlyBudgetClp)}`} />
        </View>
      </Card>
      <Card>
        <View style={{ gap: 12 }}>
          <SectionTitle title="Juegos bloqueados" subtitle="No aparecerán en su lista ni podrá recomendarlos" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {games.data?.items.map((g) => {
              const blocked = s.blockedGameIds.includes(g.id);
              return (
                <Chip
                  key={g.id}
                  label={`${blocked ? '🚫 ' : ''}${g.name}`}
                  selected={blocked}
                  onPress={() => set('blockedGameIds', blocked ? s.blockedGameIds.filter((x) => x !== g.id) : [...s.blockedGameIds, g.id])}
                  small
                />
              );
            })}
          </View>
        </View>
      </Card>
      <Button label={dirty ? 'Guardar controles' : 'Sin cambios'} icon={Save} size="lg" onPress={save} loading={update.isPending} disabled={!dirty} />
    </View>
  );
}

function ProfileTab({ child }: { child: ChildWithSettings }) {
  const [edit, setEdit] = useState(false);
  return (
    <View style={{ gap: 16 }}>
      <Card>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar uri={child.avatarUrl} name={child.displayName} size={72} />
          <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
            <Text variant="h2">{child.displayName}</Text>
            <Text muted>Usuario: @{child.username}</Text>
            <Text muted>Código de amistad: {child.friendCode}</Text>
            {child.birthday && <Text muted>Nacimiento: {formatDate(child.birthday)}</Text>}
          </View>
          <Button label="Editar / cambiar clave" icon={Pencil} variant="secondary" onPress={() => setEdit(true)} />
        </View>
      </Card>
      <ChildProfilePanel child={child} />
      <Card>
        <View style={{ gap: 10 }}>
          <SectionTitle title="Ubicación" />
          {child.lastLocation ? (
            <>
              <Text>
                Última ubicación: {formatDateTime(child.lastLocation.updatedAt)} (±{formatNumber(child.lastLocation.accuracy ?? 0)} m)
              </Text>
              <Button label="Abrir en Google Maps" icon={MapPin} onPress={() => Linking.openURL(mapsUrl(child.lastLocation!.lat, child.lastLocation!.lng))} />
            </>
          ) : (
            <Text muted>{child.settings.shareLocation ? 'Aún no ha reportado ubicación.' : 'Activa “Compartir ubicación” en Controles.'}</Text>
          )}
        </View>
      </Card>
      <Card>
        <View style={{ gap: 10 }}>
          <SectionTitle title="Adultos que acompañan" subtitle={`Comparte a ${child.displayName} con otro adulto para que también vea sus alertas y controles, sin crearle otra cuenta`} />
          <GuardiansPanel childId={child.id} childName={child.displayName} />
        </View>
      </Card>
      <DeleteChildCard childId={child.id} name={child.displayName} />
      <ChildForm visible={edit} onClose={() => setEdit(false)} child={child} />
    </View>
  );
}

export default function ChildDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const children = useChildren();
  const [tab, setTab] = useState<Tab>('summary');
  const child = useMemo(() => children.data?.find((c) => c.id === id), [children.data, id]);

  if (children.isLoading) return <PandiLoader fullscreen />;
  if (!child) return <EmptyState emoji="🔎" title="No encontramos a este peque" action={<Button label="Volver" onPress={() => router.replace('/app/parent')} />} />;

  return (
    <Screen
      title={child.displayName}
      subtitle={`@${child.username} · ${child.unreadAlerts ? `${child.unreadAlerts} alertas sin revisar` : 'sin alertas pendientes'}`}
      back="/app/parent"
      headerLeft={<Avatar uri={child.avatarUrl} name={child.displayName} size={44} />}
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'summary', label: 'Resumen', icon: BarChart3 },
          { value: 'rooms', label: 'Salas', icon: MessagesSquare },
          { value: 'controls', label: 'Controles', icon: SlidersHorizontal },
          { value: 'profile', label: 'Perfil', icon: UserRound },
        ]}
      />
      {tab === 'summary' && <SummaryTab child={child} />}
      {tab === 'summary' && <ChildStudyCard childId={child.id} childName={child.displayName} />}
      {tab === 'summary' && <ChildSkinsCard childId={child.id} childName={child.displayName} />}
      {tab === 'summary' && <ChildTycoonCard childId={child.id} childName={child.displayName} />}
      {tab === 'summary' && <ChildCreationsCard childId={child.id} childName={child.displayName} />}
      {tab === 'summary' && <ChildProgressCard childId={child.id} childName={child.displayName} />}
      {tab === 'summary' && <ChildClubCard childId={child.id} childName={child.displayName} />}
      {tab === 'rooms' && <RoomsTab child={child} />}
      {tab === 'controls' && <ControlsTab child={child} />}
      {tab === 'profile' && <ProfileTab child={child} />}
    </Screen>
  );
}
