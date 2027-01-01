import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Dimensions, Keyboard, Modal, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Animated, { ZoomIn, useReducedMotion } from 'react-native-reanimated';
import type { Connection, api } from '@/lib/api';
import { FormInput, FormScroll, useKeyboardTop } from './form-scroll';
import { importLabels, paymentIssue, receiptFriends } from '@/lib/receipt';
import { usePaymentImport, type ImportContext } from '@/lib/use-payment-import';
import type { Person } from '@/lib/contacts';
import { ImportFields } from './import-fields';
import { amountDraft } from '@/lib/workflow';
import { Avatar, C, EmptyState, Icon, money, type PaymentMode, RoundButton, Screen, SearchBox } from './owe';
import { CardAmount, CardAmountInput, SummaryCard } from './summary-card';

type Input = Parameters<typeof api.createTransaction>[2];
type Props = {
  people: Connection[];
  close: () => void;
} & ({
  mode: PaymentMode;
  initialPerson?: Connection;
  initialCurrency?: string;
  save: (input: Input) => Promise<boolean>;
  busy: boolean;
} | {
  mode: 'import';
  context: ImportContext;
  contacts: Person[];
});

export function Payment(props: Props) {
  const { mode, people, close } = props;
  const context = props.mode === 'import' ? props.context : undefined;
  const receipt = context?.scan.receipt;
  const aliases = new Map(props.mode === 'import' ? props.contacts.map(p => [p.id, p.alias] as const) : []);
  const suggested = receiptFriends(receipt?.name ?? '', people, aliases);
  const blocked = receipt?.status === 'FAILED' || receipt?.status === 'PENDING';
  const typing = useKeyboardTop() !== undefined;
  const noteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [person, select] = useState<Connection | undefined>(() => props.mode === 'import'
    ? suggested.length === 1 ? suggested[0] : undefined
    : props.initialPerson);
  const [query, search] = useState('');
  const [amount, setAmount] = useState(receipt?.amount ?? '');
  const [currency, setCurrency] = useState(props.mode === 'import' ? props.context.scan.receipt.currency : props.initialCurrency ?? 'INR');
  const [note, setNote] = useState('');
  const [privateEntry, toggle] = useState(false);
  const [done, finish] = useState(false);
  const reduced = useReducedMotion();
  const imported = usePaymentImport(context, person?.userId, amount, currency);
  const labels = importLabels(imported.review);
  const busy = props.mode === 'import' ? imported.saving : props.busy;
  const request = mode === 'request' || imported.draft.direction === 'RECEIVED';
  const direction = context && !imported.draft.direction ? 'With' : request ? 'From' : 'To';
  const canRecord = imported.review?.canSubmit;
  const header = context ? (blocked || !people.length ? 'Share to Owe' : labels.title) : request ? 'Borrow money' : 'Lend money';
  const pickerTitle = context ? 'Who was this payment with?' : request ? 'Who will you borrow from?' : 'Who did you lend to?';
  const tone = request ? 'mint' : 'lavender';
  const accent = request ? C.lime : C.lavender;
  // Let FormScroll adjust the viewport without resizing the fields under the user's finger.
  const compact = Dimensions.get('screen').height < 740;
  const issue = context ? imported.issue : paymentIssue(amount, currency);
  const hint = imported.checking ? 'Checking your balance…' : issue;
  const valid = context ? imported.ready : !issue;
  const matches = person ? [] : people.filter(p => [p.name, p.email, aliases.get(p.userId)]
    .some(v => v?.toLowerCase().includes(query.trim().toLowerCase())));
  if (suggested.length) matches.sort((a, b) => Number(suggested.includes(b)) - Number(suggested.includes(a)));
  const changePerson = () => {
    if (busy) return;
    Keyboard.dismiss();
    if (context) imported.edit({ privateLoan: undefined });
    search('');
    select(undefined);
  };
  const back = () => {
    if (busy) return;
    if (context || !person || done) close();
    else changePerson();
  };
  const onHardwareBack = useEffectEvent(() => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else back();
    return true;
  });
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => onHardwareBack());
    return () => subscription.remove();
  }, []);
  function changeAmount(text: string) {
    const next = amountDraft(text);
    if (next === undefined || next === amount) return;
    if (context) imported.edit();
    setAmount(next);
  }
  async function submit() {
    if (!person || busy || !valid) return;
    Keyboard.dismiss();
    if (props.mode === 'import') {
      if (await imported.submit()) finish(true);
      return;
    }
    if (await props.save({ otherUserEmail: person.email, amount: Number(amount), currency, note: note.trim(), incognito: privateEntry })) finish(true);
  }
  const content = (
    <Screen>
      {done ? <FormScroll contentContainerStyle={s.success}>
        <Pressable accessibilityRole="button" onPress={close}>
          <SummaryCard tone={tone} style={s.receipt}>
            <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(16)} style={[s.tick, { backgroundColor: accent }]}>
              <Icon name="check" size={36} />
            </Animated.View>
            <Text style={[s.title, s.centered]}>{context ? labels.success : request ? 'Loan request sent' : 'Loan recorded'}</Text>
            <CardAmount value={money(Number(amount), currency)} size={42} inset={46} />
            <Text style={[s.bold, s.centered]}>{context ? direction + ' ' : request ? 'Requested from ' : 'Lent to '}{person?.name}</Text>
            <View style={s.rule} />
            <Text style={[s.detail, s.centered]}>
              {context ? 'Your balance updates when your friend confirms the payment.' : request ? 'Your friend will review your request.' : 'Your friend will confirm they received the money.'}
            </Text>
          </SummaryCard>
          <View style={[s.submit, { backgroundColor: C.deep }]}><Text style={[s.bold, { color: C.white }]}>Done</Text></View>
        </Pressable>
      </FormScroll> : <>
        <View style={[s.head, compact && { paddingVertical: 5 }]}>
          <RoundButton name={person && !context ? 'back' : 'close'} label={person && !context ? 'Change person' : 'Close'} onPress={back} />
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.bold, { flexShrink: 1 }]}>{header}</Text>
          {typing ? <Pressable accessibilityRole="button" onPress={() => Keyboard.dismiss()} hitSlop={8} style={s.done}>
            <Text style={s.bold}>Done</Text>
          </Pressable> : person && !context ? <RoundButton name="close" label="Close" onPress={() => { if (!busy) close(); }} /> : <View style={{ width: 44 }} />}
        </View>
        {context && (blocked || !people.length) ? <View style={s.body}>
          <EmptyState icon={blocked ? 'receipt' : 'Connections'}
            title={blocked ? receipt?.status === 'FAILED' ? 'Payment unsuccessful' : 'Payment still pending' : 'Connect with your friend first'}
            body={blocked ? 'Only completed payments can be recorded.' : 'Once they accept, share the screenshot again.'} />
          <Pressable accessibilityRole="button" style={[s.submit, { backgroundColor: C.lime }]} onPress={blocked ? close : context.findFriends}>
            <Text style={s.bold}>{blocked ? 'Close' : 'Find friends'}</Text>
          </Pressable>
        </View> : !person ? <FormScroll key="picker" resetKey={query} contentContainerStyle={s.body}
          header={<View style={s.body}>
            <Text style={s.title}>{pickerTitle}</Text>
            {!!receipt?.name && <Text style={s.detail}>On the receipt · {receipt.name}</Text>}
            {context && !context.scan.readable && <Text style={s.detail}>Couldn’t read the screenshot. Choose a friend to enter details manually.</Text>}
            <SearchBox placeholder="Search connections" value={query} change={search} />
          </View>}>
          {matches.length ? <View style={s.list}>
            {matches.map((p, index) => <Pressable key={p.userId} accessibilityRole="button"
              style={({ pressed }) => [s.row, index > 0 && s.divider, pressed && { opacity: 0.6 }]}
              onPress={() => { if (amount) Keyboard.dismiss(); select(p); }}>
              <Avatar name={p.name} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.bold}>{aliases.get(p.userId) ? aliases.get(p.userId) + ' · ' : ''}{p.name}</Text>
                <Text style={s.detail}>{p.email}</Text>
              </View>
              <Icon name="right" color={C.muted} size={18} />
            </Pressable>)}
          </View> : <EmptyState icon="search" title="No matching connections" body="Try a different name or email." />}
        </FormScroll> :
          <FormScroll key="details" removeClippedSubviews={false} keyboardShouldPersistTaps="always"
            contentContainerStyle={[s.body, { flexGrow: 1, gap: compact ? 8 : 14 }]}>
            <View pointerEvents={busy ? 'none' : 'auto'}
              style={{ gap: compact ? 8 : 14, flexGrow: 1 }}>
              <SummaryCard tone={tone} style={[s.panel, compact && { paddingVertical: 10, gap: 6 }]}>
                <Pressable onPress={changePerson} accessibilityRole="button" accessibilityHint="Change person" style={s.recipient}>
                  <Avatar name={person.name} />
                  <Text numberOfLines={2} style={[s.bold, s.centered, { flexShrink: 1 }]}>{direction} {person.name}</Text>
                  <Icon name="down" color={C.muted} size={18} />
                </Pressable>
                {context && <Text style={[s.detail, s.centered]}>{person.email}</Text>}
                <CardAmountInput amount={amount} currency={currency} change={changeAmount}
                  size={compact ? 44 : 49} />
                {(!context || canRecord) && <Text style={s.explain}>{context
                  ? 'Your friend will be asked to confirm this payment.'
                  : request ? 'Your friend will get a request.' : 'Record money you’ve already sent.'}</Text>}
              </SummaryCard>
              {!context && <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <FormInput
                    returnKeyType="next" submitBehavior="submit"
                    onSubmitEditing={() => noteRef.current?.focus()}
                    accessibilityLabel="Currency code"
                    value={currency}
                    autoCapitalize="characters"
                    maxLength={3}
                    autoCorrect={false}
                    onChangeText={v => setCurrency(v.toUpperCase().replace(/[^A-Z]/g, ''))}
                    style={[s.input, { width: 76, textAlign: 'center' }]}
                    placeholder="INR" />
                  <FormInput
                    ref={noteRef} inputMode="text" showSoftInputOnFocus
                    returnKeyType="done" submitBehavior="blurAndSubmit"
                    accessibilityLabel="Note"
                    value={note}
                    onChangeText={setNote}
                    maxLength={500}
                    style={[s.input, { flex: 1 }]}
                    placeholder="Add a note (optional)"
                    placeholderTextColor={C.muted} />
                </View>
                <View style={s.privacy}>
                  <Icon name="lock" color={privateEntry ? C.green : C.muted} size={20} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.bold}>Private record</Text>
                    <Text style={s.detail}>Settle only with this friend.</Text>
                  </View>
                  <Switch accessibilityLabel="Private record" value={privateEntry} onValueChange={toggle} trackColor={{ true: C.green }} />
                </View>
              </>}
              {context && <ImportFields context={context} state={imported} amount={amount} currency={currency}
                setCurrency={value => { imported.edit(); setCurrency(value); }} />}
            </View>
            {!!hint && !busy && <View style={s.hint}>
              {imported.checking ? <ActivityIndicator color={C.green} size="small" /> :
                <Icon name="info" color={imported.error ? C.red : C.green} size={18} />}
              <Text accessibilityLiveRegion="polite" style={[s.hintText, imported.error && { color: C.red }]}>{hint}</Text>
              {!!imported.error && <Pressable accessibilityRole="button" onPress={() => imported.edit()} hitSlop={6}>
                <Text style={[s.bold, { color: C.green }]}>Try again</Text>
              </Pressable>}
            </View>}
            <Pressable
              accessibilityRole="button" accessibilityHint={hint}
              accessibilityState={{ disabled: !valid || busy, busy }}
              disabled={!valid || busy}
              onPress={submit}
              style={({ pressed }) => [s.submit, { backgroundColor: accent, opacity: !valid ? 0.55 : pressed ? 0.75 : 1 }]}>
              {busy ? <ActivityIndicator color={C.ink} /> : <>
                <Icon name={request ? 'request' : 'record'} size={20} />
                <Text style={[s.bold, s.centered, { flexShrink: 1 }]}>{context ? labels.button : request ? 'Ask to borrow' : 'Record loan'}</Text>
              </>}
            </Pressable>
          </FormScroll>}
      </>}
    </Screen>
  );
  // Keep Android's input connection in the activity when the keyboard resizes the window.
  if (Platform.OS === 'android') return content;
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={back}>{content}</Modal>;
}

