import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { CurrencyBalance } from '@/lib/api';
import { balanceStatus } from '@/lib/workflow';
import { C, column, Icon, money } from './owe';
import { CardAmount, SummaryCard } from './summary-card';

const states = {
  owe: { label: 'You owe', icon: 'record', color: '#B43C36', tone: 'blush' },
  owed: { label: 'You’re owed', icon: 'request', color: '#06704D', tone: 'mint' },
  even: { label: 'Net balance', icon: 'equal', color: C.blue, tone: 'lavender' },
  settled: { label: 'All settled', icon: 'check', color: C.green, tone: 'sage' },
} as const;

export function BalanceCard({ item }: { item?: CurrencyBalance }) {
  const { width, fontScale } = useWindowDimensions();
  const state = states[balanceStatus(item)];
  const currency = item?.currency ?? 'INR';
  const records = item?.includedTransactions.length ?? 0;
  const amount = money(Math.abs(item?.netAmount ?? 0), currency);
  const sent = money(item?.totalPaid ?? 0, currency);
  const received = money(item?.totalReceived ?? 0, currency);

  const available = Math.max(1, Math.min(width || column.maxWidth, column.maxWidth) - 40 - 24);
  const stacked = Math.max(sent.length, received.length, 8) * 9 * fontScale > available / 2;

  return <SummaryCard tone={state.tone} style={s.card}>
    <View style={s.summary} accessible
      accessibilityLabel={`${state.label} ${amount}, ${currency}, ${records} ${records === 1 ? 'record' : 'records'}`}>
      <View style={s.status}>
        <Icon name={state.icon} size={16} color={state.color} />
        <Text style={[s.title, { color: state.color }]}>{state.label}</Text>
      </View>
      <CardAmount value={amount} />
    </View>
    <View style={stacked ? s.stacked : s.totals}>
      <Total label="Sent" value={sent} stacked={stacked} />
      {!stacked && <View style={s.divider} />}
      <Total label="Received" value={received} stacked={stacked} />
    </View>
  </SummaryCard>;
}

function Total({ label, value, stacked }: { label: string; value: string; stacked: boolean }) {
  return <View accessible style={stacked ? s.row : s.column}>
    <Text style={s.label}>{label}</Text>
    <Text numberOfLines={1} adjustsFontSizeToFit style={s.value}>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  card: { paddingTop: 19, paddingBottom: 18 },
  summary: { marginHorizontal: 12 },
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  title: { fontSize: 14, lineHeight: 19, fontWeight: '600', letterSpacing: -0.25 },
  totals: { flexDirection: 'row', alignItems: 'center', marginTop: 13, marginHorizontal: 6 },
  column: { flex: 1, alignItems: 'center' },
  divider: { height: 26, width: 1, backgroundColor: '#18282320' },
  stacked: { marginTop: 13, marginHorizontal: 18, gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { fontSize: 13, lineHeight: 17, color: '#58655F', letterSpacing: -0.15 },
  value: { flexShrink: 1, color: '#13201C', fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.36 },
});
