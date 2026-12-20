import { useEffect, useState } from 'react';

import { formatNumber, parseNumber } from '@/lib/format';
import { Text } from './Text';
import { TextField, type TextFieldProps } from './TextField';

export interface NumberFieldProps extends Omit<TextFieldProps, 'value' | 'onChangeText' | 'type'> {
  value: number | null;
  onChangeValue: (v: number | null) => void;
  /** Chilean pesos: "$" prefix and no decimals. */
  money?: boolean;
  min?: number;
  max?: number;
  suffix?: string;
}

/** Numeric input that shows thousands separators while typing ("12.500"). */
export function NumberField({ value, onChangeValue, money, min, max, suffix, ...rest }: NumberFieldProps) {
  const fmt = (n: number) => (money ? `$${formatNumber(n)}` : formatNumber(n));
  const [text, setText] = useState(value === null ? '' : fmt(value));

  useEffect(() => {
    const parsed = parseNumber(text);
    if (parsed !== value) setText(value === null ? '' : fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <TextField
      {...rest}
      type="number"
      value={text}
      onChangeText={(raw) => {
        const digits = raw.replace(/\D/g, '');
        if (!digits) {
          setText('');
          onChangeValue(null);
          return;
        }
        let n = Number(digits);
        if (max !== undefined) n = Math.min(n, max);
        setText(fmt(n));
        onChangeValue(n);
      }}
      onBlur={(e) => {
        if (min !== undefined && value !== null && value < min) onChangeValue(min);
        rest.onBlur?.(e);
      }}
      right={
        money || suffix ? (
          <Text variant="bodyBold" muted>
            {money ? 'CLP' : suffix}
          </Text>
        ) : undefined
      }
      icon={rest.icon}
      placeholder={rest.placeholder ?? (money ? '$0' : '0')}
      inputStyle={money ? { fontVariant: ['tabular-nums'] } : undefined}
    />
  );
}

export function MoneyField(props: Omit<NumberFieldProps, 'money'>) {
  return <NumberField {...props} money />;
}
