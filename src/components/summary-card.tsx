import { useFonts } from 'expo-font';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type TextInput, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { amountParts, displayDigits } from '@/lib/workflow';
import { FormInput } from './form-scroll';
import { C, column } from './owe';

const fonts = {
  'SpaceGrotesk-Bold': require('../../assets/fonts/SpaceGrotesk-Bold.ttf'),
  'SpaceGrotesk-Medium': require('../../assets/fonts/SpaceGrotesk-Medium.ttf'),
};

// Fade each corner to the same transparent hue, keeping the centre white.
function corners(left: string, right: string) {
  const fade = (color: string) =>
    `${color} 0%, ${color}D7 25%, ${color}80 50%, ${color}28 75%, ${color}00 100%`;
  return `radial-gradient(ellipse 62% 132% at -5% -5%, ${fade(left)}), ` +
    `radial-gradient(ellipse 67% 142% at 105% -20%, ${fade(right)})`;
}

const tones = {
  brand: corners('#E4DBFF', '#DCFFC4'),
  blush: corners('#FFE1DB', '#E4DBFF'),
  mint: corners('#CEFAE2', '#DCFFC4'),
  lavender: corners('#E4DBFF', '#DDEDFC'),
  sage: corners('#E1F8E9', '#E9FAD6'),
  peach: corners('#FFE4C6', '#FFF4D3'),
};

export function SummaryCard({ tone, style, children }: {
  tone: keyof typeof tones; style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  return <View style={[s.card, { backgroundImage: tones[tone] }, style]}>{children}</View>;
}

export function CardAmount({ value, size = 49, inset = 32 }: {
  value: string; size?: number; inset?: number;
}) {
  const [loaded] = useFonts(fonts);
  const { width, fontScale } = useWindowDimensions();
  const { prefix, whole, fraction } = amountParts(value);
  // Include the page and card padding. Web ignores adjustsFontSizeToFit.
  const available = Math.max(1, Math.min(width || column.maxWidth, column.maxWidth) - 2 * inset);
  const scale = Math.min(size / 49, available / (value.length * 26 * fontScale));

  return <Text accessibilityLabel={value} adjustsFontSizeToFit numberOfLines={1}
    style={[s.amount, { fontSize: 49 * scale, letterSpacing: -1.27 * scale, lineHeight: Math.round(size * 57 / 49) }]}>
    <Text style={[s.currency, { fontSize: 37 * scale }]}>{prefix}</Text>
    <Text style={loaded ? s.whole : s.fallback}>{whole}</Text>
    {!!fraction && <Text style={[s.fraction, loaded && s.medium, { fontSize: 32 * scale, letterSpacing: -0.88 * scale }]}>
      {fraction}
    </Text>}
  </Text>;
}

export function CardAmountInput({ amount, currency, change, size }: {
  amount: string; currency: string; change: (text: string) => void; size: number;
}) {
  const [loaded] = useFonts(fonts);
  const [editing, setEditing] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { width, fontScale } = useWindowDimensions();
  const prefix = currency === 'INR' ? '₹' : currency;
  // Only group digits when blurred, so editing never moves the cursor past a separator.
  const value = editing || !amount ? amount : displayDigits(amount);
  const available = Math.min(width, column.maxWidth) - 2 * (20 + 18) - 12;
  const length = prefix.length + Math.max(value.length, 4);
  const fontSize = Math.max(16, Math.min(size, available / (length * 0.65 * fontScale)));

  return <View style={s.entry}>
    <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => input.current?.focus()} />
    <Text pointerEvents="none" style={[s.currency, { color: C.ink, fontSize: fontSize * 0.76 }]}>{prefix}</Text>
    <FormInput ref={input} accessibilityLabel={currency ? 'Amount in ' + currency : 'Amount'}
      keyboardType="decimal-pad" inputMode="decimal" autoFocus={!amount}
      autoCorrect={false} returnKeyType="done" submitBehavior="blurAndSubmit"
      placeholder="0.00" placeholderTextColor={C.muted} selectionColor={C.green}
      value={value} onChangeText={change} onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
      style={[s.field, loaded ? s.whole : s.fallback, { fontSize }]} />
  </View>;
}

const s = StyleSheet.create({
  entry: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', minHeight: 56, gap: 4 },
  field: { flexShrink: 1, minWidth: 32, minHeight: 48, padding: 0, textAlign: 'center', color: C.ink },
  card: { backgroundColor: C.white, borderRadius: 26, overflow: 'hidden' },
  amount: { width: '100%', textAlign: 'center', color: '#13201C' },
  currency: { fontWeight: '600', letterSpacing: 1 },
  whole: { fontFamily: 'SpaceGrotesk-Bold' },
  fallback: { fontWeight: '700' },
  fraction: { color: '#66716F' },
  medium: { fontFamily: 'SpaceGrotesk-Medium' },
});
