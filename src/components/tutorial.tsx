import * as SecureStore from 'expo-secure-store';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { tutorialFor, tutorialKey, tourPosition, type AccountEntry, type Tutorial, type TourStep } from '@/lib/tutorial';
import { C, Icon } from './owe';
import { TourIllustration } from './tour-illustration';
import { version } from './update';

type Props = {
  userId: string;
  createdAt: string;
  entry: AccountEntry;
  canImport: boolean;
  paused: boolean;
  children: ReactNode;
};

// Keep a pending write ahead of subsequent reads if someone switches tabs immediately.
const pending = new Map<string, Promise<void>>();
function remember(key: string, step: Tutorial) {
  const write = (pending.get(key) ?? Promise.resolve())
    .then(() => SecureStore.setItemAsync(key, step))
    .catch(() => {});
  pending.set(key, write);
  void write.then(() => { if (pending.get(key) === write) pending.delete(key); });
}

export function HomeTutorial({ userId, createdAt, entry, canImport, paused, children }: Props) {
  const [step, setStep] = useState<Tutorial>();
  const key = tutorialKey(userId);
  useEffect(() => {
    let active = true;
    async function load() {
      await pending.get(key);
      const saved = await SecureStore.getItemAsync(key).catch(() => null);
      if (!active) return;
      const next = tutorialFor(entry, createdAt, saved, version, canImport);
      if (!saved && next === 'lend') remember(key, next);
      setStep(next);
    }
    void load();
    return () => { active = false; };
  }, [key, createdAt, entry, canImport]);

  function go(next: Tutorial) {
    setStep(next);
    remember(key, next);
  }

  if (!step) return null;
  if (step === 'done') return <>{children}</>;
  return paused ? null : <Guide step={step} go={go} />;
}

const android = Platform.OS === 'android';
const pages = {
  lend: {
    title: 'Record money you lent',
    body: 'Connect in People first. After sending money, tap Lend on Home, pick your friend, enter the amount and tap Record loan.',
  },
  borrow: {
    title: 'Ask to borrow',
    body: 'Tap Borrow on Home, pick a friend and enter the amount. Tap Ask to borrow. Once you get the money, open Activity and tap Confirm receipt.',
  },
  share: {
    title: android ? 'Share a payment' : 'Take a screenshot',
    body: android
      ? 'Open a completed payment in your payment app. Share the receipt as an image, or take a screenshot and tap Share on its preview.'
      : 'Open a completed payment in your payment app. Take a screenshot that shows the name, amount and payment status.',
  },
  chooseOwe: {
    title: android ? 'Choose Owe' : 'Open Owe',
    body: android
      ? 'Tap Owe in the share menu. If you don’t see it, open the full list of apps or use Import payment screenshot on Home.'
      : 'On Home, tap Import payment screenshot and select the screenshot you just saved.',
  },
  review: {
    title: 'Check before saving',
    body: 'Check the friend, amount and who sent the money. Owe may suggest a repayment if you already owe them. Tap the record button when everything looks right.',
  },
};

function Guide({ step, go }: { step: TourStep; go: (step: Tutorial) => void }) {
  const { index, count, previous, next } = tourPosition(step);
  const page = pages[step];
  const reduced = useReducedMotion();
  const share = step !== 'lend' && step !== 'borrow';
  return <Modal transparent animationType={reduced ? 'none' : 'fade'}
    onRequestClose={() => go(previous ?? 'done')} statusBarTranslucent>
    <SafeAreaView style={s.shade} accessibilityViewIsModal>
      <View style={s.frame}>
        <View style={s.row}>
          <Text style={s.kicker}>{share ? 'Share to Owe' : 'Getting started'} · {index + 1} of {count}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Skip tutorial" style={s.link} onPress={() => go('done')}>
            <Text style={s.light}>Skip</Text>
          </Pressable>
        </View>
        <View style={s.progress}>
          {Array.from({ length: count }, (_, i) =>
            <View key={i} style={[s.track, i <= index && { backgroundColor: C.lime }]} />)}
        </View>
        <ScrollView key={step} contentContainerStyle={s.content}>
          <TourIllustration step={step} />
          <View style={s.copy} accessible accessibilityLiveRegion="polite">
            <Text accessibilityRole="header" style={s.title}>{page.title}</Text>
            <Text style={s.body}>{page.body}</Text>
          </View>
        </ScrollView>
        <View style={s.row}>
          {previous && <Pressable accessibilityRole="button" style={s.link} onPress={() => go(previous)}>
            <Icon name="back" color={C.white} size={18} />
            <Text style={s.light}>Back</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" onPress={() => go(next)}
            style={({ pressed }) => [s.button, pressed && { opacity: 0.8 }]}>
            <Text style={s.bold}>{next === 'done' ? 'Got it' : 'Next'}</Text>
            <Icon name={next === 'done' ? 'check' : 'forward'} size={18} />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}

// Replays do not change the account’s first-run progress.
export function TutorialLinks({ canImport }: { canImport: boolean }) {
  const [step, setStep] = useState<Tutorial>('done');
  function link(start: 'lend' | 'share', label: string) {
    return <Pressable accessibilityRole="button" style={s.item}
      onPress={() => { Keyboard.dismiss(); setStep(start); }}>
      <Icon name={start === 'lend' ? 'record' : 'share'} size={19} color={C.green} />
      <Text style={[s.bold, { flex: 1 }]}>{label}</Text>
      <Icon name="right" size={17} color={C.muted} />
    </Pressable>;
  }
  return <View style={s.guides}>
    <Text style={s.caption}>App guides</Text>
    {link('lend', 'Lending and borrowing')}
    {canImport && link('share', 'Share to Owe')}
    {step !== 'done' && <Guide step={step} go={setStep} />}
  </View>;
}

const s = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(10,26,21,0.93)' },
  frame: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  kicker: { color: C.lime, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  progress: { flexDirection: 'row', gap: 6, marginTop: 3 },
  track: { height: 4, borderRadius: 2, flex: 1, backgroundColor: '#51645D' },
  content: { flexGrow: 1, justifyContent: 'center', gap: 28, paddingVertical: 26 },
  copy: { gap: 12 },
  title: { color: C.white, fontWeight: '800', fontSize: 29, letterSpacing: -0.8 },
  body: { color: '#E2ECE4', fontSize: 17, lineHeight: 25 },
  bold: { fontSize: 16, color: C.ink, fontWeight: '700' },
  light: { fontSize: 16, color: C.white, fontWeight: '600' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 6 },
  button: { marginLeft: 'auto', backgroundColor: C.lime, borderRadius: 26, minHeight: 50,
    paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  guides: { borderRadius: 22, backgroundColor: C.white, marginTop: 16, paddingHorizontal: 18, paddingVertical: 12 },
  caption: { fontSize: 14, color: C.muted, fontWeight: '600', marginBottom: 4 },
  item: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48 },
});
