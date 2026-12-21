import { useMemo, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Connection, Transaction } from '@/lib/api';
import { activityGroups, needsResponse, type TransactionAction } from '@/lib/workflow';
import { CardAmount, SummaryCard } from './summary-card';
import { Avatar, C, column, EmptyState, Icon, money, RoundButton, SearchBox } from './owe';

type Entry = { tx: Transaction; currentUserId: string };
type Decisions = { onAction: (id: string, action: TransactionAction) => void; busy: boolean };
type Open = { open: (id: string) => void };
type ActivityProps = Decisions & Open & {
  history: Transaction[]; currentUserId: string;
  friend?: Connection; clearFriend: () => void;
};

const statusLabels = {
  REQUESTED: 'Requested', ACCEPTED: 'Accepted', REPORTED_PAID: 'Awaiting confirmation',
  CONFIRMED: 'Confirmed', DECLINED: 'Declined', DISPUTED: 'Disputed',
};
const filterLabels = ['All', 'Your turn', 'Waiting'];
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function describe({ tx, currentUserId }: Entry) {
  const payer = tx.payerId === currentUserId;
  const name = payer ? tx.recipientName : tx.payerName;
  const confirmed = tx.status === 'CONFIRMED';
  const amount = money(tx.amount, tx.currency);
  const kind = tx.settlement ? (payer ? 'Settlement to' : 'Settlement from')
    : tx.loanId ? (payer ? 'Repayment to' : 'Repayment from')
    : confirmed ? (tx.trackedLoan ? (payer ? 'You lent to' : 'You borrowed from') : (payer ? 'Payment to' : 'Payment from'))
    : tx.origin === 'REQUEST' && tx.status !== 'REPORTED_PAID' ? (payer ? 'Loan requested by' : 'Asked to borrow from')
    : payer ? 'Loan to' : 'Loan from';
  const summary = tx.status === 'REQUESTED' ? 'Request sent'
    : tx.status === 'ACCEPTED' ? 'Waiting for payment'
    : !confirmed ? statusLabels[tx.status] : tx.settlement ? 'Settlement' : tx.loanId ? 'Repayment' :
    !tx.trackedLoan ? 'Payment' : payer ? 'You lent' : 'You borrowed';
  return { name, kind, summary, amount, signed: (confirmed ? payer ? '−' : '+' : '') + amount,
    color: confirmed && !payer ? C.green : C.ink };
}

function statusStyle(tx: Transaction) {
  if (tx.status === 'CONFIRMED') return { color: C.green, tone: 'mint' } as const;
  if (tx.status === 'DISPUTED' || tx.status === 'DECLINED') return { color: C.red, tone: 'blush' } as const;
  return { color: '#955018', tone: 'peach' } as const;
}

export function ActivityTab({ history, currentUserId, onAction, busy, open, friend, clearFriend }: ActivityProps) {
  const [filter, choose] = useState(0);
  const [query, change] = useState('');
  const [searching, search] = useState(false);
  const groups = useMemo(() => activityGroups(history, currentUserId, query, friend?.userId),
    [history, currentUserId, query, friend?.userId]);
  const days = useMemo(() => {
    const result = new Map<string, Transaction[]>();
    for (const tx of groups[filter]) {
      const date = fullDate.format(new Date(tx.createdAt));
      if (!result.has(date)) result.set(date, []);
      result.get(date)!.push(tx);
    }
    return [...result];
  }, [groups, filter]);

  return <View>
    <View style={s.heading}>
      <Text accessibilityRole="header" style={s.title}>Activity</Text>
      <RoundButton label={searching ? 'Close search' : 'Search activity'} name={searching ? 'close' : 'search'}
        onPress={() => { Keyboard.dismiss(); change(''); search(!searching); }} />
    </View>
    {friend && <Pressable accessibilityRole="button" accessibilityLabel="Show activity for everyone"
      onPress={clearFriend} style={s.personFilter}>
      <Avatar name={friend.name} />
      <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>{friend.name}</Text>
      <Icon name="close" size={18} />
    </Pressable>}
    {searching && <View style={{ marginBottom: 12 }}>
      <SearchBox autoFocus placeholder="Name, note or amount" value={query} change={change} />
    </View>}
    <View style={s.filters}>
      {filterLabels.map((label, i) => <Pressable key={label} onPress={() => choose(i)}
        accessibilityRole="tab" accessibilityState={{ selected: filter === i }}
        style={[s.filter, i === 0 && { flex: 0.72 }, filter === i && s.selected]}>
        <Text style={[s.filterText, filter === i && { color: C.white }]}>{label}</Text>
        <Text style={[s.count, filter === i && { color: C.lime }]}>{groups[i].length}</Text>
      </Pressable>)}
    </View>
    {!days.length && <View style={{ marginTop: 20 }}>
      <EmptyState icon={query ? 'search' : 'receipt'}
        title={query ? 'No matching activity' : filter === 1 ? 'You’re all caught up' : filter === 2 ? 'No responses pending' : 'No activity yet'}
        body={query ? 'Try a different name, amount or note.' : filter === 0 ? 'New requests and payments will appear here.' : undefined} />
    </View>}
    {days.map(([date, entries]) => <View key={date}>
      <Text style={s.day}>{date}</Text>
      <View style={s.group}>
        {entries.map((tx, index) => <View key={tx.id}>
          {index > 0 && <View style={s.rule} />}
          {needsResponse(tx, currentUserId) ?
            <TransactionCard tx={tx} currentUserId={currentUserId} onAction={onAction} busy={busy} open={open} /> :
            <TransactionRow tx={tx} currentUserId={currentUserId} open={open} />}
        </View>)}
      </View>
    </View>)}
  </View>;
}

