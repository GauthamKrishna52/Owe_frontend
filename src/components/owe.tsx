import { SymbolView } from 'expo-symbols';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export const C = {
  ink: '#131D19', deep: '#13241F', muted: '#606C66', paper: '#F5F6F2', white: '#FFFFFF', line: '#E1E6DE',
  lavender: '#DDD8FF',
  green: '#087448', lime: '#AEFA66', paleGreen: '#DCF8DB', orange: '#ED9843',
  red: '#B33A31', paleRed: '#FFE6E1', blue: '#514799', paleBlue: '#ECE9FF',
};
const icons = {
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  equal: { ios: 'equal', android: 'drag_handle', web: 'drag_handle' },
  right: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  remove: { ios: 'person.badge.minus', android: 'person_remove', web: 'person_remove' },
  add: { ios: 'person.badge.plus', android: 'person_add', web: 'person_add' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  receipt: { ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' },
  swipe: { ios: 'hand.draw', android: 'swipe_right', web: 'swipe_right' },
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  Home: { ios: 'house.fill', android: 'home', web: 'home' },
  Connections: { ios: 'person.2.fill', android: 'group', web: 'group' },
  Activity: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
  Profile: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  record: { ios: 'arrow.up.right', android: 'north_east', web: 'north_east' },
  request: { ios: 'arrow.down.left', android: 'south_west', web: 'south_west' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  forward: { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
} as const;

export function Icon({ name, color = C.ink, size = 24 }: { name: keyof typeof icons; color?: string; size?: number }) {
  return <SymbolView name={icons[name]} size={size} tintColor={color} />;
}

// Keep lists, sheets and forms within comfortable reach on wide screens.
export const column = { width: '100%', maxWidth: 580, alignSelf: 'center' } as const;

export function Screen({ children, hidden = false }: { children: React.ReactNode; hidden?: boolean }) {
  return <SafeAreaView style={{ flex: 1, backgroundColor: C.paper, display: hidden ? 'none' : 'flex' }}>
    <View style={[column, { flex: 1 }]}>{children}</View>
  </SafeAreaView>;
}

export function Brand({ name }: { name?: string }) {
  const greeting = name !== undefined;
  const firstName = name?.trim().split(/\s+/)[0] || 'there';
  return <View style={[ui.brand, greeting && { marginRight: 12 }]}>
    <Image source={require('../../assets/branding/icon.png')} style={ui.logo} />
    <Text accessibilityRole="header" numberOfLines={1} style={greeting ? ui.greeting : ui.wordmark}>
      {greeting ? `Hi, ${firstName}` : 'Owe'}
    </Text>
  </View>;
}

export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map(v => v[0]).join('').toUpperCase();
  const shades = [C.paleGreen, C.paleBlue, '#FFE6C6', '#FBDCD4', '#DDECF8'];
  const shade = Array.from(letters).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const backgroundColor = large ? C.lime : shades[shade % shades.length];
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[ui.avatar, { backgroundColor }, large && { width: 60, height: 60 }]}>
    <Text numberOfLines={1} adjustsFontSizeToFit style={[ui.initials, large && { fontSize: 21 }]}>{letters || '?'}</Text>
  </View>;
}

export type PaymentMode = 'request' | 'offline';

export function LoanActions({ start, name, disabled }: {
  start: (mode: PaymentMode) => void; name?: string; disabled?: boolean;
}) {
  return <View style={ui.actions}>
    {(['request', 'offline'] as const).map(mode => {
      const borrow = mode === 'request';
      const label = borrow ? 'Borrow' : 'Lend';
      return <Pressable key={mode} accessibilityRole="button" disabled={disabled}
        accessibilityLabel={name ? (borrow ? `Borrow from ${name}` : `Record money lent to ${name}`) : label}
        onPress={() => start(mode)}
        style={({ pressed }) => [ui.action, { backgroundColor: borrow ? C.lime : C.lavender },
          pressed && { opacity: 0.8 }, disabled && { opacity: 0.6 }]}>
        <Icon name={borrow ? 'request' : 'record'} size={20} />
        <Text style={ui.actionLabel}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

export function SearchBox({ value, change, placeholder, autoFocus = false }: {
  value: string; change: (text: string) => void; placeholder: string; autoFocus?: boolean;
}) {
  return <View style={ui.search}>
    <Icon name="search" color={C.muted} size={20} />
    <TextInput accessibilityLabel={placeholder} placeholder={placeholder} value={value} onChangeText={change}
      style={ui.searchText} autoFocus={autoFocus} autoCorrect={false} autoCapitalize="none"
      returnKeyType="done" placeholderTextColor={C.muted} />
    {!!value && <Pressable accessibilityLabel="Clear search" accessibilityRole="button" onPress={() => change('')} style={ui.clear}>
      <Icon name="close" size={18} color={C.muted} />
    </Pressable>}
  </View>;
}

export function EmptyState({ icon, title, body }: { icon: keyof typeof icons; title: string; body?: string }) {
  return <View style={ui.empty}>
    <View style={ui.emptyIcon}><Icon name={icon} size={21} color={C.green} /></View>
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={ui.emptyTitle}>{title}</Text>
      {!!body && <Text style={ui.emptyBody}>{body}</Text>}
    </View>
  </View>;
}

const ui = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  logo: { width: 36, height: 36, borderRadius: 12 },
  wordmark: { flexShrink: 1, fontSize: 32, lineHeight: 36, fontWeight: '900', letterSpacing: -2, color: C.ink },
  greeting: { flexShrink: 1, color: C.ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.7 },
  avatar: { width: 38, height: 38, borderRadius: 30, alignItems: 'center', justifyContent: 'center', padding: 3 },
  initials: { fontSize: 13, fontWeight: '700', color: C.ink },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1, minHeight: 46, borderRadius: 24, paddingVertical: 10, gap: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  actionLabel: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: C.ink, letterSpacing: -0.2 },
  search: { minHeight: 48, backgroundColor: C.white, borderColor: C.line, borderWidth: 1, borderRadius: 16,
    paddingLeft: 14, paddingRight: 4, gap: 8, flexDirection: 'row', alignItems: 'center' },
  searchText: { flex: 1, color: C.ink, fontSize: 15, paddingVertical: 11 },
  clear: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  empty: { flexDirection: 'row', alignItems: 'center', padding: 17, borderRadius: 20, backgroundColor: C.white, gap: 13 },
  emptyIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paleGreen },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  emptyBody: { fontSize: 13, lineHeight: 19, color: C.muted },
});

export function Skeleton() {
  return <Screen>
    <View style={{ paddingHorizontal: 20, paddingVertical: 14, gap: 16, overflow: 'hidden' }}>
      <Brand />
      {[234, 18, 126, 18, 54, 54].map((height, i) => <View key={i}
        style={{ height, width: height === 18 ? '46%' : '100%', backgroundColor: i ? '#E4E9E1' : '#D3DBD2', borderRadius: i ? 18 : 26 }} />)}
    </View>
  </Screen>;
}

const formats = new Map<string, Intl.NumberFormat>();

export function money(amount: number, currency: string) {
  let format = formats.get(currency);
  if (!format) {
    format = new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    formats.set(currency, format);
  }
  return format.format(amount);
}

export function RoundButton({ name, onPress, label }: { name: 'close' | 'back' | 'search'; onPress: () => void; label: string }) {
  return <Pressable
    accessibilityLabel={label}
    accessibilityRole="button"
    onPress={onPress}
    style={({ pressed }) => ({ padding: 11, borderRadius: 30, backgroundColor: pressed ? C.line : C.white })}>
    <Icon name={name} size={22} />
  </Pressable>;
}
