import { Crown, DoorOpen, Pencil, Trash2, UserPlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { AppModal, Avatar, AvatarStack, Badge, Button, Card, EmptyState, IconButton, Screen, SectionTitle, SkeletonCard, SkeletonList, Text, useDialog, useToast } from '@/components/ui';
import { ClubForm } from '@/features/club/ClubForm';
import { ClubCrest, XpBar, clubColor } from '@/features/club/ui';
import { useActivity } from '@/features/presence/activity';
import { LevelBadge } from '@/features/progress/ui';
import { useClubLeaderboard, useClubMutations, useFriends, useMe, useMyClub } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ClubDetail, ClubInvite, ClubMember } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function resetsIn(iso: string | undefined) {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return `La semana termina en ${days} ${days === 1 ? 'día' : 'días'}`;
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  return `¡La semana termina en ${hours} ${hours === 1 ? 'hora' : 'horas'}!`;
}

function MemberRow({ m, top, index, canKick, onKick, color }: { m: ClubMember; top: number; index: number; canKick: boolean; onKick: () => void; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View>
        <Avatar uri={m.user.avatarUrl} name={m.user.displayName} size={44} />
        <LevelBadge level={m.level} size="xs" style={{ position: 'absolute', left: -4, bottom: -4 }} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="bodyBold" numberOfLines={1} style={{ flexShrink: 1 }}>
            {m.user.displayName}
            {m.me ? ' (tú)' : ''}
          </Text>
          {m.role === 'owner' && <Crown size={16} color={palette.sunshine} strokeWidth={3} />}
          <View style={{ flex: 1 }} />
          <Text variant="small" muted>
            {formatNumber(m.weekXp)} pts
          </Text>
        </View>
        <XpBar value={m.weekXp} max={top} color={color} delay={120 + index * 70} height={10} />
      </View>
      {canKick && <IconButton icon={X} label={`Sacar a ${m.user.displayName} del club`} size={34} variant="ghost" onPress={onKick} />}
    </View>
  );
}

