import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { del, get, post } from '@/lib/api';
import type { ChoreTask, Paginated, ScreenTimeDay, ScreenTimeStatus, TimeRequest } from '@/lib/api-types';

export const stKeys = {
  me: ['screen-time'] as const,
  requests: (status: string) => ['screen-time', 'requests', status] as const,
  tasks: (status: string) => ['screen-time', 'tasks', status] as const,
  child: (id: string) => ['screen-time', 'child', id] as const,
};

export const REQUEST_MINUTES = [10, 15, 30, 60] as const;

export const REQUEST_REASONS = ['Estoy terminando una partida 🎮', 'Estoy hablando con mis amigos 💬', 'Es para una tarea del colegio 📚', 'Quiero probar un juego nuevo ✨'];

/** Chore ideas parents can assign with one tap. */
export const TASK_TEMPLATES: { emoji: string; title: string; minutes: number }[] = [
  { emoji: '🛏️', title: 'Ordenar mi pieza', minutes: 20 },
  { emoji: '🧹', title: 'Barrer el patio', minutes: 20 },
  { emoji: '📚', title: 'Estudiar 30 minutos', minutes: 30 },
  { emoji: '📖', title: 'Leer un capítulo de un libro', minutes: 20 },
  { emoji: '✏️', title: 'Terminar las tareas del colegio', minutes: 30 },
  { emoji: '🍽️', title: 'Poner y levantar la mesa', minutes: 15 },
  { emoji: '🧺', title: 'Guardar mi ropa', minutes: 15 },
  { emoji: '🪴', title: 'Regar las plantas', minutes: 10 },
  { emoji: '🐶', title: 'Darle comida a la mascota', minutes: 10 },
  { emoji: '🧸', title: 'Guardar los juguetes', minutes: 10 },
  { emoji: '🦷', title: 'Lavarme los dientes sin que me digan', minutes: 10 },
  { emoji: '🚿', title: 'Bañarme sin reclamar', minutes: 10 },
  { emoji: '🎹', title: 'Practicar mi instrumento', minutes: 20 },
  { emoji: '🏃', title: 'Jugar afuera o hacer deporte', minutes: 30 },
  { emoji: '🤝', title: 'Ayudar a un hermano o hermana', minutes: 15 },
  { emoji: '🧮', title: 'Practicar tablas de multiplicar', minutes: 15 },
];

export function useScreenTime(enabled = true) {
  return useQuery({ queryKey: stKeys.me, queryFn: () => get<ScreenTimeStatus>('/v1/screen-time'), enabled, staleTime: 15_000, refetchInterval: 60_000 });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['screen-time'] });
    qc.invalidateQueries({ queryKey: ['sync'] });
  };
}

export function useRequestTime() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (b: { minutes: number; reason?: string }) => post<TimeRequest>('/v1/screen-time/requests', b), onSuccess: inv });
}

export function useTaskDone() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...b }: { id: string; note?: string; mediaId?: string }) => post<ChoreTask>(`/v1/screen-time/tasks/${id}/done`, b), onSuccess: inv });
}

// ---------- parents ----------
export function useTimeRequests(status: 'pending' | 'all' = 'pending', childId?: string) {
  return useQuery({
    queryKey: [...stKeys.requests(status), childId ?? ''],
    queryFn: () => get<Paginated<TimeRequest>>('/v1/parent/screen-time/requests', { status, childId, pageSize: 30 }),
    placeholderData: keepPreviousData,
    refetchInterval: 20_000,
  });
}

export function useParentTasks(status: string, childId?: string) {
  return useQuery({
    queryKey: [...stKeys.tasks(status), childId ?? ''],
    queryFn: () => get<Paginated<ChoreTask>>('/v1/parent/tasks', { status: status || undefined, childId, pageSize: 50, sort: 'createdAt', order: 'desc' }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useChildScreenTime(childId: string, days = 14) {
  return useQuery({ queryKey: [...stKeys.child(childId), days], queryFn: () => get<{ today: ScreenTimeStatus; history: ScreenTimeDay[] }>(`/v1/parent/children/${childId}/screen-time`, { days }), enabled: !!childId });
}

export type ResolveBody = { action: 'approve'; minutes?: number } | { action: 'deny'; message?: string } | { action: 'task'; taskId?: string; task?: { title: string; emoji: string; rewardMinutes: number } };

export function useParentTimeActions() {
  const inv = useInvalidate();
  const resolve = useMutation({ mutationFn: ({ id, body }: { id: string; body: ResolveBody }) => post<TimeRequest>(`/v1/parent/screen-time/requests/${id}/resolve`, body), onSuccess: inv });
  const bonus = useMutation({ mutationFn: ({ childId, minutes }: { childId: string; minutes: number }) => post<ScreenTimeStatus>(`/v1/parent/children/${childId}/screen-time/bonus`, { minutes }), onSuccess: inv });
  const createTask = useMutation({
    mutationFn: ({ childId, ...b }: { childId: string; title: string; emoji: string; rewardMinutes: number; dueOn?: string }) => post<ChoreTask>(`/v1/parent/children/${childId}/tasks`, b),
    onSuccess: inv,
  });
  const review = useMutation({ mutationFn: ({ id, approve, message }: { id: string; approve: boolean; message?: string }) => post<ChoreTask>(`/v1/parent/tasks/${id}/review`, { approve, message }), onSuccess: inv });
  const removeTask = useMutation({ mutationFn: (id: string) => del(`/v1/parent/tasks/${id}`), onSuccess: inv });
  return { resolve, bonus, createTask, review, removeTask };
}
