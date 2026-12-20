import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Card, PandiLoader, Text } from '@/components/ui';
import { formatCountdown } from '@/lib/format';
import { palette } from '@/theme/tokens';
import { ProgressBar } from '../ui/kit';

const STEPS = [
  '📖 Leyendo las páginas…',
  '🔎 Buscando las ideas importantes…',
  '📝 Anotando palabras nuevas…',
  '❓ Inventando preguntas…',
  '🧩 Armando el memorice…',
  '🐉 Dibujando monstruos para la aventura…',
  '✅ Revisando que todo esté correcto…',
];

/** Friendly progress while the API generates a pack (usually 1–2 minutes). */
export function Generating({ since }: { since: string }) {
  const start = new Date(since).getTime() || Date.now();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.floor((now - start) / 1000));
  const i = Math.min(STEPS.length - 1, Math.floor(secs / 9));
  // eases toward 95% over ~2 minutes
  const progress = Math.min(0.95, 1 - Math.exp(-secs / 45));
  return (
    <Card lift={4} tint={palette.sunshine}>
      <View style={{ alignItems: 'center', gap: 14, paddingVertical: 8 }}>
        <PandiLoader size={72} caption={false} />
        <Animated.View key={i} entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
          <Text variant="h3" color={palette.ink} center>
            {STEPS[i]}
          </Text>
        </Animated.View>
        <ProgressBar value={progress} color={palette.tangerine} style={{ width: '100%', maxWidth: 360 }} />
        <Text variant="small" color={palette.ink} center>
          {formatCountdown(secs)} · Suele tardar uno o dos minutos. Puedes salir: el material seguirá creándose.
        </Text>
      </View>
    </Card>
  );
}
