import * as SecureStore from 'expo-secure-store';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { tutorialFor, tutorialKey, type AccountEntry, type Tutorial } from '@/lib/tutorial';
import { C, Icon } from './owe';
import { SummaryCard } from './summary-card';
import { version } from './update';

type Props = {
  userId: string;
  createdAt: string;
  entry: AccountEntry;
  canImport: boolean;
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

export function HomeTutorial({ userId, createdAt, entry, canImport, children }: Props) {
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
  const share = step === 'share';
  const lend = step === 'lend';
  const heading = share ? 'Share to Owe' : lend ? 'Lend' : 'Borrow';
  const intro = share ? 'New in Owe 1.2' : lend ? 'Getting started · 1 of 2' : 'Getting started · 2 of 2';

  return <SummaryCard tone={share ? 'brand' : lend ? 'lavender' : 'mint'} style={s.card}>
    <View style={s.row}>
      <Text style={s.caption}>{intro}</Text>
      {!share && <Pressable accessibilityRole="button" accessibilityLabel="Skip tutorial" hitSlop={8}
        onPress={() => go('done')}><Text style={s.link}>Skip</Text></Pressable>}
    </View>
    <View style={s.titleRow}>
      <View style={[s.icon, { backgroundColor: share ? C.white : lend ? C.lavender : C.lime }]}>
        <Icon name={share ? 'receipt' : lend ? 'record' : 'request'} size={21} />
      </View>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.title}>{heading}</Text>
    </View>
    {share ? <>
      <Text style={s.body}>{Platform.OS === 'android'
        ? <>Take a screenshot of a completed payment. Tap <Text style={s.bold}>Share</Text> and choose <Text style={s.bold}>Owe</Text>.</>
        : <>Save a screenshot of a completed payment. On Home, tap <Text style={s.bold}>Import payment screenshot</Text> and choose the image.</>}</Text>
      <Text style={s.body}>Owe fills in what it can. Check the friend, amount and payment type before saving.</Text>
    </> : lend ? <>
      <Text style={s.body}>Connect with your friend in <Text style={s.bold}>People</Text> first.</Text>
      <Text style={s.body}>After you send money, tap <Text style={s.bold}>Lend</Text> on Home. Choose your friend, enter the amount and tap <Text style={s.bold}>Record loan</Text>. Your friend confirms they received it.</Text>
    </> : <>
      <Text style={s.body}>Tap <Text style={s.bold}>Borrow</Text> on Home. Choose a friend, enter the amount and tap <Text style={s.bold}>Ask to borrow</Text>.</Text>
      <Text style={s.body}>Once you receive the money, open the request in <Text style={s.bold}>Activity</Text> and tap <Text style={s.bold}>Confirm receipt</Text>.</Text>
    </>}
    <View style={s.actions}>
      {step === 'borrow' && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => go('lend')}>
        <Text style={s.link}>Back</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" onPress={() => go(lend ? 'borrow' : 'done')}
        style={({ pressed }) => [s.button, pressed && { opacity: 0.8 }]}>
        <Text style={s.buttonLabel}>{lend ? 'Next' : 'Got it'}</Text>
        <Icon name={lend ? 'forward' : 'check'} size={17} color={C.white} />
      </Pressable>
    </View>
  </SummaryCard>;
}

const s = StyleSheet.create({
  card: { padding: 18, gap: 12, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  caption: { fontSize: 13, fontWeight: '600', color: C.muted, flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  title: { color: C.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.6, flexShrink: 1 },
  body: { color: C.ink, fontSize: 15, lineHeight: 22 },
  bold: { fontWeight: '700' },
  link: { color: C.green, fontSize: 15, fontWeight: '700', paddingVertical: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { marginLeft: 'auto', backgroundColor: C.deep, borderRadius: 24, paddingHorizontal: 20, minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center' },
  buttonLabel: { color: C.white, fontWeight: '700', fontSize: 15 },
});
