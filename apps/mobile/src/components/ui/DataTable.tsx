/**
 * Server-driven data table: pagination, sortable columns, resizable columns (drag the
 * header edge — mouse or touch), page-size selector, filter slot and skeleton rows.
 */
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { IconButton } from './Button';
import { EmptyState, Segmented } from './Controls';
import { Skeleton } from './Skeleton';
import { Text } from './Text';

export interface Column<T> {
  key: string;
  title: string;
  width: number;
  minWidth?: number;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => ReactNode;
}

export interface SortState {
  key: string;
  order: 'asc' | 'desc';
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (p: number) => void;
  onPageSizeChange?: (s: number) => void;
  sort?: SortState;
  onSortChange?: (s: SortState) => void;
  filters?: ReactNode;
  onRowPress?: (row: T) => void;
  emptyTitle?: string;
  emptyMessage?: string;
}

function ResizeHandle({ onResize }: { onResize: (dx: number, end: boolean) => void }) {
  const { theme } = useTheme();
  const [active, setActive] = useState(false);
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(1)
    .onBegin(() => setActive(true))
    .onUpdate((e) => onResize(e.translationX, false))
    .onEnd((e) => onResize(e.translationX, true))
    .onFinalize(() => setActive(false));
  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityLabel="Ajustar ancho de columna"
        style={[styles.handle, { cursor: 'col-resize' } as any]}
        hitSlop={{ left: 6, right: 6 }}
      >
        <View style={{ width: 3, height: '60%', borderRadius: 2, backgroundColor: active ? theme.colors.primary : theme.colors.borderSoft }} />
      </View>
    </GestureDetector>
  );
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  filters,
  onRowPress,
  emptyTitle = 'Sin resultados',
  emptyMessage = 'Prueba cambiando los filtros.',
}: DataTableProps<T>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [widths, setWidths] = useState<Record<string, number>>(() => Object.fromEntries(columns.map((col) => [col.key, col.width])));
  const base = useRef<Record<string, number>>({});
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const tableWidth = columns.reduce((s, col) => s + (widths[col.key] ?? col.width), 0);

  const resize = (col: Column<T>) => (dx: number, end: boolean) => {
    if (base.current[col.key] === undefined) base.current[col.key] = widths[col.key] ?? col.width;
    const next = Math.max(col.minWidth ?? 70, base.current[col.key] + dx);
    setWidths((w) => ({ ...w, [col.key]: next }));
    if (end) delete base.current[col.key];
  };

  const toggleSort = (col: Column<T>) => {
    if (!col.sortable || !onSortChange) return;
    if (sort?.key === col.key) onSortChange({ key: col.key, order: sort.order === 'asc' ? 'desc' : 'asc' });
    else onSortChange({ key: col.key, order: 'desc' });
  };

  return (
    <View style={{ gap: 12 }}>
      {filters && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>{filters}</View>}
      <View style={[styles.frame, { borderColor: c.border, backgroundColor: c.surface, boxShadow: `4px 4px 0px ${c.shadow}` }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ minWidth: '100%' }}>
          <View style={{ width: Math.max(tableWidth, 1), minWidth: '100%' as any }}>
            <View style={[styles.headRow, { backgroundColor: c.surfaceAlt, borderBottomColor: c.border }]} accessibilityRole="header">
              {columns.map((col) => {
                const w = widths[col.key] ?? col.width;
                const active = sort?.key === col.key;
                const SortIcon = active ? (sort!.order === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <View key={col.key} style={[styles.headCell, { width: w }]}>
                    <Pressable
                      disabled={!col.sortable}
                      onPress={() => toggleSort(col)}
                      accessibilityRole="button"
                      accessibilityLabel={col.sortable ? `Ordenar por ${col.title}` : col.title}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start' }}
                    >
                      <Text variant="tiny" numberOfLines={1} color={active ? c.primary : c.textMuted}>
                        {col.title.toUpperCase()}
                      </Text>
                      {col.sortable && <SortIcon size={13} color={active ? c.primary : c.textMuted} strokeWidth={2.6} />}
                    </Pressable>
                    <ResizeHandle onResize={resize(col)} />
                  </View>
                );
              })}
            </View>
            {loading && !rows.length
              ? Array.from({ length: Math.min(pageSize, 8) }, (_, i) => (
                  <View key={i} style={[styles.row, { borderBottomColor: c.borderSoft }]}>
                    {columns.map((col) => (
                      <View key={col.key} style={[styles.cell, { width: widths[col.key] ?? col.width }]}>
                        <Skeleton width="80%" height={12} />
                      </View>
                    ))}
                  </View>
                ))
              : rows.map((row, i) => (
                  <Pressable
                    key={rowKey(row)}
                    disabled={!onRowPress}
                    onPress={() => onRowPress?.(row)}
                    style={({ pressed, hovered }: any) => [
                      styles.row,
                      { borderBottomColor: c.borderSoft, backgroundColor: pressed || hovered ? c.surfaceAlt : i % 2 ? c.bgAlt + '55' : 'transparent', opacity: loading ? 0.6 : 1 },
                    ]}
                  >
                    {columns.map((col) => (
                      <View key={col.key} style={[styles.cell, { width: widths[col.key] ?? col.width, alignItems: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start' }]}>
                        {col.render(row)}
                      </View>
                    ))}
                  </Pressable>
                ))}
          </View>
        </ScrollView>
        {!loading && !rows.length && <EmptyState emoji="🔍" title={emptyTitle} message={emptyMessage} />}
        <View style={[styles.footer, { borderTopColor: c.border }]}>
          <Text variant="small" muted>
            {total ? `${formatNumber((page - 1) * pageSize + 1)}–${formatNumber(Math.min(page * pageSize, total))} de ${formatNumber(total)}` : '0 resultados'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {onPageSizeChange && (
              <View style={{ width: 170 }}>
                <Segmented
                  options={[10, 20, 50].map((n) => ({ value: String(n), label: String(n) }))}
                  value={String(pageSize)}
                  onChange={(v) => onPageSizeChange(Number(v))}
                />
              </View>
            )}
            <IconButton icon={ChevronsLeft} label="Primera página" size={36} onPress={() => onPageChange(1)} variant={page <= 1 ? 'ghost' : 'secondary'} />
            <IconButton icon={ChevronLeft} label="Página anterior" size={36} onPress={() => page > 1 && onPageChange(page - 1)} variant={page <= 1 ? 'ghost' : 'secondary'} />
            <Text variant="bodyBold" style={{ minWidth: 64, textAlign: 'center' }}>
              {page} / {totalPages}
            </Text>
            <IconButton icon={ChevronRight} label="Página siguiente" size={36} onPress={() => page < totalPages && onPageChange(page + 1)} variant={page >= totalPages ? 'ghost' : 'secondary'} />
            <IconButton icon={ChevronsRight} label="Última página" size={36} onPress={() => onPageChange(totalPages)} variant={page >= totalPages ? 'ghost' : 'secondary'} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 2, borderRadius: radius.lg, overflow: 'hidden' },
  headRow: { flexDirection: 'row', borderBottomWidth: 2, height: 44 },
  headCell: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12 },
  handle: { width: 14, height: '100%', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', borderBottomWidth: 1, minHeight: 52 },
  cell: { paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', padding: 12, borderTopWidth: 2 },
});
