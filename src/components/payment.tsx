import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Connection, api } from '@/lib/api';
import { FormInput, FormScroll, useKeyboardTop } from './form-scroll';
import { C, Icon, money, RoundButton } from './owe';

type Input = Parameters<typeof api.createTransaction>[2];
type Props = {
  mode: 'request' | 'offline';
  people: Connection[];
  close: () => void;
  save: (input: Input) => Promise<boolean>;
  busy: boolean;
};

export function Payment({ mode, people, close, save, busy }: Props) {
  // Android dialogs can resize independently of the activity's keyboard events.
  const fullHeight = useRef(0);
  const [resized, setResized] = useState(false);
  const typing = useKeyboardTop() !== undefined || resized;
  const noteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [person, select] = useState<Connection>();
  const [query, search] = useState('');
  const [amount, change] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [note, setNote] = useState('');
  const [privateEntry, toggle] = useState(false);
  const [done, finish] = useState(false);
  const reduced = useReducedMotion();
  const request = mode === 'request';
  const valid = Number(amount) > 0 && /^[A-Z]{3}$/.test(currency);
  const matches = people.filter(p => (p.name + ' ' + p.email).toLowerCase().includes(query.trim().toLowerCase()));
  const back = () => { if (!busy) { if (person && !done) select(undefined); else close(); } };
  function digit(key: string) {
    Keyboard.dismiss();
    change(old => {
      if (key === 'delete') return old.slice(0, -1);
      const next = key === '.' && !old ? '0.' : (old + key).replace(/^0(?=\d)/, '');
      return /^\d{1,13}(\.\d{0,2})?$/.test(next) ? next : old;
    });
  }
  async function submit() {
    if (!person || busy || !valid) return;
    Keyboard.dismiss();
    if (await save({ otherUserEmail: person.email, amount: Number(amount), currency, note: note.trim(), incognito: privateEntry })) finish(true);
  }
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={back}>
    <SafeAreaView
      onLayout={({ nativeEvent: { layout } }) => {
        fullHeight.current = Math.max(fullHeight.current, layout.height);
        setResized(fullHeight.current - layout.height > 100);
      }}
      style={{ flex: 1, backgroundColor: done ? C.lime : C.white }}>
      {done ? <Pressable accessibilityRole="button" onPress={close} style={s.success}>
        <Animated.View entering={ZoomIn.springify().damping(14)} style={s.tick}>
          <Icon name="check" color={C.lime} size={54} />
        </Animated.View>
        <Text style={s.title}>{request ? 'Loan request sent' : 'Loan recorded'}</Text>
        <Text style={s.detail}>
          {money(Number(amount), currency)}
          {request ? ' requested from ' : ' lent to '}
          {person?.name}
        </Text>
        <Text style={s.detail}>Waiting for confirmation · Tap to close</Text>
      </Pressable> : <>
        <View style={[s.head, typing && { paddingVertical: 4 }]}>
          <RoundButton name={person ? 'back' : 'close'} label={person ? 'Change person' : 'Close'} onPress={back} />
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.bold, { flexShrink: 1 }]}>{request ? 'Borrow money' : 'Lend money'}</Text>
          {typing ? <Pressable accessibilityRole="button" onPress={() => Keyboard.dismiss()} hitSlop={8} style={s.done}>
            <Text style={s.bold}>Done</Text>
          </Pressable> : person ? <RoundButton name="close" label="Close" onPress={() => { if (!busy) close(); }} /> : <View style={{ width: 44 }} />}
        </View>
        {!person ? <FormScroll key="picker" resetKey={query} contentContainerStyle={s.body}
          header={<View style={s.body}>
            <Text style={[s.title, typing && { display: "none" }]}>{request ? 'Who will you borrow from?' : 'Who did you lend to?'}</Text>
            <TextInput
              style={s.input}
              placeholder="Search connections" returnKeyType="done"
              placeholderTextColor={C.muted}
              autoCapitalize="none"
              autoCorrect={false}
              value={query}
              onChangeText={search} />
          </View>}>
          {matches.map(p => <Pressable key={p.userId} style={s.row} onPress={() => { Keyboard.dismiss(); select(p); }}>
            <Text style={s.initial}>{p.name.charAt(0).toUpperCase()}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.bold}>{p.name}</Text>
              <Text style={s.detail}>{p.email}</Text>
            </View>
            <Icon name={request ? 'request' : 'record'} />
          </Pressable>)}
          {!matches.length && <Text style={s.detail}>No matching connections.</Text>}
        </FormScroll> :
          <FormScroll key="details" contentContainerStyle={[s.body, { flexGrow: 1 }]}>
            <Animated.View entering={FadeInDown.duration(200)} pointerEvents={busy ? 'none' : 'auto'} style={{ gap: typing ? 6 : 12, flexGrow: 1 }}>
              <Text numberOfLines={1} style={[s.detail, { textAlign: 'center' }]}>{request ? 'From' : 'To'} {person.name}</Text>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[s.amount, typing && { fontSize: 32, letterSpacing: 0 }]}>
                {currency === 'INR' ? '₹' : ''}
                {amount || '0'}
              </Text>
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
              <View style={[s.row, typing && { paddingVertical: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.bold}>Private record</Text>
                  {!typing && <Text style={s.detail}>Exclude from shared balances</Text>}
                </View>
                <Switch accessibilityLabel="Private record" value={privateEntry} onValueChange={toggle} trackColor={{ true: C.green }} />
              </View>
              <View style={{ flex: 1, minHeight: 1 }} />
              {!typing && ['123', '456', '789', '.0x'].map(row => <View key={row} style={{ flexDirection: 'row', gap: 9 }}>
                {row.split('').map(k => <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={k === 'x' ? 'Delete digit' : k}
                  onPress={() => digit(k === 'x' ? 'delete' : k)}
                  style={({ pressed }) => [s.key, pressed && { backgroundColor: C.lime, transform: [{ scale: 0.95 }] }]}>
                  {k === 'x' ? <Icon name="delete" /> : <Text style={{ fontSize: 24, fontWeight: '600', color: C.ink }}>{k}</Text>}
                </Pressable>)}
              </View>)}
            </Animated.View>
            <Pressable
              accessibilityRole="button"
              disabled={!valid || busy}
              onPress={submit}
              style={({ pressed }) => [s.submit, { opacity: !valid ? 0.5 : pressed ? 0.75 : 1 }]}>
              {busy ? <ActivityIndicator color={C.ink} /> : <Text style={s.bold}>{request ? 'Ask to borrow' : 'Record loan'}</Text>}
            </Pressable>
          </FormScroll>}
      </>}
    </SafeAreaView>
  </Modal>;
}

const s = StyleSheet.create({
  done: { paddingHorizontal: 10, minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: C.paper, borderRadius: 24 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  body: { paddingHorizontal: 22, paddingBottom: 18, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  title: { fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -1 },
  bold: { fontSize: 16, fontWeight: '700', color: C.ink },
  detail: { fontSize: 14, color: C.muted, lineHeight: 21 },
  input: { backgroundColor: C.paper, borderRadius: 18, paddingHorizontal: 15, minHeight: 50, color: C.ink, fontSize: 16 },
  amount: { fontSize: 62, fontWeight: '800', letterSpacing: -2, textAlign: 'center', color: C.ink },
  key: { flex: 1, minHeight: 54, backgroundColor: C.paper, borderRadius: 26, justifyContent: 'center', alignItems: 'center' },
  submit: { minHeight: 58, justifyContent: 'center', alignItems: 'center', backgroundColor: C.lime, borderRadius: 30 },
  initial: { backgroundColor: C.paleGreen, padding: 14, borderRadius: 24, width: 48, textAlign: 'center', fontWeight: '800' },
  success: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 22 },
  tick: { backgroundColor: C.ink, borderRadius: 60, padding: 21 },
});
