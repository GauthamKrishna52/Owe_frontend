import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { SafeAreaView } from 'react-native-safe-area-context';
import { send } from '@/lib/api';
import { C, Icon } from './owe';

type Item = { id: string; message: string; destination: 'Activity' | 'Connections'; createdAt: string; readAt: string | null };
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

export function Inbox({ token, go, refresh }: {
  token: string; go: (page: Item['destination']) => void; refresh: () => void;
}) {
  const [feed, set] = useState<Feed>({ items: [], unread: 0 });
  const [open, show] = useState(false);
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
      navigation.current.go(item.destination);
      navigation.current.refresh();
    }
  }, [token, load]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => flash(undefined), 5000);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    let alive = true;
    void load();
    const app = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    const cleanup = [() => app.remove()];
    if (enabled) {
      const N = require('expo-notifications') as typeof import('expo-notifications');
      const receive = async (id: unknown, tap: boolean) => {
        const next = await load();
        if (!alive) return;
        const item = next?.items.find(row => row.id === id);
        if (tap && item) void visit(item);
        else if (tap) show(true);
        else if (item) flash(item);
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
  }, [load, token, visit]);

  return <>
    <Pressable accessibilityLabel={`Notifications, ${feed.unread} unread`} onPress={() => { show(true); void load(); }}
      style={{ marginLeft: 'auto', marginRight: 12, padding: 10, backgroundColor: C.white, borderRadius: 18 }}>
      <Icon name="bell" size={22} />
      {feed.unread > 0 && <Text style={{ position: 'absolute', top: -4, right: -4, backgroundColor: C.lime,
        fontWeight: '800', fontSize: 12, textAlign: 'center', minWidth: 20, lineHeight: 20, borderRadius: 10 }}>{Math.min(feed.unread, 99)}</Text>}
    </Pressable>
    {banner && !open && <Pressable onPress={() => void visit(banner)} style={{ position: 'absolute', left: 14, right: 14,
      top: 4, height: 60, padding: 10, borderRadius: 20, backgroundColor: C.ink, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Icon name="bell" color={C.lime}/><Text numberOfLines={2} style={{ color: C.white, flex: 1, fontWeight: '600' }}>{banner.message}</Text>
    </Pressable>}
    <Modal visible={open} animationType="slide" onRequestClose={() => show(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.paper, padding: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 16 }}>
          <Text style={{ fontSize: 28, fontWeight: '800', color: C.ink }}>Notifications</Text>
          <Pressable accessibilityLabel="Close" hitSlop={12} onPress={() => show(false)}><Icon name="close"/></Pressable>
        </View>
        {pushError && <Text style={{ color: C.muted }}>Phone alerts unavailable. Updates still appear here.</Text>}
        {!!feed.unread && <Pressable onPress={() => void visit()}><Text style={{ color: C.green, fontWeight: '700', paddingVertical: 14 }}>Mark all as read</Text></Pressable>}
        {error ? <Pressable onPress={() => void load()}><Text style={{ color: C.red }}>Couldn’t update notifications. Tap to retry.</Text></Pressable>
          : !feed.items.length && <Text style={{ color: C.muted }}>Connection and payment updates will appear here.</Text>}
        <ScrollView contentContainerStyle={{ gap: 10, paddingVertical: 12 }}>
          {feed.items.map(item => <Pressable key={item.id} onPress={() => void visit(item)}
            style={{ backgroundColor: C.white, borderRadius: 20, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ backgroundColor: item.readAt ? C.paper : C.lime, padding: 10, borderRadius: 16 }}><Icon name={item.destination} size={20}/></View>
            <View style={{ flex: 1, gap: 5 }}>
              <Text style={{ color: C.ink, fontSize: 15, lineHeight: 21, fontWeight: item.readAt ? '400' : '700' }}>{item.message}</Text>
              <Text style={{ color: C.muted, fontSize: 12 }}>{new Date(item.createdAt).toLocaleString()}</Text>
            </View>
            {!item.readAt && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.green }}/>}
          </Pressable>)}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}
