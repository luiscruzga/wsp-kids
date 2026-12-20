import { Download, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { AppModal, Button, Text, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { autoUpdateEnabled, checkForUpdate, downloadApk, installApk, openReleasePage, type UpdateInfo } from '@/lib/update-service';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export function UpdatePanel({ info, onClose }: { info: UpdateInfo; onClose: () => void }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [progress, setProgress] = useState<number | null>(null);

  const start = async () => {
    if (!info.apkUrl) return openReleasePage();
    try {
      setProgress(0);
      const file = await downloadApk(info.apkUrl, info.latestVersion, setProgress);
      await installApk(file);
    } catch (e) {
      toast.error('No se pudo actualizar', errorMessage(e));
      setProgress(null);
      openReleasePage(info.apkUrl);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Sparkles size={22} color={theme.colors.primary} />
        <Text variant="bodyBold">
          v{info.currentVersion} → v{info.latestVersion}
          {info.publishedAt ? ` · ${formatDate(info.publishedAt)}` : ''}
        </Text>
      </View>
      {!!info.releaseNotes && (
        <ScrollView style={{ maxHeight: 200, padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.borderSoft, backgroundColor: theme.colors.surfaceAlt }}>
          <Text variant="small">{info.releaseNotes}</Text>
        </ScrollView>
      )}
      {progress !== null && (
        <View style={{ gap: 6 }}>
          <View style={{ height: 16, borderRadius: 8, borderWidth: 2, borderColor: theme.colors.border, overflow: 'hidden', backgroundColor: theme.colors.surfaceAlt }}>
            <View style={{ width: `${Math.round(progress * 100)}%`, height: '100%', backgroundColor: theme.colors.success }} />
          </View>
          <Text variant="small" muted center>
            Descargando… {Math.round(progress * 100)}%
          </Text>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Más tarde" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
        <Button label="Actualizar" icon={Download} onPress={start} loading={progress !== null && progress < 1} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

export function UpdatePrompt() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    (async () => {
      if (!(await autoUpdateEnabled())) return;
      const res = await checkForUpdate();
      if (res.hasUpdate) setInfo(res);
    })();
  }, []);
  if (!info) return null;
  return (
    <AppModal visible onClose={() => setInfo(null)} title="¡Nueva versión de Pandi!" subtitle="Trae mejoras y arreglos. Tarda menos de un minuto." maxWidth={440}>
      <UpdatePanel info={info} onClose={() => setInfo(null)} />
    </AppModal>
  );
}