const s = StyleSheet.create({
  done: { paddingHorizontal: 10, minHeight: 44, justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14 },
  body: { paddingHorizontal: 20, paddingBottom: 14, gap: 16 },
  list: { paddingHorizontal: 15, borderRadius: 20, backgroundColor: C.white },
  divider: { borderTopWidth: 1, borderColor: C.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  title: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.8 },
  bold: { fontSize: 15, fontWeight: '700', color: C.ink },
  detail: { fontSize: 13, color: C.muted, lineHeight: 18 },
  panel: { padding: 18, gap: 10 },
  recipient: { flexDirection: 'row', gap: 9, justifyContent: 'center', alignItems: 'center', minHeight: 44 },
  explain: { textAlign: 'center', fontSize: 13, lineHeight: 18, color: '#45564D' },
  input: { backgroundColor: C.white, borderRadius: 16, paddingHorizontal: 15, minHeight: 48, color: C.ink, fontSize: 16, borderWidth: 1, borderColor: C.line },
  privacy: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 5, minHeight: 44 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, minHeight: 36 },
  hintText: { flexShrink: 1, color: C.ink, fontSize: 14, lineHeight: 20 },
  submit: { minHeight: 54, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center', borderRadius: 28 },
  success: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  receipt: { alignItems: 'center', padding: 24, gap: 12, marginBottom: 18 },
  centered: { textAlign: 'center' },
  rule: { width: '100%', height: 1, backgroundColor: C.line, marginVertical: 5 },
  tick: { borderRadius: 36, padding: 15, marginBottom: 5 },
});
