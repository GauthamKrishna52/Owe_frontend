import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

export const C = {
  ink: '#121716', muted: '#606A65', paper: '#F5F6F2', white: '#FFFFFF', line: '#DEE4DD',
  green: '#087448', lime: '#AEFA66', paleGreen: '#DCF8DB', orange: '#ED9843',
  red: '#B33A31', paleRed: '#FFE6E1', blue: '#514799', paleBlue: '#ECE9FF',
};
const icons = {
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  Home: { ios: 'house.fill', android: 'home', web: 'home' },
  Connections: { ios: 'person.2.fill', android: 'group', web: 'group' },
  Activity: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
  Profile: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  delete: { ios: 'delete.left', android: 'backspace', web: 'backspace' },
  record: { ios: 'arrow.up.right', android: 'north_east', web: 'north_east' },
  request: { ios: 'arrow.down.left', android: 'south_west', web: 'south_west' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
} as const;

export function Icon({ name, color = C.ink, size = 24 }: { name: keyof typeof icons; color?: string; size?: number }) {
  return <SymbolView name={icons[name]} size={size} tintColor={color} />;
}

export function Brand() {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
    <View style={{ backgroundColor: C.lime, borderRadius: 14, padding: 7, transform: [{ rotate: '-10deg' }] }}>
      <Icon name="request" size={22} />
    </View>
    <Text style={{ fontSize: 32, fontWeight: '900', letterSpacing: -2, color: C.ink }}>Owe</Text>
  </View>;
}

export function Rings() {
  return <View pointerEvents="none" style={{ position: 'absolute', top: -62, right: -90, width: 194, height: 230, transform: [{ rotate: '32deg' }] }}>
    {Array.from({ length: 10 }, (_, i) => <View
      key={i}
      style={{
        position: 'absolute', right: i * 6, top: i * 4,
        width: 176, height: 216, borderRadius: 100, borderWidth: 1.5, borderColor: '#AEFA6644'
      }} />)}
  </View>;
}

export function Skeleton() {
  return <View style={{ flex: 1, padding: 24, gap: 22, backgroundColor: C.paper, justifyContent: 'center' }}>
    <Brand />
    {[210, 64, 72, 72].map((height, i) => <Animated.View key={i} entering={FadeInDown.delay(60 * i)}
      style={{ height, backgroundColor: i ? '#E4E9E1' : '#D3DBD2', borderRadius: 26 }} />)}
  </View>;
}

export function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

export function Amount({ value, currency }: { value: number; currency: string }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduced) return;
    const start = Date.now();
    let frame: number;
    function tick() {
      const t = Math.min(1, (Date.now() - start) / 420);
      setDisplay(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return <Text
    accessibilityLabel={money(value, currency)}
    adjustsFontSizeToFit
    numberOfLines={1}
    style={{ fontSize: 47, fontWeight: '800', letterSpacing: -2, color: C.white, marginVertical: 14 }}>
    {money(reduced ? value : display, currency)}
  </Text>;
}

export function RoundButton({ name, onPress, label }: { name: 'close' | 'back'; onPress: () => void; label: string }) {
  return <Pressable
    accessibilityLabel={label}
    accessibilityRole="button"
    onPress={onPress}
    style={({ pressed }) => ({ padding: 11, borderRadius: 30, backgroundColor: pressed ? C.line : C.paper })}>
    <Icon name={name} size={22} />
  </Pressable>;
}