export function TransactionRow({ tx, currentUserId, open, recent = false }: Entry & Open & { recent?: boolean }) {
  const { name, summary, signed, color } = describe({ tx, currentUserId });
  const date = shortDate.format(new Date(tx.createdAt));
  const needsAction = needsResponse(tx, currentUserId);
  return <Pressable accessibilityRole="button" accessibilityHint="View transaction details"
    onPress={() => open(tx.id)} style={({ pressed }) => [s.row, recent && s.recent, pressed && { opacity: 0.65 }]}>
    <Avatar name={name} />
    <View style={s.person}>
      <Text numberOfLines={1} style={s.name}>{name}</Text>
      <View style={s.meta}>
        {tx.visibility === 'INCOGNITO' && <Icon name="lock" size={13} color={C.muted} />}
        <Text numberOfLines={2} style={[s.label, tx.status !== 'CONFIRMED' && { color: statusStyle(tx).color }]}>
          {needsAction ? 'Your turn' : summary}{recent ? ' · ' + date : ''}
        </Text>
      </View>
    </View>
    <View style={s.value}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.amount, { color }]}>{signed}</Text>
      {!recent && tx.status === 'CONFIRMED' && <Text style={s.confirmed}>Confirmed</Text>}
    </View>
  </Pressable>;
}

function DecisionButtons({ tx, currentUserId, onAction, busy }: Entry & Decisions) {
  if (!needsResponse(tx, currentUserId)) return null;
  const button = (action: TransactionAction, label: string, secondary = false) =>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => onAction(tx.id, action)}
      style={({ pressed }) => [s.button, secondary && s.secondary, (busy || pressed) && { opacity: 0.6 }]}>
      <Text style={[s.buttonLabel, secondary && { color: C.ink }]}>{label}</Text>
    </Pressable>;
  return <>
    {tx.status === 'REPORTED_PAID' && <Text style={s.caption}>Only confirm if you {tx.payerId === currentUserId ? 'sent' : 'received'} the money.</Text>}
    <View style={s.buttons}>
      {tx.status === 'REQUESTED' ? <>{button('report-paid', 'I’ve paid')}{button('decline', 'Decline', true)}</> :
        tx.status === 'ACCEPTED' ? button('report-paid', 'I’ve sent the money') :
          <>{button('confirm', tx.payerId === currentUserId ? 'Confirm payment' : 'Confirm receipt')}{button('dispute', 'Dispute', true)}</>}
    </View>
  </>;
}

export function TransactionCard({ tx, currentUserId, onAction, busy, open }: Entry & Decisions & Partial<Open>) {
  const { name, kind, amount } = describe({ tx, currentUserId });
  const details = [
    tx.visibility === 'INCOGNITO' && 'Private',
    tx.status !== 'REQUESTED' && statusLabels[tx.status],
    !open && fullDate.format(new Date(tx.createdAt)),
  ].filter(Boolean).join(' · ');
  return <View style={[s.decision, !open && s.standalone]}>
    <Pressable disabled={!open} onPress={() => open?.(tx.id)} accessibilityRole={open ? 'button' : undefined} style={s.line}>
      <Avatar name={name} />
      <View style={s.person}>
        <Text style={s.label}>{kind}</Text>
        <Text style={s.name}>{name}</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.amount, { maxWidth: '44%' }]}>{amount}</Text>
    </Pressable>
    {!!tx.note && <Text style={s.note}>{tx.note}</Text>}
    {!!details && <View style={[s.meta, { marginTop: 9 }]}>
      {tx.visibility === 'INCOGNITO' && <Icon name="lock" size={14} color={C.muted} />}
      <Text style={s.label}>{details}</Text>
    </View>}
    <DecisionButtons tx={tx} currentUserId={currentUserId} onAction={onAction} busy={busy} />
  </View>;
}

