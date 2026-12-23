import { router, useIsFocused, type Href } from 'expo-router';
import { Volume2, VolumeX } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Card, Chip, EmptyState, IconButton, Screen, Text } from '@/components/ui';
import { StillCharacters } from '@/features/arcade/characters';
import { CATEGORIES, gameOfTheDay, GAMES } from '@/features/arcade/registry';
import { setSettings, useArcade } from '@/features/arcade/store';
import type { Category } from '@/features/arcade/types';
import { GameCard, playerBadges } from '@/features/arcade/ui/GameCard';
import { palette, radius } from '@/theme/tokens';

/** Creative modes that live next to the Arcade. */
const CREATE = [
  { href: '/app/taller', emoji: '🛠️', title: 'Taller de juegos', text: 'Inventa tu propio minijuego, solo o con ayuda de la IA', color: palette.bubblegum },
  { href: '/app/mundo', emoji: '🧱', title: 'Mundo Pandi', text: 'Construye con bloques y desbloquea castillos, chozas y más', color: palette.mint },
];

/** Things to do with friends: collections, clubs and worlds to explore. */
const SOCIAL = [
  { href: '/app/mundo/explorar', emoji: '🚩', title: 'Explorar mundos', text: 'Pasea por los mundos de tus amigos y conquista sus banderas', color: palette.sky },
  { href: '/app/club', emoji: '🛡️', title: 'Mi club', text: 'Arma un equipo con tus amigos y suban juntos en la liga', color: palette.tangerine },
  { href: '/app/desfile', emoji: '🪩', title: 'Desfile de skins', text: 'Muestra tu look del tema de hoy y vota los de tus amigos', color: palette.bubblegum },
  { href: '/app/mascotas', emoji: '🥚', title: 'Mascotas', text: 'Abre huevos con tus estrellas de Aprender y completa el álbum', color: palette.sunshine },
  { href: '/app/tiendita', emoji: '🏪', title: 'Mi tiendita', text: 'Hazla crecer con las monedas de tus tareas y deberes', color: palette.mint },
];
const SECTIONS = [
  { title: 'Crea lo tuyo ✨', items: CREATE },
  { title: 'Con tus amigos 🤝', items: SOCIAL },
];

const open = (id: string, resume = false) => router.push(`/app/arcade/${id}${resume ? '?continue=1' : ''}` as Href);

export default function ArcadeHub() {
  const store = useArcade();
  const reduced = useReducedMotion();
  // ~40 cards with an endless animation each: on phones they cost battery and scroll smoothness, and the hub
  // stays mounted under the open game, so they would also run during the whole game
  const focused = useIsFocused();
  const still = Platform.OS !== 'web' || !focused;
  const [cat, setCat] = useState<Category | 'all' | 'new' | 'chars'>('all');
  const [gridW, setGridW] = useState(0);
  const list = cat === 'all' ? GAMES : cat === 'new' ? GAMES.filter((g) => g.isNew) : cat === 'chars' ? GAMES.filter((g) => g.thumb) : GAMES.filter((g) => g.category === cat);
  const newCount = GAMES.filter((g) => g.isNew).length;
  const cols = gridW < 520 ? 2 : gridW < 760 ? 3 : gridW < 1000 ? 4 : 5;
  const gap = 14;
  const cardW = gridW ? Math.floor((gridW - gap * (cols - 1) - 4) / cols) : 0;
  const daily = gameOfTheDay();
  const savedGames = GAMES.filter((g) => g.savable && store.saved[g.id]);
  const sound = store.settings.sound && store.settings.haptics;

  return (
    <Screen
      title="Arcade"
      subtitle="Juegos sin internet 🎮"
      maxWidth={1100}
      actions={<IconButton icon={sound ? Volume2 : VolumeX} label={sound ? 'Silenciar sonido y vibración' : 'Activar sonido y vibración'} onPress={() => setSettings({ sound: !sound, haptics: !sound })} />}
    >
      <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)}>
        <Card tint={palette.sunshine} lift={5} padded={false} onPress={() => open(daily.id)} accessibilityLabel={`Juego del día: ${daily.title}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}>
            <View style={{ width: 76, height: 76, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: daily.color, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-5deg' }] }}>
              <Text style={{ fontSize: 44, lineHeight: 52 }}>{daily.emoji}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="tiny" color={palette.ink}>
                ⭐ JUEGO DEL DÍA
              </Text>
              <Text variant="h2" color={palette.ink}>
                {daily.title}
              </Text>
              <Text variant="small" color={palette.ink} numberOfLines={2}>
                {daily.tagline} · {playerBadges(daily)[0]}
              </Text>
            </View>
            <Text variant="h2" color={palette.ink}>
              ▶
            </Text>
          </View>
        </Card>
      </Animated.View>

      {SECTIONS.map((sec) => (
        <View key={sec.title} style={{ gap: 8 }}>
          <Text variant="h3">{sec.title}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {sec.items.map((it, i) => (
              <Animated.View key={it.href} entering={reduced ? undefined : FadeInDown.delay(80 + i * 70).springify().damping(14).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 260 }}>
                <Card tint={it.color} lift={4} padded={false} onPress={() => router.push(it.href as Href)} accessibilityLabel={`${it.title}: ${it.text}`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
                    <View style={{ width: 60, height: 60, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: i % 2 ? '4deg' : '-4deg' }] }}>
                      <Text style={{ fontSize: 34, lineHeight: 42 }}>{it.emoji}</Text>
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="tiny" color={palette.ink}>
                        NUEVO
                      </Text>
                      <Text variant="h3" color={palette.ink}>
                        {it.title}
                      </Text>
                      <Text variant="small" color={palette.ink} numberOfLines={2}>
                        {it.text}
                      </Text>
                    </View>
                  </View>
                </Card>
              </Animated.View>
            ))}
          </View>
        </View>
      ))}

      {savedGames.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text variant="h3">Sigue donde quedaste</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {savedGames.map((g) => (
              <Chip key={g.id} label={`${g.emoji} ${g.title}`} color={g.color} onPress={() => open(g.id, true)} />
            ))}
          </ScrollView>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {CATEGORIES.slice(0, 1).map((c) => (
          <Chip key={c.value} label={c.label} selected={cat === c.value} onPress={() => setCat(c.value)} />
        ))}
        {newCount > 0 && <Chip label={`✨ Nuevos (${newCount})`} color={palette.sunshine} selected={cat === 'new'} onPress={() => setCat('new')} />}
        {newCount > 0 && <Chip label="🐼 Con personajes" selected={cat === 'chars'} onPress={() => setCat('chars')} />}
        {CATEGORIES.slice(1).map((c) => (
          <Chip key={c.value} label={c.label} selected={cat === c.value} onPress={() => setCat(c.value)} />
        ))}
      </ScrollView>

      <View onLayout={(e) => setGridW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap, paddingBottom: 8 }}>
        <StillCharacters.Provider value={still}>
        {cardW > 0 &&
          list.map((g, i) => (
            <Animated.View key={`${cat}-${g.id}`} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 12) * 55).springify().damping(16).stiffness(220).mass(1)}>
              <GameCard still={still} index={i} def={g} width={cardW} stats={store.stats[g.id]} saved={!!(g.savable && store.saved[g.id])} onPress={() => open(g.id)} onContinue={() => open(g.id, true)} />
            </Animated.View>
          ))}
        </StillCharacters.Provider>
      </View>
      {!list.length && <EmptyState emoji="🕹️" title="Pronto habrá más" message="Estamos preparando juegos nuevos para esta categoría." />}
    </Screen>
  );
}
