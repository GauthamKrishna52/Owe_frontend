import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Pressable, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import type { Connection, api } from '@/lib/api';
import { FormInput, FormScroll, useKeyboardTop } from './form-scroll';
import { importLabels, receiptFriends } from '@/lib/receipt';
import { usePaymentImport, type ImportContext } from '@/lib/use-payment-import';
import type { Person } from '@/lib/contacts';
import { ImportFields } from './import-fields';
import { displayDigits } from '@/lib/workflow';
import { Avatar, C, EmptyState, Icon, money, type PaymentMode, RoundButton, Screen, SearchBox } from './owe';
import { CardAmount, SummaryCard } from './summary-card';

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
  // Android dialogs can resize independently of the activity's keyboard events.
  const fullHeight = useRef({ width: 0, height: 0 });
  const [resized, setResized] = useState(false);
  const typing = useKeyboardTop() !== undefined || resized;
  const noteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [person, select] = useState<Connection | undefined>(() => props.mode === 'import'
    ? suggested.length === 1 ? suggested[0] : undefined
    : props.initialPerson);
  const [keypad, showKeypad] = useState(!receipt?.amount);
  const [query, search] = useState('');
  const [amount, change] = useState(receipt?.amount ?? '');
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
  const { height } = useWindowDimensions();
  const compact = typing || height < 740;
  const valid = context ? imported.ready : Number(amount) > 0 && /^[A-Z]{3}$/.test(currency);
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
  function digit(key: string) {
    Keyboard.dismiss();
    if (context) imported.edit();
    change(old => {
      if (key === 'delete') return old.slice(0, -1);
      const next = key === '.' && !old ? '0.' : (old + key).replace(/^0(?=\d)/, '');
      return /^\d{1,13}(\.\d{0,2})?$/.test(next) ? next : old;
    });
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
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={back}>
    <Screen
      onLayout={({ nativeEvent: { layout } }) => {
        const prev = fullHeight.current;
        const height = layout.width === prev.width ? Math.max(prev.height, layout.height) : layout.height;
        fullHeight.current = { width: layout.width, height };
        setResized(height - layout.height > 100);
      }}>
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
            {!typing && <Text style={s.title}>{pickerTitle}</Text>}
            {!!receipt?.name && <Text style={s.detail}>On the receipt · {receipt.name}</Text>}
            {context && !context.scan.readable && <Text style={s.detail}>Couldn’t read the screenshot. Choose a friend to enter details manually.</Text>}
            <SearchBox placeholder="Search connections" value={query} change={search} />
          </View>}>
          {matches.length ? <View style={s.list}>
            {matches.map((p, index) => <Pressable key={p.userId} accessibilityRole="button"
              style={({ pressed }) => [s.row, index > 0 && s.divider, pressed && { opacity: 0.6 }]}
              onPress={() => { Keyboard.dismiss(); select(p); }}>
              <Avatar name={p.name} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.bold}>{aliases.get(p.userId) ? aliases.get(p.userId) + ' · ' : ''}{p.name}</Text>
                <Text style={s.detail}>{p.email}</Text>
              </View>
              <Icon name="right" color={C.muted} size={18} />
            </Pressable>)}
          </View> : <EmptyState icon="search" title="No matching connections" body="Try a different name or email." />}
        </FormScroll> :
          <FormScroll key="details" contentContainerStyle={[s.body, { flexGrow: 1, gap: compact ? 8 : 14 }]}>
            <Animated.View entering={reduced ? undefined : FadeInDown.duration(200)} pointerEvents={busy ? 'none' : 'auto'}
              style={{ gap: compact ? 8 : 14, flexGrow: 1 }}>
              <SummaryCard tone={tone} style={[s.panel, compact && { paddingVertical: 10, gap: 6 }]}>
                <Pressable onPress={changePerson} accessibilityRole="button" accessibilityHint="Change person" style={s.recipient}>
                  <Avatar name={person.name} />
                  <Text numberOfLines={2} style={[s.bold, s.centered, { flexShrink: 1 }]}>{direction} {person.name}</Text>
                  <Icon name="down" color={C.muted} size={18} />
                </Pressable>
                {context && <Text style={[s.detail, s.centered]}>{person.email}</Text>}
                <Pressable disabled={!context} accessibilityRole={context ? 'button' : undefined}
                  accessibilityHint={context ? 'Edit amount' : undefined} onPress={() => { Keyboard.dismiss(); showKeypad(!keypad); }}>
                  <CardAmount
                    value={(currency === 'INR' ? '₹' : currency ? currency + ' ' : '') + displayDigits(amount)}
                    size={typing ? 32 : compact ? 44 : 49}
                    inset={38}
                  />
                </Pressable>
                {context && <Pressable accessibilityRole="button" hitSlop={6}
                  onPress={() => { Keyboard.dismiss(); showKeypad(!keypad); }}>
                  <Text style={[s.centered, s.bold, { color: C.green }]}>{keypad ? 'Hide keypad' : 'Edit amount'}</Text>
                </Pressable>}
                {!typing && (!context || canRecord) && <Text style={s.explain}>{context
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
                    ref={noteRef} returnKeyType="done"
                    accessibilityLabel="Note"
                    value={note}
                    onChangeText={setNote}
                    maxLength={500}
                    style={[s.input, { flex: 1 }]}
                    placeholder="Add a note"
                    placeholderTextColor={C.muted} />
                </View>
                {currency.length !== 3 && <Text style={{ color: C.red }}>Enter a three-letter currency code.</Text>}
                <View style={s.privacy}>
                  <Icon name="lock" color={privateEntry ? C.green : C.muted} size={20} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.bold}>Private record</Text>
                    {!typing && <Text style={s.detail}>Settle only with this friend.</Text>}
                  </View>
                  <Switch accessibilityLabel="Private record" value={privateEntry} onValueChange={toggle} trackColor={{ true: C.green }} />
                </View>
              </>}
              {!typing && keypad && <View style={[s.deck, context && { marginTop: 0, flexGrow: 0 }]}>
                {['123', '456', '789', '.0x'].map(row => <View key={row} style={s.keyRow}>
                  {row.split('').map(k => <Pressable
                    key={k}
                    accessibilityRole="button"
                    accessibilityLabel={k === 'x' ? 'Delete digit' : k}
                    onPress={() => digit(k === 'x' ? 'delete' : k)}
                    style={({ pressed }) => [s.key, compact && { minHeight: 44 }, pressed && { backgroundColor: accent }]}>
                    {k === 'x' ? <Icon name="delete" /> : <Text style={s.number}>{k}</Text>}
                  </Pressable>)}
                </View>)}
              </View>}
              {context && <ImportFields context={context} state={imported} amount={amount} currency={currency}
                setCurrency={value => { imported.edit(); setCurrency(value); }} />}
            </Animated.View>
            <Pressable
              accessibilityRole="button"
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
  </Modal>;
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
  deck: { flexGrow: 1, maxHeight: 300, padding: 6, backgroundColor: C.white, borderRadius: 24, marginTop: 'auto' },
  keyRow: { flexDirection: 'row', flexGrow: 1 },
  key: { flex: 1, minHeight: 52, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  number: { fontSize: 24, fontWeight: '600', color: C.ink },
  submit: { minHeight: 54, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center', borderRadius: 28 },
  success: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  receipt: { alignItems: 'center', padding: 24, gap: 12, marginBottom: 18 },
  centered: { textAlign: 'center' },
  rule: { width: '100%', height: 1, backgroundColor: C.line, marginVertical: 5 },
  tick: { borderRadius: 36, padding: 15, marginBottom: 5 },
});
