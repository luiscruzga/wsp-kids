/**
 * Lightweight chart kit (react-native-svg + reanimated), styled like the rest of Pandi:
 * ink outlines, candy fills, hard shadows. Touch/hover a datum to see its value.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import { Text } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

function useWidth(initial = 300) {
  const [w, setW] = useState(initial);
  return { width: w, onLayout: (e: LayoutChangeEvent) => setW(Math.max(120, e.nativeEvent.layout.width)) };
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {items.map((it) => (
        <View key={it.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: it.color, borderWidth: 1.5, borderColor: palette.ink }} />
          <Text variant="small" muted>
            {it.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Stacked daily bars: total vs flagged. */
export function StackedBars({
  data,
  height = 180,
  labels = { a: 'Mensajes', b: 'Alertas' },
}: {
  data: { date: string; a: number; b: number }[];
  height?: number;
  labels?: { a: string; b: string };
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.a));
  const gap = data.length > 20 ? 3 : 6;
  const barW = Math.max(4, (width - gap * (data.length - 1)) / Math.max(1, data.length));
  const active = sel !== null ? data[sel] : null;

  return (
    <View style={{ gap: 10 }} onLayout={onLayout}>
      <View style={{ height: 22 }}>
        {active ? (
          <Text variant="small">
            {formatDate(active.date)} · {formatNumber(active.a)} {labels.a.toLowerCase()} · {formatNumber(active.b)} {labels.b.toLowerCase()}
          </Text>
        ) : (
          <Legend items={[{ label: labels.a, color: palette.sky }, { label: labels.b, color: palette.tangerine }]} />
        )}
      </View>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap }}>
        {data.map((d, i) => {
          const h = (d.a / max) * (height - 8);
          const hb = d.a ? (Math.min(d.b, d.a) / d.a) * h : 0;
          return (
            <Pressable
              key={d.date}
              onPress={() => setSel(sel === i ? null : i)}
              onHoverIn={() => setSel(i)}
              onHoverOut={() => setSel(null)}
              accessibilityLabel={`${formatDate(d.date)}: ${d.a} ${labels.a}, ${d.b} ${labels.b}`}
              style={{ width: barW, height: '100%', justifyContent: 'flex-end' }}
            >
              <Animated.View
                entering={FadeInDown.delay(i * 18).springify().damping(14).stiffness(220).mass(1)}
                style={{
                  height: Math.max(h, d.a ? 4 : 2),
                  borderRadius: Math.min(8, barW / 2),
                  backgroundColor: d.a ? palette.sky : c.borderSoft,
                  borderWidth: d.a ? 1.5 : 0,
                  borderColor: palette.ink,
                  overflow: 'hidden',
                  justifyContent: 'flex-end',
                  opacity: sel === null || sel === i ? 1 : 0.45,
                }}
              >
                {hb > 0 && <View style={{ height: hb, backgroundColor: palette.tangerine, borderTopWidth: 1.5, borderColor: palette.ink }} />}
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="tiny" muted>
          {data[0] ? formatDate(data[0].date).slice(0, 5) : ''}
        </Text>
        <Text variant="tiny" muted>
          {data.at(-1) ? formatDate(data.at(-1)!.date).slice(0, 5) : ''}
        </Text>
      </View>
    </View>
  );
}

/** Smooth area line with gradient fill and draw-in animation. */
export function AreaChart({ data, height = 160, color = palette.tangerine, label }: { data: { x: string; y: number }[]; height?: number; color?: string; label?: string }) {
  const { theme } = useTheme();
  const { width, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.y));
  const pts = data.map((d, i) => ({ x: data.length > 1 ? (i / (data.length - 1)) * (width - 12) + 6 : width / 2, y: height - 10 - (d.y / max) * (height - 26) }));

  const line = useMemo(() => {
    if (!pts.length) return '';
    let p = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const cx = (a.x + b.x) / 2;
      p += ` C ${cx} ${a.y}, ${cx} ${b.y}, ${b.x} ${b.y}`;
    }
    return p;
  }, [pts]);
  const area = pts.length ? `${line} L ${pts.at(-1)!.x} ${height} L ${pts[0].x} ${height} Z` : '';

  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [data.length, progress]);
  const dash = 4000;
  const animatedLine = useAnimatedProps(() => ({ strokeDashoffset: dash * (1 - progress.value) }));

  return (
    <View onLayout={onLayout} style={{ gap: 6 }}>
      {label && (
        <Text variant="small" muted>
          {sel !== null ? `${data[sel].x}: ${formatNumber(data[sel].y)}` : label}
        </Text>
      )}
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.45} />
            <Stop offset="1" stopColor={color} stopOpacity={0.02} />
          </LinearGradient>
        </Defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <Line key={f} x1={0} x2={width} y1={height * f} y2={height * f} stroke={theme.colors.borderSoft} strokeDasharray="4 6" />
        ))}
        <Path d={area} fill="url(#fill)" />
        <AnimatedPath d={line} fill="none" stroke={theme.colors.border} strokeWidth={5} strokeLinecap="round" strokeDasharray={dash} animatedProps={animatedLine} />
        <AnimatedPath d={line} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray={dash} animatedProps={animatedLine} />
        {pts.map((p, i) => (
          <G key={i}>
            <Circle cx={p.x} cy={p.y} r={sel === i ? 7 : 0} fill={color} stroke={theme.colors.border} strokeWidth={2} />
            <Circle cx={p.x} cy={height / 2} r={Math.max(10, width / data.length / 2)} fill="transparent" onPressIn={() => setSel(i)} onPressOut={() => setSel(null)} />
          </G>
        ))}
      </Svg>
    </View>
  );
}

