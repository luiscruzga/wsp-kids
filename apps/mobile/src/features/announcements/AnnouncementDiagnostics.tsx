/** Perfil → "Diagnóstico de comunicados": the last steps on this phone (only when there are any). */
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import { readTrace } from './player';

export function AnnouncementDiagnostics() {
  const [lines, setLines] = useState<string[] | null>(null);
  if (!lines) return <Button label="🔧 Diagnóstico de comunicados" variant="ghost" size="sm" onPress={async () => setLines(await readTrace())} />;
  return (
    <Card>
      <View style={{ gap: 4 }}>
        <Text variant="bodyBold">🔧 Diagnóstico de comunicados</Text>
        {lines.length === 0 ? (
          <Text variant="small" muted>
            Todavía no ha llegado ningún comunicado a este celular.
          </Text>
        ) : (
          lines
            .slice()
            .reverse()
            .map((l, i) => (
              <Text key={i} variant="tiny" muted selectable>
                {l}
              </Text>
            ))
        )}
        <Button label="Actualizar" variant="ghost" size="sm" onPress={async () => setLines(await readTrace())} />
      </View>
    </Card>
  );
}