function InviteCard({ invite, onAccept, onDecline, busy }: { invite: ClubInvite; onAccept: () => void; onDecline: () => void; busy: boolean }) {
  return (
    <Card tint={palette.sunshine} lift={4}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <ClubCrest emoji={invite.club.emoji} color={invite.club.color} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="tiny" color={palette.ink}>
            ¡TE INVITARON!
          </Text>
          <Text variant="h3" color={palette.ink} numberOfLines={1}>
            {invite.club.name}
          </Text>
          <Text variant="small" color={palette.ink} numberOfLines={2}>
            {invite.invitedBy ? `${invite.invitedBy.displayName} quiere que juegues en su equipo · ` : ''}
            {invite.club.memberCount} {invite.club.memberCount === 1 ? 'integrante' : 'integrantes'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Button label="¡Me uno!" variant="mint" loading={busy} onPress={onAccept} />
        <Button label="Ahora no" variant="secondary" disabled={busy} onPress={onDecline} />
      </View>
    </Card>
  );
}

function InviteFriends({ club, visible, onClose, max }: { club: ClubDetail; visible: boolean; onClose: () => void; max: number }) {
  const friends = useFriends();
  const m = useClubMutations();
  const toast = useToast();
  const [sending, setSending] = useState<string | null>(null);
  const taken = new Map([...club.members, ...club.invited].map((x) => [x.user.id, x.status]));
  const full = club.memberCount >= max;
  const invite = async (userId: string, name: string) => {
    setSending(userId);
    try {
      await m.invite.mutateAsync({ id: club.id, userId });
      toast.success(`¡Invitación enviada a ${name}! 💌`);
    } catch (e) {
      toast.error('No se pudo invitar', errorMessage(e));
    }
    setSending(null);
  };
  return (
    <AppModal visible={visible} onClose={onClose} title="Invitar amigos" subtitle={full ? 'Tu club ya está completo' : `Quedan ${max - club.memberCount} cupos`} maxWidth={460}>
      {friends.isLoading ? (
        <SkeletonList count={4} avatar={40} />
      ) : !friends.data?.length ? (
        <EmptyState emoji="🫶" title="Aún no tienes amigos para invitar" message="Cuando tus papás aprueben a tus amigos, podrás sumarlos a tu club." />
      ) : (
        <View style={{ gap: 10 }}>
          {friends.data.map((f) => {
            const st = taken.get(f.user.id);
            return (
              <View key={f.user.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={40} />
                <Text variant="bodyBold" style={{ flex: 1 }} numberOfLines={1}>
                  {f.user.displayName}
                </Text>
                {st === 'active' ? (
                  <Badge label="Ya está" tone="success" />
                ) : st === 'invited' ? (
                  <Badge label="Invitado" tone="warning" />
                ) : (
                  <Button label="Invitar" size="sm" icon={UserPlus} loading={sending === f.user.id} disabled={full || (!!sending && sending !== f.user.id)} onPress={() => invite(f.user.id, f.user.displayName)} />
                )}
              </View>
            );
          })}
        </View>
      )}
    </AppModal>
  );
}

function League({ myClubId }: { myClubId: string | null }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const [page, setPage] = useState(1);
  const q = useClubLeaderboard(page);
  const items = q.data?.items ?? [];
  const top = q.data?.topXp ?? 0;
  const medal = ['🥇', '🥈', '🥉'];
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Liga de clubes 🏆" subtitle="Tu club y los clubes de tus amigos. Gana el que junte más puntos en la semana." />
      {q.isLoading ? (
        <SkeletonList count={3} avatar={44} />
      ) : !items.length ? (
        <EmptyState emoji="🏟️" title="Todavía no hay clubes en tu liga" message="Crea el tuyo y sé el primero." />
      ) : (
        items.map((it, i) => (
          <Animated.View key={it.club.id} entering={reduced ? undefined : FadeInDown.delay(i * 70).springify().damping(15).stiffness(220).mass(1)}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 12,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderColor: theme.colors.border,
                backgroundColor: it.mine ? theme.colors.surfaceAlt : theme.colors.surface,
                boxShadow: `${it.mine ? 4 : 2}px ${it.mine ? 4 : 2}px 0px ${theme.colors.shadow}`,
              }}
            >
              <View style={{ width: 30, alignItems: 'center' }}>{it.rank <= 3 ? <Text style={{ fontSize: 24, lineHeight: 30 }}>{medal[it.rank - 1]}</Text> : <Text variant="h3">{it.rank}</Text>}</View>
              <ClubCrest emoji={it.club.emoji} color={it.club.color} size={40} tilt={i % 2 ? 4 : -4} />
              <View style={{ flex: 1, gap: 5 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text variant="bodyBold" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {it.club.name}
                  </Text>
                  {it.mine && <Badge label="Tu club" tone="info" />}
                  <View style={{ flex: 1 }} />
                  <Text variant="bodyBold">{formatNumber(it.club.weekXp)}</Text>
                </View>
                <XpBar value={it.club.weekXp} max={top} color={clubColor(it.club.color)} delay={150 + i * 70} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <AvatarStack users={it.friends} size={22} max={5} />
                  <Text variant="tiny" muted>
                    {it.club.memberCount} {it.club.memberCount === 1 ? 'integrante' : 'integrantes'}
                  </Text>
                </View>
              </View>
            </View>
          </Animated.View>
        ))
      )}
      {(q.data?.totalPages ?? 1) > 1 && (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
          <Button label="Anteriores" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
          <Button label="Siguientes" size="sm" variant="secondary" disabled={page >= (q.data?.totalPages ?? 1)} onPress={() => setPage((p) => p + 1)} />
        </View>
      )}
      {!myClubId && items.length > 0 && (
        <Text variant="small" muted center>
          Crea tu club o acepta una invitación para entrar a la liga.
        </Text>
      )}
    </View>
  );
}

export default function ClubScreen() {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const q = useMyClub(isKid);
  const m = useClubMutations();
  const dialog = useDialog();
  const toast = useToast();
  const reduced = useReducedMotion();
  const [form, setForm] = useState(false);
  const [inviting, setInviting] = useState(false);
  useActivity(isKid ? { kind: 'playing', label: 'Mi club' } : null);

  const club = q.data?.club ?? null;
  const max = q.data?.maxMembers ?? 8;
  const color = clubColor(club?.color);
  const topMember = Math.max(1, ...(club?.members.map((x) => x.weekXp) ?? [0]));
  const lastWeek = q.data?.lastWeek;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error('Ups', errorMessage(e));
    }
  };

  const leave = async () => {
    if (!club) return;
    const alone = club.memberCount === 1;
    const yes = await dialog.confirm({
      title: alone ? '¿Cerrar tu club?' : '¿Salir del club?',
      message: alone ? 'Eres el único integrante: si sales, el club se borra.' : club.isOwner ? 'Otro integrante quedará a cargo del club.' : 'Podrás unirte a otro club cuando quieras.',
      confirmLabel: alone ? 'Cerrar club' : 'Salir',
      tone: 'danger',
    });
    if (yes) await run(() => m.leave.mutateAsync(club.id), alone ? 'Club cerrado' : 'Saliste del club');
  };
  const remove = async () => {
    if (!club) return;
    const yes = await dialog.confirm({ title: '¿Borrar el club?', message: `"${club.name}" se borra para todos sus integrantes. No se puede deshacer.`, confirmLabel: 'Borrar club', tone: 'danger' });
    if (yes) await run(() => m.remove.mutateAsync(club.id), 'Club borrado');
  };
  const kick = async (x: ClubMember) => {
    if (!club) return;
    const invited = x.status === 'invited';
    const yes = await dialog.confirm({ title: invited ? '¿Cancelar la invitación?' : `¿Sacar a ${x.user.displayName}?`, message: invited ? undefined : 'Ya no sumará puntos para el club.', confirmLabel: invited ? 'Cancelar invitación' : 'Sacar', tone: 'danger' });
    if (yes) await run(() => m.kick.mutateAsync({ id: club.id, userId: x.user.id }));
  };

  if (me.data && !isKid) {
    return (
      <Screen title="Clubes" back="/app" maxWidth={720}>
        <EmptyState emoji="🛡️" title="Los clubes son de los peques" message="Puedes ver el club de tu hijo o hija en su ficha, dentro del Panel." />
      </Screen>
    );
  }

  return (
    <Screen title="Mi club" subtitle="Juega en equipo con tus amigos 🛡️" back="/app/arcade" maxWidth={720} refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      {q.isLoading || !me.data ? (
        <>
          <SkeletonCard height={170} />
          <SkeletonList count={3} avatar={44} />
        </>
      ) : q.isError ? (
        <EmptyState emoji="🌧️" title="No pudimos cargar tu club" message={errorMessage(q.error)} action={<Button label="Reintentar" onPress={() => q.refetch()} />} />
      ) : (
        <>
          {lastWeek?.rewarded && (
            <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(12).stiffness(220).mass(1)}>
              <Card tint={palette.mint} lift={5}>
                <Text variant="h3" color={palette.ink}>
                  🎁 ¡Tu club ganó la semana pasada!
                </Text>
                <Text color={palette.ink}>Cada integrante recibió un cofre sorpresa. Ábrelo en Logros.</Text>
              </Card>
            </Animated.View>
          )}

          {club ? (
            <>
              <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(15).stiffness(220).mass(1)}>
                <Card lift={5}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                    <ClubCrest emoji={club.emoji} color={club.color} size={84} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text variant="h2" numberOfLines={2}>
                        {club.name}
                      </Text>
                      <Text variant="small" muted>
                        {club.memberCount} de {max} integrantes
                        {club.rank ? ` · puesto ${club.rank} de ${club.clubsInLeague}` : ''}
                      </Text>
                      <Text variant="h3">{formatNumber(club.weekXp)} puntos esta semana</Text>
                    </View>
                  </View>
                  <Text variant="small" muted style={{ marginTop: 10 }}>
                    {resetsIn(q.data?.resetsAt)}. Todo lo que juegas, aprendes y cumples suma para el club.
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                    {club.isOwner && <Button label="Invitar amigos" icon={UserPlus} onPress={() => setInviting(true)} />}
                    {club.isOwner && <Button label="Editar" icon={Pencil} variant="secondary" onPress={() => setForm(true)} />}
                    <Button label="Salir" icon={DoorOpen} variant="ghost" onPress={leave} />
                    {club.isOwner && club.memberCount > 1 && <Button label="Borrar club" icon={Trash2} variant="ghost" onPress={remove} />}
                  </View>
                </Card>
              </Animated.View>

              <View style={{ gap: 12 }}>
                <SectionTitle title="Integrantes" subtitle="Lo que cada uno sumó esta semana" />
                {club.members.map((x, i) => (
                  <Animated.View key={x.user.id} entering={reduced ? undefined : FadeInDown.delay(60 + i * 60).springify().damping(15).stiffness(220).mass(1)}>
                    <MemberRow m={x} top={topMember} index={i} color={color} canKick={club.isOwner && !x.me} onKick={() => kick(x)} />
                  </Animated.View>
                ))}
                {club.invited.length > 0 && (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <Text variant="small" muted>
                      Esperando respuesta
                    </Text>
                    {club.invited.map((x) => (
                      <View key={x.user.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: 0.8 }}>
                        <Avatar uri={x.user.avatarUrl} name={x.user.displayName} size={36} />
                        <Text style={{ flex: 1 }} numberOfLines={1}>
                          {x.user.displayName}
                        </Text>
                        <Badge label="Invitado" tone="warning" />
                        {club.isOwner && <IconButton icon={X} label={`Cancelar la invitación de ${x.user.displayName}`} size={34} variant="ghost" onPress={() => kick(x)} />}
                      </View>
                    ))}
                  </View>
                )}
                {!club.isOwner && (
                  <Text variant="small" muted>
                    Solo quien creó el club puede invitar a más amigos.
                  </Text>
                )}
              </View>
            </>
          ) : (
            <>
              {(q.data?.invites ?? []).map((inv, i) => (
                <Animated.View key={inv.club.id} entering={reduced ? undefined : FadeInDown.delay(i * 70).springify().damping(14).stiffness(220).mass(1)}>
                  <InviteCard invite={inv} busy={m.accept.isPending || m.decline.isPending} onAccept={() => run(() => m.accept.mutateAsync(inv.club.id), `¡Bienvenido a ${inv.club.name}! 🎉`)} onDecline={() => run(() => m.decline.mutateAsync(inv.club.id))} />
                </Animated.View>
              ))}
              <EmptyState
                emoji="🛡️"
                title="Todavía no tienes club"
                message={`Arma un equipo de hasta ${max} amigos. Todo lo que jueguen y aprendan suma puntos para el club.`}
                action={<Button label="Crear mi club" size="lg" onPress={() => setForm(true)} />}
              />
            </>
          )}

          <League myClubId={club?.id ?? null} />
        </>
      )}

      <ClubForm visible={form} club={club} onClose={() => setForm(false)} />
      {club && <InviteFriends club={club} visible={inviting} onClose={() => setInviting(false)} max={max} />}
    </Screen>
  );
}
