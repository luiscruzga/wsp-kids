import { Undo2, Wand2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { formatClock, HudRow, StatPill, useGameClock, useStage } from '../../ui/kit';
import { CARD_RATIO, CardSlot, CardView, SuitGlyph } from '../cartas/CardView';
import { cardName, SUIT_NAMES } from '../cartas/deck';
import { autoFinishStep, autoTarget, canAutoFinish, cardsAt, deal, drawStock, hasMoves, isWon, move, type KlondikeState, type Source, type Target } from './logic';

const sameSource = (a: Source | null, b: Source) => !!a && a.t === b.t && (a.t === 'waste' || (a as { i: number }).i === (b as { i: number }).i) && (a.t !== 'tab' || a.idx === (b as { idx: number }).idx);

function Solitario({ setup, resume, onSave, onFinish, paused, fx }: GameProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const initial = resume as KlondikeState | undefined;
  const [st, setSt] = useState<KlondikeState>(() => initial ?? deal(setup.seed, setup.variant === '3' ? 3 : 1));
  const [history, setHistory] = useState<KlondikeState[]>([]);
  const [sel, setSel] = useState<Source | null>(null);
  const [auto, setAuto] = useState(false);
  const won = isWon(st);
  const [secs] = useGameClock(paused, !won, initial?.time ?? 0);
  const done = useRef(false);

  const commit = (next: KlondikeState, toFound = false) => {
    if (next === st) return false;
    setHistory((h) => [...h.slice(-80), st]);
    setSt(next);
    setSel(null);
    if (toFound) fx.good();
    else fx.tap();
    if (!isWon(next)) onSave({ ...next, time: secs });
    return true;
  };

  useEffect(() => {
    if (!won || done.current) return;
    done.current = true;
    onSave(null);
    fx.win();
    const stars = st.moves <= 110 ? 3 : st.moves <= 170 ? 2 : 1;
    const t = setTimeout(() => onFinish({ won: true, time: secs, stars, score: st.moves, summary: `¡Ordenaste todas las cartas en ${formatClock(secs)} y ${st.moves} movidas!` }), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);

  // Auto finish animation
  useEffect(() => {
    if (!auto || paused || won) return;
    const t = setTimeout(() => {
      const next = autoFinishStep(st);
      if (next === st) setAuto(false);
      else {
        setSt(next);
        fx.tap();
      }
    }, 110);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, st, paused]);

  const tapSource = (src: Source) => {
    if (paused || auto) return;
    if (sel) {
      if (sameSource(sel, src)) return setSel(null);
      const to: Target | null = src.t === 'tab' ? { t: 'tab', i: src.i } : src.t === 'found' ? { t: 'found', i: src.i } : null;
      if (to && commit(move(st, sel, to), to.t === 'found')) return;
    }
    const cards = cardsAt(st, src);
    if (!cards.length) return setSel(null);
    const tgt = autoTarget(st, src);
    if (tgt && commit(move(st, src, tgt), tgt.t === 'found')) return;
    setSel(src);
    fx.bad();
  };
  const tapTarget = (to: Target) => {
    if (paused || auto || !sel) return;
    if (!commit(move(st, sel, to), to.t === 'found')) {
      setSel(null);
      fx.bad();
    }
  };
  const tapStock = () => {
    if (paused || auto) return;
    commit(drawStock(st));
  };
  const undo = () => {
    if (!history.length || auto) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setSt({ ...prev, moves: st.moves + 1 });
    setSel(null);
    onSave({ ...prev, time: secs });
  };

  // Layout
  const W = stage.width || 360;
  const H = stage.height || 640;
  const gap = W < 420 ? 4 : 8;
  const cw = Math.floor(Math.min(92, (W - 6 * gap) / 7));
  const ch = Math.round(cw * CARD_RATIO);
  const topH = ch + 12;
  const avail = H - topH - 8;
  const compact = cw < 60;
  const wasteShown = st.draw === 3 ? st.waste.slice(-3) : st.waste.slice(-1);
  const stuck = !won && !hasMoves(st);

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 6 }}>
      <HudRow>
        <StatPill label="Tiempo" value={formatClock(secs)} icon="⏱" />
        <StatPill label="Movidas" value={st.moves} icon="👣" />
        <Button icon={Undo2} label="Deshacer" size="sm" variant="secondary" onPress={undo} disabled={!history.length || auto} />
        {canAutoFinish(st) && !auto && <Button icon={Wand2} label="Terminar solito" size="sm" variant="sunshine" onPress={() => setAuto(true)} />}
      </HudRow>
      {stuck && (
        <Text variant="small" muted center>
          No quedan movidas 😅 Prueba deshacer o empieza otra partida.
        </Text>
      )}
      {!!sel && (
        <Text variant="small" color={c.primary} center>
          Toca dónde quieres dejar la carta 👇
        </Text>
      )}
      <View style={{ flex: 1 }} onLayout={stage.onLayout}>
        {/* Top row: stock, waste, foundations */}
        <View style={{ flexDirection: 'row', gap, height: topH, alignSelf: 'center' }}>
          {st.stock.length ? (
            <CardView card={-1} width={cw} onPress={tapStock} label={`Mazo: ${st.stock.length} cartas. Toca para dar vuelta`} />
          ) : (
            <CardSlot width={cw} label="Dar vuelta el mazo otra vez" onPress={tapStock}>
              <Text style={{ fontSize: cw * 0.4 }}>{st.waste.length ? '🔄' : ''}</Text>
            </CardSlot>
          )}
          <View style={{ width: cw * 2 + gap, height: ch }}>
            {wasteShown.map((card, k) => {
              const isTop = k === wasteShown.length - 1;
              return (
                <View key={card} style={{ position: 'absolute', left: k * cw * 0.32 }}>
                  <CardView
                    card={card}
                    width={cw}
                    compact={compact}
                    selected={isTop && sel?.t === 'waste'}
                    onPress={isTop ? () => tapSource({ t: 'waste' }) : undefined}
                    onLongPress={isTop ? () => setSel({ t: 'waste' }) : undefined}
                  />
                </View>
              );
            })}
          </View>
          {[0, 1, 2, 3].map((i) => {
            const f = st.found[i];
            return f.length ? (
              <CardView
                key={i}
                card={f[f.length - 1]}
                width={cw}
                compact={compact}
                selected={sel?.t === 'found' && sel.i === i}
                onPress={() => (sel ? tapTarget({ t: 'found', i }) : tapSource({ t: 'found', i }))}
                onLongPress={() => setSel({ t: 'found', i })}
                label={`Base de ${SUIT_NAMES[i]}: ${cardName(f[f.length - 1])}`}
              />
            ) : (
              <CardSlot key={i} width={cw} label={`Base de ${SUIT_NAMES[i]}, vacía`} onPress={() => tapTarget({ t: 'found', i })} highlight={!!sel}>
                <View style={{ opacity: 0.45 }}>
                  <SuitGlyph suit={i} size={cw * 0.5} />
                </View>
              </CardSlot>
            );
          })}
        </View>

        {/* Tableau */}
        <View style={{ flexDirection: 'row', gap, alignSelf: 'center', flex: 1 }}>
          {st.tableau.map((col, i) => {
            const downOff = Math.max(5, Math.round(cw * 0.16));
            const n = col.up.length;
            const ideal = Math.round(cw * (compact ? 0.48 : 0.4));
            const upOff = n > 1 ? Math.max(12, Math.min(ideal, (avail - ch - col.down.length * downOff) / (n - 1))) : ideal;
            const height = col.down.length * downOff + Math.max(0, n - 1) * upOff + ch;
            return (
              <Pressable
                key={i}
                onPress={() => (col.up.length ? tapSource({ t: 'tab', i, idx: col.up.length - 1 }) : tapTarget({ t: 'tab', i }))}
                accessibilityLabel={col.up.length ? `Columna ${i + 1}` : `Columna ${i + 1} vacía`}
                style={{ width: cw, height: Math.max(height, ch) }}
              >
                {!col.down.length && !col.up.length && <CardSlot width={cw} label={`Columna ${i + 1} vacía`} highlight={!!sel} />}
                {col.down.map((card, k) => (
                  <View key={`d${card}`} style={{ position: 'absolute', top: k * downOff }}>
                    <CardView card={-1} width={cw} />
                  </View>
                ))}
                {col.up.map((card, k) => {
                  const src: Source = { t: 'tab', i, idx: k };
                  const selected = sel?.t === 'tab' && sel.i === i && k >= sel.idx;
                  return (
                    <View key={card} style={{ position: 'absolute', top: col.down.length * downOff + k * upOff }}>
                      <CardView card={card} width={cw} compact={compact} selected={selected} onPress={() => tapSource(src)} onLongPress={() => setSel(src)} label={`${cardName(card)}, columna ${i + 1}`} />
                    </View>
                  );
                })}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'solitario',
  title: 'Solitario',
  tagline: 'Ordena las cartas de la A a la K',
  emoji: '🂡',
  color: palette.mint,
  category: 'cartas',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Meta: llevar todas las cartas a las 4 bases de arriba, de la A a la K y de la misma pinta.',
    'En las columnas apila cartas en orden hacia abajo (K, Q, J, 10…) alternando colores: cálido (♥ ♦) y frío (♣ ♠).',
    'Toca una carta y se mueve sola al mejor lugar. Si quieres elegir tú, mantenla presionada y toca dónde dejarla.',
    'En una columna vacía solo puede ir una K.',
    'Toca el mazo para sacar cartas nuevas. ¡Puedes deshacer cuando quieras!',
  ],
  component: Solitario,
  difficulty: false,
  variants: { label: 'Sacar del mazo', options: [{ value: '1', label: 'De a 1 carta' }, { value: '3', label: 'De a 3 cartas' }], default: '1' },
  scoring: 'time',
  savable: true,
};
