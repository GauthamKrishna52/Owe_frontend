import { useFonts } from 'expo-font';
import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { amountParts } from '@/lib/workflow';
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

const s = StyleSheet.create({
  card: { backgroundColor: C.white, borderRadius: 26, overflow: 'hidden' },
  amount: { width: '100%', textAlign: 'center', color: '#13201C' },
  currency: { fontWeight: '600', letterSpacing: 1 },
  whole: { fontFamily: 'SpaceGrotesk-Bold' },
  fallback: { fontWeight: '700' },
  fraction: { color: '#66716F' },
  medium: { fontFamily: 'SpaceGrotesk-Medium' },
});
