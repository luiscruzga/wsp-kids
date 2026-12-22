/** Create or edit a club: name, emoji and color with a live crest preview. */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Button, Text, TextField, useToast } from '@/components/ui';
import { useClubMutations } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ClubColor, ClubDetail } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

import { CLUB_COLORS, CLUB_EMOJIS, ClubCrest } from './ui';

export function ClubForm({ visible, club, onClose }: { visible: boolean; club?: ClubDetail | null; onClose: () => void }) {
  const { theme } = useTheme();
  const toast = useToast();
  const m = useClubMutations();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🐼');
  const [color, setColor] = useState<ClubColor>('tangerine');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(club?.name ?? '');
    setEmoji(club?.emoji ?? '🐼');
    setColor(club?.color ?? 'tangerine');
    setError(null);
  }, [visible, club]);

  const clean = name.trim().replace(/\s+/g, ' ');
  const busy = m.create.isPending || m.update.isPending;
  const save = async () => {
    if (clean.length < 2 || busy) return;
    setError(null);
    const doneTitle = club ? '¡Club actualizado!' : '¡Tu club está listo! 🎉';
    const doneMessage = club ? undefined : 'Ahora invita a tus amigos.';
    try {
      if (club) await m.update.mutateAsync({ id: club.id, name: clean, emoji, color });
      else await m.create.mutateAsync({ name: clean, emoji, color });
      toast.success(doneTitle, doneMessage);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={club ? 'Editar club' : 'Crear mi club'}
      subtitle={club ? undefined : 'Elige un nombre, un emoji y un color'}
      maxWidth={460}
      footer={<Button label={club ? 'Guardar' : '¡Crear club!'} full loading={busy} disabled={clean.length < 2} onPress={save} />}
    >
      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 4 }}>
        <ClubCrest emoji={emoji} color={color} size={88} />
        <Text variant="h3" center numberOfLines={1}>
          {clean || 'Nombre del club'}
        </Text>
      </View>
      <TextField label="Nombre del club" value={name} onChangeText={setName} maxLength={30} placeholder="Los pandas veloces" autoFocus={!club} error={error ?? undefined} onSubmitEditing={save} returnKeyType="done" />
      <View style={{ gap: 6 }}>
        <Text variant="bodyBold">Color</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {CLUB_COLORS.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setColor(c.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: color === c.id }}
              accessibilityLabel={`Color ${c.label}`}
              style={{
                width: 40,
                height: 40,
                borderRadius: radius.md,
                borderWidth: color === c.id ? 3 : 2,
                borderColor: theme.colors.border,
                backgroundColor: c.hex,
                boxShadow: color === c.id ? `3px 3px 0px ${theme.colors.shadow}` : undefined,
                transform: [{ translateY: color === c.id ? -2 : 0 }],
              }}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <Text variant="bodyBold">Emoji</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {CLUB_EMOJIS.map((e) => (
            <Pressable
              key={e}
              onPress={() => setEmoji(e)}
              accessibilityRole="radio"
              accessibilityState={{ selected: emoji === e }}
              accessibilityLabel={`Emoji ${e}`}
              style={{
                width: 42,
                height: 42,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: emoji === e ? theme.colors.border : 'transparent',
                backgroundColor: emoji === e ? theme.colors.surfaceAlt : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 24, lineHeight: 30 }}>{e}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </AppModal>
  );
}
