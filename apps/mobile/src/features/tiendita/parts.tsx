/** Shared pieces of the shop screens: coin pill, stage steps and the upgrade tile. */
import { Check, Eye, EyeOff, Lock } from 'lucide-react-native';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import type { TycoonCatalog, TycoonItem, TycoonState } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { ItemStatus } from './logic';

export function Coins({ n, size = 'md' }: { n: number; size?: 'sm' | 'md' | 'lg' }) {
  const fs = size === 'lg' ? 30 : size === 'md' ? 16 : 13;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Text style={{ fontSize: fs, lineHeight: fs * 1.25 }}>🪙</Text>
      <Text variant={size === 'lg' ? 'h1' : size === 'md' ? 'bodyBold' : 'small'} color={palette.ink}>
        {formatNumber(n)}
      </Text>
    </View>
  );
}

/** Carrito → Puesto → Local → Tienda → Gran tienda. */
export function StageSteps({ catalog, stage }: { catalog: TycoonCatalog; stage: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }} accessible accessibilityLabel={`Etapa ${stage + 1} de ${catalog.stages.length}: ${catalog.stages[stage]?.name}`}>
      {catalog.stages.map((s, i) => (
        <View key={s.stage} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: i === stage ? palette.sunshine : i < stage ? palette.mint : theme.colors.surfaceAlt, opacity: i > stage ? 0.6 : 1 }}>
            <Text variant="tiny" color={i <= stage ? palette.ink : theme.colors.textMuted}>
              {s.emoji} {s.name}
            </Text>
          </View>
          {i < catalog.stages.length - 1 && (
            <Text variant="tiny" muted>
              ›
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

export function ItemTile({
  item,
  status,
  hidden,
  busy,
  onBuy,
  onToggle,
}: {
  item: TycoonItem;
  status: ItemStatus;
  hidden: boolean;
  busy: boolean;
  onBuy: () => void;
  onToggle?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const owned = status.kind === 'owned';
  const locked = status.kind === 'locked';
  return (
    <Card padded={false} lift={owned ? 2 : 4} tint={owned ? palette.mint : undefined} style={{ opacity: locked ? 0.75 : 1 }}>
      <View style={{ padding: 10, gap: 6, alignItems: 'center', minHeight: 150, justifyContent: 'space-between' }}>
        <View style={{ width: 54, height: 54, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: owned ? palette.cream : c.surfaceAlt, alignItems: 'center', justifyContent: 'center', opacity: hidden ? 0.5 : 1 }}>
          <Text style={{ fontSize: 30, lineHeight: 38 }}>{item.emoji}</Text>
        </View>
        <Text variant="small" center numberOfLines={2} color={owned ? palette.ink : c.text} style={{ fontFamily: 'Nunito_800ExtraBold' }}>
          {item.name}
        </Text>
        {owned ? (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Check size={16} color={palette.ink} strokeWidth={3} />
              <Text variant="tiny" color={palette.ink}>
                ¡Lo tienes!
              </Text>
            </View>
            {onToggle && <Button label={hidden ? 'Mostrar' : 'Guardar'} icon={hidden ? Eye : EyeOff} size="sm" variant="secondary" onPress={onToggle} accessibilityLabel={hidden ? `Mostrar ${item.name} en la tiendita` : `Guardar ${item.name}`} />}
          </View>
        ) : locked ? (
          <View style={{ alignItems: 'center', gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Lock size={13} color={c.textMuted} strokeWidth={3} />
              <Coins n={item.cost} size="sm" />
            </View>
            <Text variant="tiny" muted center numberOfLines={2}>
              {status.why}
            </Text>
          </View>
        ) : status.kind === 'poor' ? (
          <View style={{ alignItems: 'center', gap: 2 }}>
            <Coins n={item.cost} />
            <Text variant="tiny" muted center>
              Te faltan {formatNumber(status.missing)}
            </Text>
          </View>
        ) : (
          <Button label={formatNumber(item.cost)} size="sm" variant="sunshine" loading={busy} onPress={onBuy} accessibilityLabel={`Comprar ${item.name} por ${item.cost} monedas`} style={{ alignSelf: 'stretch' }} />
        )}
      </View>
    </Card>
  );
}

/** Read-only summary line used by the friend and parent views. */
export const shopLine = (catalog: TycoonCatalog, state: TycoonState) => {
  const shop = catalog.shops.find((s) => s.id === state.shop) ?? catalog.shops[0]!;
  return `${shop.emoji} ${state.name ?? shop.name} · ${state.stageName} · ${state.owned.length} de ${state.total} mejoras`;
};
