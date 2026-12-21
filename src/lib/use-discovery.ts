import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import { useDialog } from '@/components/dialogs';
import { api, type PhoneSettings } from './api';
import { matchPeople, type Contact, type Person } from './contacts';

const reader = requireOptionalNativeModule<{
  read(): Promise<Contact[]>;
  permission(request: boolean): Promise<'granted' | 'limited' | 'blocked'>;
}>('OweContacts');

async function permission(request: boolean) {
  if (Platform.OS === 'ios') return reader!.permission(request);
  const key = PermissionsAndroid.PERMISSIONS.READ_CONTACTS;
  if (await PermissionsAndroid.check(key)) return 'granted';
  if (!request) return 'blocked';
  const result = await PermissionsAndroid.request(key);
  return result === 'never_ask_again' ? 'blocked' : result;
}

export function errorText(error: unknown) {
  switch ((error as { status?: number })?.status) {
    case 400: return 'Check the number and include the country code for numbers outside India.';
    case 409: return 'That number is already linked to another Owe account.';
    case 429: return 'Too many contacts checked recently. Try again in an hour.';
    case 503: return 'Phone matching is temporarily unavailable.';
    default: return 'Couldn’t complete this. Check your connection and try again.';
  }
}

type State = 'off' | 'loading' | 'ready' | 'blocked' | 'error';
export type Discovery = ReturnType<typeof useDiscovery>;

export function useDiscovery(token: string | null, id: string | undefined, peopleTab: boolean) {
  const dialog = useDialog();
  const key = id && 'contacts.' + id;
  const [phone, updatePhone] = useState<PhoneSettings | null>();
  const [dismissed, dismiss] = useState(true);
  const [people, setPeople] = useState<Person[]>([]);
  const [state, setState] = useState<State>('off');
  const [error, setError] = useState('');
  const session = useRef<AbortController | null>(null);

  const last = useRef(0);
  const running = useRef<AbortController | null>(null);
  const loadPhone = useCallback(() => {
    if (!token || !key) return;
    const current = session.current;
    api.phone(token).then(value => {
      if (current && !current.signal.aborted) updatePhone(value);
    }).catch(() => { if (current && !current.signal.aborted) updatePhone(null); });
  }, [key, token]);

  useEffect(() => {
    const controller = new AbortController();
    session.current = controller;
    let alive = true;
    last.current = 0;
    void Promise.resolve().then(() => {
      if (!alive) return;
      setPeople([]); setState('off'); updatePhone(undefined); dismiss(true);
      loadPhone();
    });
    if (key && reader) SecureStore.getItemAsync(key).then(value => {
      if (alive && value) setState(previous => previous === 'off' ? 'ready' : previous);
    }).catch(() => {});
    if (key) SecureStore.getItemAsync(key + '.hide').then(value => {
      if (alive) dismiss(!!value);
    }).catch(() => {});
    return () => {
      alive = false;
      controller.abort();
      running.current?.abort();
      running.current = null;
    };
  }, [key, loadPhone]);

  function hide() {
    dismiss(true);
    if (key) void SecureStore.setItemAsync(key + '.hide', '1').catch(() => {});
  }

  const sync = useCallback(async (request = false, force = false) => {
    if (!key || !reader || !token || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    const active = () => !controller.signal.aborted;
    try {
      if (!request && !(await SecureStore.getItemAsync(key))) return;
      if (!active()) return;
      const access = await permission(request);
      if (!active()) return;
      if (request && access !== 'denied') await SecureStore.setItemAsync(key, '1');
      if (!active()) return;
      if (access === 'blocked' || access === 'denied') {
        setPeople([]); last.current = 0;
        setState(access === 'blocked' ? 'blocked' : 'off');
        return;
      }
      if (!active() || (!force && access !== 'limited' && Date.now() - last.current < 1800000)) return;
      setState('loading');
      if (access === 'limited') setPeople([]);
      const matches = await matchPeople(await reader.read(), numbers => api.matchContacts(token, numbers, controller.signal), active);
      if (active()) {
        setPeople(matches); setState('ready'); last.current = Date.now();
      }
    } catch (e) {
      if (active()) { setPeople([]); setError(errorText(e)); setState('error'); last.current = 0; }
    } finally {
      if (active()) running.current = null;
    }
  }, [key, token]);

  useEffect(() => {
    if (peopleTab) void Promise.resolve().then(() => sync());
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active' && peopleTab) void sync();
    });
    return () => sub.remove();
  }, [peopleTab, sync]);

  function enable() {
    dialog('Find friends on Owe?', 'Owe will send phone numbers from your contacts for matching when you open People. Saved names stay on this device. You can stop matching at any time.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Continue', onPress: () => sync(true, true) },
    ]);
  }

  async function stop() {
    if (!key) return;
    running.current?.abort(); running.current = null; last.current = 0;
    setPeople([]); setState('off');
    try { await SecureStore.deleteItemAsync(key); }
    catch { dialog('Couldn’t save your preference', 'Turn off Contacts in your device settings to stop matching.'); }
  }

  async function savePhone(change: () => Promise<PhoneSettings>) {
    const current = session.current;
    const next = await change();
    if (current && !current.signal.aborted) {
      updatePhone(next);
      if (!next.lastFour) hide();
    }
  }

  return { phone, savePhone, loadPhone, token, dismissed, hide, available: !!reader, people, state, error,
    enable, stop, refresh: () => sync(false, true), settings: () => Linking.openSettings() };
}
