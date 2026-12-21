import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { api, send, type Transaction, type ConnectionRequest } from '@/lib/api';
import { resolvedNotices, type Notice as Item } from '@/lib/workflow';
import { useReducedMotion } from 'react-native-reanimated';
import { C, EmptyState, Icon, RoundButton, Screen } from './owe';

async function dismissPresented(ids: Set<string>) {
  if (!enabled || !ids.size) return;
  const N = await import('expo-notifications');
  const presented = await N.getPresentedNotificationsAsync();
  for (const { request } of presented) {
    const id = request.content.data?.noticeId;
    if (typeof id === 'string' && ids.has(id)) await N.dismissNotificationAsync(request.identifier);
  }
}

type Feed = { items: Item[]; unread: number };
const path = '/api/notifications';
const enabled = Platform.OS === 'android' && Constants.expoConfig?.extra?.pushEnabled &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
let device: string | undefined;
let registration: Promise<void> | undefined;

export async function unregisterPush(token: string) {
  await registration?.catch(() => {});
  if (device) await send(path + '/device', { method: 'DELETE', token, body: { token: device } }).catch(() => {});
  device = undefined;
}

export function Inbox({ showBell, token, userId, history, incoming, go, refresh, onOpen }: {
  showBell: boolean; userId: string; history: Transaction[]; incoming: ConnectionRequest[]; onOpen: (open: boolean) => void;
  token: string; go: (page: Item['destination'], id?: string) => void; refresh: () => void;
}) {
  const reduced = useReducedMotion();
  const [raw, set] = useState<Feed>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const show = useCallback((value: boolean) => { setOpen(value); onOpen(value); }, [onOpen]);
  const resolved = useMemo(() => resolvedNotices(raw.items, history, incoming, userId), [raw, history, incoming, userId]);
  const hidden = new Set(resolved.map(item => item.id));
  const feed = {
    items: raw.items.filter(item => !hidden.has(item.id)),
    unread: Math.max(0, raw.unread - resolved.filter(item => !item.readAt).length),
  };
  const marked = useRef(new Set<string>());
  useEffect(() => {
    if (!resolved.length) return;
    let active = true;
    async function clear() {
      const unread = resolved.filter(item => !item.readAt && !marked.current.has(item.id));
      // A push can reach the phone before the account refresh. Verify missing
      // connection IDs against the server before marking them read.
      const current = unread.some(item => item.destination === 'Connections')
        ? await api.incomingConnections(token) : [];
      if (!active) return;
      const safe = resolved.filter(item => !current.some(request => request.id === item.referenceId));
      void dismissPresented(new Set(safe.map(item => item.id))).catch(() => {});
      for (const item of safe) {
        if (!active || item.readAt || marked.current.has(item.id)) continue;
        marked.current.add(item.id);
        await send(path + '/' + item.id + '/read', { token, method: 'POST' })
          .catch(() => marked.current.delete(item.id));
      }
    }
    void clear().catch(() => {});
    return () => { active = false; };
  }, [resolved, token]);
  const [error, fail] = useState(false);
  const [banner, flash] = useState<Item>();
  const [pushError, warn] = useState(false);
  const serial = useRef(0);
  const navigation = useRef({ go, refresh });
  useEffect(() => { navigation.current = { go, refresh }; }, [go, refresh]);
  const load = useCallback(async () => {
    const id = ++serial.current;
    try {
      const next = await send<Feed>(path, { token });
      if (serial.current === id) { set(next); fail(false); }
      return next;
    } catch { if (serial.current === id) fail(true); }
  }, [token]);

  const visit = useCallback(async (item?: Item) => {
    try {
      await send(path + (item ? '/' + item.id + '/read' : '/read-all'), { token, method: 'POST' });
      void load();
    } catch { fail(true); }
    if (item) {
      show(false); flash(undefined);
      navigation.current.go(item.destination, item.referenceId);
      navigation.current.refresh();
    }
  }, [token, load, show]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => flash(undefined), 5000);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(load);
    const app = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    const cleanup = [() => app.remove()];
    if (enabled) {
      // Expo Go does not support Android push registration.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const N = require('expo-notifications') as typeof import('expo-notifications');
      const receive = async (id: unknown, tap: boolean) => {
        const next = await load();
        if (!alive) return;
        const item = next?.items.find(row => row.id === id);
        if (tap && item) void visit(item);
        else if (tap) show(true);
        else if (item) { flash(item); navigation.current.refresh(); }
      };
      const incoming = N.addNotificationReceivedListener(n => void receive(n.request.content.data?.noticeId, false));
      const tapped = N.addNotificationResponseReceivedListener(r => {
        N.clearLastNotificationResponse();
        void receive(r.notification.request.content.data?.noticeId, true);
      });
      cleanup.push(() => incoming.remove(), () => tapped.remove());
      const last = N.getLastNotificationResponse();
      if (last) {
        N.clearLastNotificationResponse();
        void receive(last.notification.request.content.data?.noticeId, true);
      }
      const register = async (value: string) => {
        if (!alive) return;
        device = value;
        await send(path + '/device', { method: 'PUT', token, body: { token: value } });
      };
      const setup = async () => {
        await N.setNotificationChannelAsync('owe', { name: 'Owe updates', importance: N.AndroidImportance.HIGH });
        if (!alive || !(await N.requestPermissionsAsync()).granted || !alive) return;
        const changed = N.addPushTokenListener(t => { registration = register(t.data).catch(() => warn(true)); });
        cleanup.push(() => changed.remove());
        await register((await N.getDevicePushTokenAsync()).data);
      };
      registration = setup().catch(() => warn(true));
    }
    return () => { alive = false; cleanup.forEach(fn => fn()); };
  }, [load, token, visit, show]);

  return <>
    {showBell && <Pressable accessibilityRole="button" accessibilityLabel={`Notifications, ${feed.unread} unread`} onPress={() => { show(true); void load(); refresh(); }}
      style={{ marginLeft: 'auto', marginRight: 12, padding: 11, backgroundColor: C.white, borderRadius: 22 }}>
      <Icon name="bell" size={22} />
      {feed.unread > 0 && <Text style={{ position: 'absolute', top: -4, right: -4, backgroundColor: C.lime,
        fontWeight: '800', fontSize: 12, textAlign: 'center', minWidth: 20, lineHeight: 20, borderRadius: 10 }}>{Math.min(feed.unread, 99)}</Text>}
    </Pressable>}
    {banner && !open && !hidden.has(banner.id) && <Pressable onPress={() => void visit(banner)} style={{ position: 'absolute', left: 14, right: 14,
      top: 4, height: 60, padding: 10, borderRadius: 20, backgroundColor: C.ink, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Icon name="bell" color={C.lime}/><Text numberOfLines={2} style={{ color: C.white, flex: 1, fontWeight: '600' }}>{banner.message}</Text>
    </Pressable>}
    <Modal visible={open} animationType={reduced ? 'none' : 'slide'} onRequestClose={() => show(false)}>
      <Screen>
        <View style={s.safe}>
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>Notifications</Text>
            <RoundButton name="close" label="Close notifications" onPress={() => show(false)} />
          </View>
          {pushError && <Text style={s.message}>Phone alerts unavailable. Updates still appear here.</Text>}
          {!!feed.unread && <View style={s.controls}>
            <Text style={s.unread}>{feed.unread} unread</Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => void visit()}>
              <Text style={s.link}>Mark all as read</Text>
            </Pressable>
          </View>}
          {error ? <Pressable accessibilityRole="button" onPress={() => void load()}>
            <Text style={[s.message, { color: C.red }]}>Couldn’t update notifications. Tap to retry.</Text>
          </Pressable> : !feed.items.length &&
            <EmptyState icon="check" title="You’re all caught up" body="New updates will appear here." />}
          <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
            <View style={s.list}>
              {feed.items.map((item, index) => {
                const connection = item.destination === 'Connections';
                const date = new Date(item.createdAt);
                const day = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
                const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
                return <Pressable key={item.id} accessibilityRole="button" onPress={() => void visit(item)}
                  style={({ pressed }) => [s.row, index > 0 && s.border, pressed && { opacity: 0.6 }]}>
                  <View style={[s.icon, { backgroundColor: item.readAt ? C.paper : connection ? C.paleBlue : C.paleGreen }]}>
                    <Icon name={connection ? 'Connections' : 'receipt'} color={item.readAt ? C.muted : connection ? C.blue : C.green} size={19} />
                  </View>
                  <View style={{ flex: 1, gap: 5 }}>
                    <Text style={[s.text, !item.readAt && { fontWeight: '600' }]}>{item.message}</Text>
                    <Text style={s.date}>{day} · {time}</Text>
                  </View>
                  {!item.readAt && <View style={s.dot} />}
                </Pressable>;
              })}
            </View>
          </ScrollView>
        </View>
      </Screen>
    </Modal>
  </>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 16 },
  title: { flex: 1, fontSize: 28, fontWeight: '800', letterSpacing: -1, color: C.ink },
  message: { color: C.muted, fontSize: 14, lineHeight: 20, paddingBottom: 14 },
  controls: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap' },
  unread: { color: C.ink, fontWeight: '600', fontSize: 15 },
  link: { color: C.green, fontWeight: '600', fontSize: 13 },
  list: { backgroundColor: C.white, borderRadius: 20, paddingHorizontal: 15 },
  border: { borderTopWidth: 1, borderColor: C.line },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 16, alignItems: 'center' },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  text: { color: C.ink, fontSize: 14, lineHeight: 20 },
  date: { color: C.muted, fontSize: 12 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.green },
});