export function TransactionDetails({ tx, currentUserId, onAction, busy, close }: Entry & Decisions & { close: () => void }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { kind, name, amount } = describe({ tx, currentUserId });
  const { color, tone } = statusStyle(tx);
  const created = new Date(tx.createdAt);
  const time = created.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const waiting = !needsResponse(tx, currentUserId) && (
    tx.status === 'REQUESTED' ? 'Waiting for their response.' :
    tx.status === 'ACCEPTED' ? 'Waiting for them to send the money.' :
    tx.status === 'REPORTED_PAID' ? 'Waiting for them to confirm the payment.' : '');
  return <Modal transparent statusBarTranslucent animationType={reduced ? 'none' : 'fade'} onRequestClose={close}>
    <View style={s.shade}>
      <Pressable accessibilityLabel="Dismiss" onPress={close} style={StyleSheet.absoluteFill} />
      <Animated.View entering={reduced ? undefined : FadeInDown.duration(210)}
        style={[s.sheet, { paddingBottom: Math.max(20, insets.bottom + 12) }]}>
        <View style={s.sheetHeading}>
          <Text style={s.sheetTitle} accessibilityRole="header">Transaction details</Text>
          <RoundButton label="Close details" name="close" onPress={close} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 2 }}>
          <SummaryCard tone={tone} style={s.details}>
            <View style={s.detailHeading}>
              <Avatar name={name} />
              <View style={s.detailPerson}>
                <Text style={s.label}>{kind}</Text>
                <Text style={s.name}>{name}</Text>
              </View>
            </View>
            <CardAmount value={amount} size={42} inset={38} />
            <View style={[s.meta, s.detailStatus]}>
              <View style={[s.dot, { backgroundColor: color }]} />
              <Text style={[s.status, { color }]}>{statusLabels[tx.status]}</Text>
            </View>
            <View style={s.detailDivider} />
            <Text style={s.label}>{tx.importSource ? 'Created ' : ''}{fullDate.format(created)} · {time}</Text>
            {!!tx.importSource && <Text style={s.caption}>Imported from screenshot{tx.paymentDate ? ' · Paid on ' + tx.paymentDate : ''}</Text>}
            <Text style={s.caption}>{tx.visibility === 'INCOGNITO' ? 'Private record' : 'Shared record'} · {tx.currency}</Text>
            {!!tx.note && <Text selectable style={s.note}>{tx.note}</Text>}
            {!!waiting && <Text style={s.caption}>{waiting}</Text>}
            <DecisionButtons tx={tx} currentUserId={currentUserId} onAction={onAction} busy={busy} />
          </SummaryCard>
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 15, marginTop: 3 },
  title: { color: C.ink, fontSize: 29, fontWeight: '800', letterSpacing: -1 },
  personFilter: { flexDirection: 'row', gap: 12, padding: 9, paddingRight: 15, backgroundColor: C.paleGreen, borderRadius: 18, marginBottom: 12, alignItems: 'center' },
  filters: { flexDirection: 'row', padding: 4, backgroundColor: '#E6EAE3', borderRadius: 18 },
  filter: { flex: 1, minHeight: 42, gap: 5, alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', paddingVertical: 5, borderRadius: 15 },
  selected: { backgroundColor: C.deep },
  filterText: { fontSize: 13, fontWeight: '600', color: C.ink },
  count: { color: C.muted, fontSize: 12, fontWeight: '700' },
  day: { fontSize: 13, color: C.muted, fontWeight: '600', marginTop: 22, marginBottom: 9, paddingLeft: 3 },
  group: { backgroundColor: C.white, overflow: 'hidden', borderRadius: 20 },
  rule: { height: 1, backgroundColor: C.line, marginHorizontal: 15 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  row: { paddingHorizontal: 15, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 11 },
  recent: { paddingHorizontal: 3, paddingVertical: 9 },
  person: { flex: 1, gap: 3 },
  name: { color: C.ink, maxWidth: '100%', fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  label: { color: C.muted, fontSize: 12, lineHeight: 16, flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  value: { maxWidth: '44%', alignItems: 'flex-end', gap: 3 },
  amount: { maxWidth: '100%', color: C.ink, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  confirmed: { color: C.green, fontSize: 12, fontWeight: '500' },
  decision: { padding: 15 },
  standalone: { borderRadius: 20, backgroundColor: C.white, marginBottom: 10 },
  caption: { marginTop: 8, fontSize: 13, lineHeight: 19, color: C.muted },
  note: { marginTop: 10, color: C.ink, fontSize: 14, lineHeight: 20, paddingVertical: 9, paddingHorizontal: 11, borderRadius: 12, overflow: 'hidden', backgroundColor: C.paper },
  buttons: { flexDirection: 'row', alignItems: 'stretch', marginTop: 13, gap: 9 },
  button: { flex: 1.35, minHeight: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: C.green, borderRadius: 22, padding: 9 },
  secondary: { flex: 1, backgroundColor: C.paper },
  buttonLabel: { fontWeight: '700', color: C.white, fontSize: 13, textAlign: 'center' },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#12171680' },
  sheet: { ...column, maxHeight: '88%', backgroundColor: C.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 18 },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 16 },
  sheetTitle: { flex: 1, fontSize: 23, fontWeight: '700', letterSpacing: -0.6, color: C.ink },
  details: { padding: 20 },
  detailHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 12 },
  detailPerson: { flexShrink: 1, alignItems: 'flex-start', gap: 2 },
  detailStatus: { justifyContent: 'center', marginTop: 5 },
  detailDivider: { height: 1, backgroundColor: C.line, marginVertical: 18 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  status: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
});