/** Donut with animated sweep. */
/** Where each slice starts (0..1). At module level: the compiler doesn't allow reassigning a variable inside a render `.map`. */
function sliceStarts(data: { value: number }[], total: number) {
  const out: number[] = [];
  let acc = 0;
  for (const d of data) {
    out.push(acc);
    acc += d.value / total;
  }
  return out;
}

export function Donut({ data, size = 170, centerLabel, centerValue }: { data: { label: string; value: number; color?: string }[]; size?: number; centerLabel?: string; centerValue?: string }) {
  const { theme } = useTheme();
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const stroke = size * 0.16;
  const r = (size - stroke) / 2 - 4;
  const C = 2 * Math.PI * r;
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: 1000, easing: Easing.out(Easing.cubic) });
  }, [progress]);
  const starts = sliceStarts(data, total);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.colors.borderSoft} strokeWidth={stroke} fill="none" />
          {data.map((d, i) => {
            const frac = d.value / total;
            const start = starts[i]!;
            return <DonutSlice key={d.label} r={r} C={C} size={size} stroke={stroke} start={start} frac={frac} color={d.color ?? candy[i % candy.length]} progress={progress} border={theme.colors.border} />;
          })}
        </Svg>
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' } as any}>
          <Text variant="h1">{centerValue ?? formatNumber(total)}</Text>
          {centerLabel && (
            <Text variant="tiny" muted>
              {centerLabel}
            </Text>
          )}
        </View>
      </View>
      <View style={{ gap: 8, flex: 1, minWidth: 140 }}>
        {data.map((d, i) => (
          <View key={d.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 14, height: 14, borderRadius: 5, backgroundColor: d.color ?? candy[i % candy.length], borderWidth: 1.5, borderColor: palette.ink }} />
            <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>
              {d.label}
            </Text>
            <Text variant="bodyBold">{formatNumber(d.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function DonutSlice({ r, C, size, stroke, start, frac, color, progress, border }: { r: number; C: number; size: number; stroke: number; start: number; frac: number; color: string; progress: { value: number }; border: string }) {
  const props = useAnimatedProps(() => {
    const visible = Math.max(0, Math.min(frac, progress.value - start));
    return { strokeDasharray: [Math.max(0, visible * C - 2), C] as any };
  });
  return (
    <G rotation={start * 360} origin={`${size / 2}, ${size / 2}`}>
      <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" animatedProps={props} />
      <Line x1={size / 2 + r - stroke / 2} y1={size / 2} x2={size / 2 + r + stroke / 2} y2={size / 2} stroke={border} strokeWidth={2} />
    </G>
  );
}

/** Weekday × hour activity heatmap. */
export function Heatmap({ data }: { data: { weekday: number; hour: number; count: number }[] }) {
  const { theme } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.count));
  const grid = Array.from({ length: 7 }, (_, wd) => Array.from({ length: 24 }, (_, h) => data.find((d) => d.weekday === wd && d.hour === h)?.count ?? 0));
  const [sel, setSel] = useState<string | null>(null);
  const days = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const shade = (v: number) => {
    if (!v) return theme.colors.borderSoft;
    const t = v / max;
    return t > 0.75 ? palette.tangerine : t > 0.5 ? '#FF9466' : t > 0.25 ? palette.sunshine : '#FFE39A';
  };
  return (
    <View style={{ gap: 6 }}>
      <Text variant="small" muted>
        {sel ?? 'Toca una celda para ver el detalle'}
      </Text>
      {grid.map((row, wd) => (
        <View key={wd} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Text variant="tiny" muted style={{ width: 30 }}>
            {days[wd]}
          </Text>
          {row.map((v, h) => (
            <Pressable
              key={h}
              onPress={() => setSel(`${days[wd]} ${String(h).padStart(2, '0')}:00 — ${formatNumber(v)} mensajes`)}
              onHoverIn={() => setSel(`${days[wd]} ${String(h).padStart(2, '0')}:00 — ${formatNumber(v)} mensajes`)}
              style={{ flex: 1, aspectRatio: 1, maxWidth: 26, borderRadius: 4, backgroundColor: shade(v), borderWidth: v ? 1 : 0, borderColor: palette.ink }}
            />
          ))}
        </View>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 33 }}>
        {['00', '06', '12', '18', '23'].map((h) => (
          <Text key={h} variant="tiny" muted>
            {h}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Horizontal ranking bars (e.g. messages per friend). */
export function RankBars({ data }: { data: { label: string; value: number; secondary?: number; avatar?: React.ReactNode }[] }) {
  const { theme } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ gap: 10 }}>
      {data.map((d, i) => (
        <Animated.View key={d.label} entering={FadeIn.delay(i * 60)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {d.avatar}
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="small" numberOfLines={1}>
                {d.label}
              </Text>
              <Text variant="small">
                {formatNumber(d.value)}
                {d.secondary ? <Text variant="small" color={theme.colors.danger}>{`  ⚑ ${d.secondary}`}</Text> : null}
              </Text>
            </View>
            <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.colors.borderSoft, overflow: 'hidden' }}>
              <GrowBar to={d.value / max} color={candy[i % candy.length]} delay={i * 80} />
            </View>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

function GrowBar({ to, color, delay }: { to: number; color: string; delay: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withDelay(delay, withTiming(to, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [to, delay, w]);
  const style = { height: '100%', borderRadius: 6, backgroundColor: color, borderRightWidth: 1.5, borderColor: palette.ink } as const;
  return <Animated.View style={[style, { width: `${Math.round(to * 100)}%` }]} entering={FadeIn.delay(delay)} />;
}

/** Radial progress gauge (e.g. daily screen-time). */
export function RadialGauge({ value, max, size = 120, label, color = palette.mint, warnAbove }: { value: number; max: number; size?: number; label: string; color?: string; /** turn red above this fraction (e.g. 0.9 for limits) */ warnAbove?: number }) {
  const { theme } = useTheme();
  const stroke = 14;
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  const frac = max ? Math.min(1, value / max) : 0;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(frac, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [frac, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: C * (1 - p.value) }));
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.colors.borderSoft} strokeWidth={stroke} fill="none" />
          <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={warnAbove != null && frac > warnAbove ? palette.danger : color} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={C} animatedProps={props} />
        </Svg>
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' } as any}>
          <Text variant="h2">{Math.round(frac * 100)}%</Text>
        </View>
      </View>
      <Text variant="small" muted center>
        {label}
      </Text>
    </View>
  );
}

/** Big number tile with sticker styling. */
export function StatTile({ label, value, emoji, tint }: { label: string; value: string; emoji: string; tint: string }) {
  const { theme } = useTheme();
  return (
    <Animated.View
      entering={FadeInDown.springify().damping(15).stiffness(220).mass(1)}
      style={{
        flexGrow: 1,
        flexBasis: 150,
        backgroundColor: tint,
        borderWidth: 2,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        padding: 14,
        gap: 4,
        boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
      }}
    >
      <Text style={{ fontSize: 26 }}>{emoji}</Text>
      <Text variant="h1" color="#1E1B2E">
        {value}
      </Text>
      <Text variant="small" color="#3B3752">
        {label}
      </Text>
    </Animated.View>
  );
}
