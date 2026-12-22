import {
  Bell,
  BookOpenCheck,
  Gamepad2,
  GraduationCap,
  HandCoins,
  Hourglass,
  School,
  Joystick,
  LayoutDashboard,
  ListChecks,
  MessageCircleHeart,
  PawPrint,
  ScrollText,
  ShieldAlert,
  ShieldBan,
  Shirt,
  Sparkles,
  Trophy,
  UserRound,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react-native';

import type { Role } from '@/lib/api-types';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** shown in the phone bottom bar (max 5) */
  primary?: boolean;
  match?: RegExp;
}

export function navFor(role: Role | undefined): NavItem[] {
  if (role === 'child')
    return [
      { href: '/app/chats', label: 'Chats', icon: MessageCircleHeart, primary: true, match: /^\/app\/chats/ },
      { href: '/app/learn', label: 'Aprender', icon: GraduationCap, primary: true },
      { href: '/app/arcade', label: 'Arcade', icon: Joystick, primary: true, match: /^\/app\/(arcade|taller|mundo|club|desfile|mascotas|tiendita)/ },
      { href: '/app/logros', label: 'Logros', icon: Trophy, primary: true, match: /^\/app\/logros/ },
      { href: '/app/games', label: 'Juegos', icon: Gamepad2, primary: true },
      { href: '/app/friends', label: 'Amigos', icon: UsersRound, primary: true },
      { href: '/app/notifications', label: 'Avisos', icon: Bell, primary: true },
      { href: '/app/time', label: 'Mi tiempo', icon: Hourglass },
      { href: '/app/avatar', label: 'Mi avatar', icon: Shirt, match: /^\/app\/avatar/ },
      { href: '/app/filters', label: 'Mis filtros', icon: Sparkles },
      { href: '/app/profile', label: 'Yo', icon: UserRound, primary: true },
    ];
  if (role === 'admin')
    // an admin can also be a mom or dad: the whole family panel comes after the admin tools
    return [
      { href: '/app/admin', label: 'Resumen', icon: LayoutDashboard, primary: true, match: /^\/app\/admin$/ },
      { href: '/app/admin/users', label: 'Usuarios', icon: Users, primary: true },
      { href: '/app/admin/games', label: 'Juegos', icon: Gamepad2 },
      { href: '/app/admin/terms', label: 'Palabras', icon: ShieldBan },
      ...familyNav().map((item) => (item.href === '/app/parent' ? { ...item, label: 'Panel familiar', icon: ListChecks } : { ...item, primary: item.href === '/app/profile' || item.href === '/app/parent/alerts' })),
    ];
  return familyNav();
}

function familyNav(): NavItem[] {
  return [
    { href: '/app/parent', label: 'Panel', icon: LayoutDashboard, primary: true, match: /^\/app\/parent(\/child.*)?$/ },
    { href: '/app/chats', label: 'Chats', icon: MessageCircleHeart, primary: true, match: /^\/app\/chats/ },
    { href: '/app/parent/alerts', label: 'Alertas', icon: ShieldAlert, primary: true },
    { href: '/app/parent/activity', label: 'Actividad', icon: ScrollText },
    { href: '/app/parent/friends', label: 'Amistades', icon: UsersRound, primary: true },
    { href: '/app/parent/time', label: 'Tiempo', icon: Hourglass, primary: true },
    { href: '/app/parent/games', label: 'Juegos', icon: Gamepad2 },
    { href: '/app/arcade', label: 'Arcade', icon: Joystick, match: /^\/app\/arcade/ },
    { href: '/app/learn', label: 'Aprender', icon: GraduationCap, match: /^\/app\/learn/ },
    { href: '/app/parent/learn', label: 'Aprendizaje', icon: BookOpenCheck },
    { href: '/app/parent/school', label: 'Colegio', icon: School },
    { href: '/app/parent/purchases', label: 'Compras', icon: HandCoins },
    { href: '/app/parent/trades', label: 'Intercambios', icon: PawPrint },
    { href: '/app/notifications', label: 'Avisos', icon: Bell, primary: true },
    { href: '/app/profile', label: 'Perfil', icon: UserRound, primary: true },
  ];
}

export function isActive(item: NavItem, path: string) {
  if (item.match) return item.match.test(path);
  return path === item.href || path.startsWith(`${item.href}/`);
}
