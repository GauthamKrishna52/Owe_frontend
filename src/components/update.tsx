import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { newerRelease, reminderDue } from '@/lib/releases';
import { useDialog } from './dialogs';
import { C, Icon } from './owe';

export const version = Constants.expoConfig?.version ?? '';
const feed = process.env.EXPO_PUBLIC_RELEASE_URL ?? 'https://api.github.com/repos/GauthamKrishna52/Owe_frontend/releases/latest';
type Release = NonNullable<ReturnType<typeof newerRelease>>;
const key = (release: Release) => 'owe.update.' + release.version;

export function useRelease() {
  const [release, setRelease] = useState<Release>();
  const [remind, setRemind] = useState(false);
  const dialog = useDialog();
  useEffect(() => {
    if (!feed.startsWith('https://') || !version) return;
    let lastCheck = 0;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function check(signal: AbortSignal) {
      const response = await fetch(feed, { signal, credentials: 'omit' });
      if (!response.ok) return;
      const latest = newerRelease(version, await response.json());
      if (signal.aborted) return;
      if (!latest) { setRelease(undefined); setRemind(false); return; }
      setRelease(latest);
      const last = await SecureStore.getItemAsync(key(latest));
      if (!signal.aborted) setRemind(reminderDue(last, Date.now()));
    }
    // Updates must never delay startup or block an offline session.
    function refresh() {
      if (Date.now() - lastCheck < 24 * 60 * 60 * 1000) return;
      lastCheck = Date.now();
      controller = new AbortController();
      timer = setTimeout(() => controller?.abort(), 7000);
      void check(controller.signal).catch(() => {}).finally(() => clearTimeout(timer));
    }
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
      if (state === 'background') setRemind(false);
    });
    return () => { subscription.remove(); clearTimeout(timer); controller?.abort(); };
  }, []);
  function open() {
    if (release) void Linking.openURL(release.url).catch(() => dialog('Couldn’t open update', 'Try again from your profile.'));
  }
  return { release, remind, dismiss: () => setRemind(false), open };
}

export function UpdateBanner({ update }: { update: ReturnType<typeof useRelease> }) {
  const { release, dismiss, open } = update;
  useEffect(() => {
    if (release) void SecureStore.setItemAsync(key(release), String(Date.now())).catch(() => {});
  }, [release]);
  if (!release) return null;
  return <View style={s.card}>
    <Pressable style={{ flex: 1, gap: 3 }} accessibilityRole="link" onPress={() => { dismiss(); open(); }}>
      <Text style={s.title}>Owe {release.version} is available</Text>
      <Text style={s.link}>View update →</Text>
    </Pressable>
    <Pressable onPress={dismiss} accessibilityLabel="Remind me in a week" hitSlop={12}><Icon name="close" size={20} /></Pressable>
  </View>;
}
const s = StyleSheet.create({
  card: { marginHorizontal: 20, marginVertical: 6, padding: 14, borderRadius: 18, backgroundColor: C.paleGreen, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 15, color: C.ink, fontWeight: '700' },
  link: { fontSize: 14, color: C.green, fontWeight: '700' },
});
