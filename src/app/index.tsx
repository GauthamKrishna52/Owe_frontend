import { normalizePhone, searchSaved, type Person } from '@/lib/contacts';
import { useDiscovery, errorText, type Discovery } from '@/lib/use-discovery';
import { DialogProvider, useDialog } from '@/components/dialogs';
import { Inbox, unregisterPush } from '@/components/inbox';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, BackHandler, Keyboard, Modal, Platform, Pressable,
  RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  api, Balance, clearToken, Connection, ConnectionRequest, getStoredToken,
  login, loginWithGoogle, logout, Profile, register, Transaction,
} from '@/lib/api';

import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown, FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { FormInput, FormScroll, useKeyboardTop } from '@/components/form-scroll';
import { ActivityTab, TransactionCard, TransactionDetails, TransactionRow } from '@/components/activity';
import { SummaryCard } from '@/components/summary-card';
import { BalanceCard } from '@/components/balance-card';
import { Avatar, Brand, C, column, EmptyState, Icon, LoanActions, type PaymentMode, RoundButton, Screen, SearchBox, Skeleton } from '@/components/owe';
import { needsResponse, suggestions, type Repayment, type TransactionAction } from '@/lib/workflow';
import { Settlement } from '@/components/settlement';
import { HomeTutorial, TutorialLinks } from '@/components/tutorial';
import type { AccountEntry } from '@/lib/tutorial';
import { UpdateBanner, useRelease, version } from '@/components/update';
import { useReceipt } from '@/lib/use-receipt';
import { Payment } from '@/components/payment';

type Tab = 'Home' | 'Connections' | 'Activity' | 'Profile';
type Snapshot = { profile: Profile | null; balance: Balance | null; connections: Connection[]; incomingConnections: ConnectionRequest[]; outgoingConnections: ConnectionRequest[]; history: Transaction[] };
const EMPTY: Snapshot = { profile: null, balance: null, connections: [], incomingConnections: [], outgoingConnections: [], history: [] };
type PaymentStart = { mode: PaymentMode; person?: Connection; currency?: string };
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const showGoogle = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && !!GOOGLE_WEB_CLIENT_ID;

export default function HomeScreen() {
  return <DialogProvider><AccountScreen /></DialogProvider>;
}

function AccountScreen() {
  const showDialog = useDialog();
  const update = useRelease();
  const reduced = useReducedMotion();
  const [review, setReview] = useState(false);
  const seen = useRef(new Set<string>());
  const [inboxOpen, setInboxOpen] = useState(false);
  const typing = useKeyboardTop() !== undefined;
  const [token, setToken] = useState<string | null>(null);
  const [screen, setScreen] = useState<'auth' | 'app'>('auth');
  const { page } = useLocalSearchParams<{ page?: Tab }>();
  const tabs: Tab[] = ['Home', 'Connections', 'Activity', 'Profile'];
  const tab = page && tabs.includes(page) ? page : 'Home';
  const [friend, filterByFriend] = useState<Connection>();
  const [details, setDetails] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (tab !== 'Profile' || !settingsOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSettingsOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [tab, settingsOpen]);
  const setTab = (page: Tab, person?: Connection) => {
    setSettingsOpen(false);
    Keyboard.dismiss();
    filterByFriend(person);
    router.setParams({ page });
  };
  const openEntry = (id: string) => { Keyboard.dismiss(); setReview(false); setDetails(id); };
  const [restoring, restore] = useState(true);
  const lock = useRef(false);
  const sequence = useRef(0);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [entry, setEntry] = useState<AccountEntry>('existing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [modal, setModal] = useState<PaymentStart | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [searchStatus, setSearchStatus] = useState('');
  const discovery = useDiscovery(token, data.profile?.id, tab === 'Connections');
  const scanner = useReceipt(!!token && !!data.profile && !modal && !details && !inboxOpen && !busy);
  const clearScan = scanner.close;
  const [globalSearch, setGlobalSearch] = useState(false);
  const saved = searchSaved(discovery.people, query);
  const localOnly = (saved.length > 0 || discovery.state === 'loading') && !globalSearch;
  const [retry, again] = useState(0);
  const reset = useCallback(() => {
    sequence.current++;
    setToken(null);
    setEntry('existing');
    clearScan();
    setSettingsOpen(false);
    setScreen('auth');
    setData(EMPTY);
    setReview(false);
    setInboxOpen(false);
    seen.current.clear();
    setAuthPassword('');
    setProfileName(null);
    setModal(null);
    setDetails(undefined);
    filterByFriend(undefined);
    setQuery('');
    setResults([]);
    setRefreshing(false);
    setLoading(false);
  }, [clearScan]);

  const load = useCallback(async (activeToken: string, spinner = false, opening = false) => {
    const id = ++sequence.current;
    if (spinner) setRefreshing(true);
    try {
      const [profile, balance, connections, incomingConnections, outgoingConnections, history] = await Promise.all([
        api.profile(activeToken), api.balance(activeToken), api.connections(activeToken), api.incomingConnections(activeToken), api.outgoingConnections(activeToken), api.history(activeToken),
      ]);
      if (id !== sequence.current) return;
      setData({ profile, balance, connections, incomingConnections, outgoingConnections, history });
      const prompts = [...incomingConnections.map(r => r.id),
        ...history.filter(tx => needsResponse(tx, profile.id)).map(tx => tx.id + tx.status)];
      if (!prompts.length) setReview(false);
      else if (opening && prompts.some(key => !seen.current.has(key))) setReview(true);
      seen.current = new Set(prompts);
    } catch (error) {
      if (id !== sequence.current) return;
      const message = error instanceof Error ? error.message : 'Could not load your account.';
      if (message.toLowerCase().includes('401') || message.toLowerCase().includes('unauthorized')) {
        await clearToken(); reset();
        showDialog('Session expired', 'Please sign in again.');
      } else {
        setReview(false);
        setDetails(undefined);
        showDialog('Could not refresh', message);
      }
    } finally { if (id === sequence.current) { setLoading(false); setRefreshing(false); } }
  }, [reset, showDialog]);

  useEffect(() => {
    let alive = true;
    getStoredToken().then((saved) => { if (alive && saved) { setLoading(true); setToken(saved); setScreen('app'); } else if (alive) setLoading(false); })
      .catch(() => { if (alive) showDialog('Please sign in again'); })
      .finally(() => { if (alive) restore(false); });
    return () => { alive = false; };
  }, [showDialog]);
  useEffect(() => {
    if (!token || screen !== 'app') return;
    void Promise.resolve().then(() => load(token, false, true));
    let background = false;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') background = true;
      if (state === 'active' && background) {
        background = false;
        if (!lock.current) void load(token, true, true);
      }
    });
    return () => subscription.remove();
  }, [token, screen, load]);

  useEffect(() => {
    const term = query.trim();
    if (localOnly || tab !== 'Connections' || !token || !term) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const matches = await api.searchUsers(token, term);
        if (active) { setResults(matches); setSearchStatus(matches.length ? '' : 'No matching people.'); }
      } catch { if (active) setSearchStatus('Search unavailable. Tap to retry.'); }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [token, query, tab, retry, localOnly]);

  function search(value: string) {
    setGlobalSearch(false); setQuery(value); setResults([]); setSearchStatus(value.trim() ? 'Searching…' : '');
    again(n => n + 1);
  }

  const handleAuth = async () => {
    if (!authEmail.trim() || !authPassword || (authMode === 'register' && (!authName.trim() || !authUsername.trim()))) { showDialog('Missing details', 'Enter all required details.'); return; }
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const newToken = authMode === 'login'
        ? await login(authEmail.trim(), authPassword)
        : await register(authName.trim(), authUsername.trim(), authEmail.trim(), authPassword);
      setEntry(authMode === 'register' ? 'registered' : 'existing');
      setLoading(true);
      setAuthPassword('');
      setToken(newToken);
      setScreen('app');
      setTab('Home');
    } catch (error) {
      showDialog(authMode === 'login' ? 'Sign in failed' : 'Could not register', error instanceof Error ? error.message : 'Please try again.');
    }
    finally { lock.current = false; setBusy(false); }
  };

  const handleGoogleAuth = async () => {
    if (!GOOGLE_WEB_CLIENT_ID) {
      showDialog('Google sign-in unavailable', 'Please sign in with your email and password.');
      return;
    }
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
      GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      if (result.type !== 'success') return;
      const idToken = result.data.idToken ?? (await GoogleSignin.getTokens()).idToken;
      if (!idToken) throw new Error('Google did not return an ID token. Check the Web OAuth client ID.');
      const googleStarted = Date.now();
      const newToken = await loginWithGoogle(idToken);
      setEntry({ googleStarted, googleFinished: Date.now() });
      setLoading(true);
      setAuthPassword('');
      setToken(newToken);
      setScreen('app');
      setTab('Home');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      if (!message.toLowerCase().includes('cancel')) showDialog('Google sign-in failed', message);
    } finally { lock.current = false; setBusy(false); }
  };

  const refresh = () => { if (token && !lock.current) void load(token, true, !data.profile); };
  const withAction = async (action: () => Promise<unknown>, success?: string) => {
    if (!token || lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      await load(token);
      if (success) showDialog('Done', success);
      return true;
    } catch (error) {
      setReview(false);
      setDetails(undefined);
      void load(token, true);
      showDialog('Could not complete action', error instanceof Error ? error.message : 'Please try again.');
      return false;
    } finally { lock.current = false; setBusy(false); }
  };
  const sendConnection = (user: Person) => showDialog('Send connection request?', `Send a request to ${user.name} (@${user.username})?`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Send request', onPress: () => withAction(() => api.sendConnection(token!, user.id), 'Connection request sent.') },
  ]);
  const respondConnection = (id: string, accept: boolean) => withAction(async () => {
    await api.respondConnection(token!, id, accept);
    setData(previous => ({ ...previous, incomingConnections: previous.incomingConnections.filter(r => r.id !== id) }));
  });
  const transactionAction = (id: string, action: TransactionAction) => withAction(async () => {
    const updated = await api.transactionAction(token!, id, action);
    setData(previous => ({ ...previous, history: previous.history.map(tx => tx.id === id ? updated : tx) }));
  });
  const record = (payment: Repayment, amount: string) => withAction(async () => {
    // Both endpoints check the amount under a database lock before accepting it.
    const tx = payment.kind === 'shared'
      ? await api.settle(token!, payment.recipientId, payment.currency, amount)
      : await api.repay(token!, payment.loanId, amount);
    setData(previous => ({ ...previous, history: [tx, ...previous.history.filter(t => t.id !== tx.id)] }));
  }, 'Repayment recorded. Your balance will change when the recipient confirms receipt.');
  const removeConnection = (userId: string, name: string) => showDialog('Remove connection?', `Remove ${name} from your connections?`, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => withAction(() => api.removeConnection(token!, userId), 'Connection removed.') },
  ]);
  const doLogout = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { if (token) { await unregisterPush(token); await logout(token); } }
    catch { await clearToken(); }
    finally { reset(); lock.current = false; setBusy(false); }
  };

  if (restoring || (loading && !data.profile)) return <Skeleton />;
  if (screen === 'auth') return <AuthView
    update={update}
    mode={authMode}
    setMode={setAuthMode}
    name={authName}
    setName={setAuthName}
    username={authUsername}
    setUsername={setAuthUsername}
    email={authEmail}
    setEmail={setAuthEmail}
    password={authPassword}
    setPassword={setAuthPassword}
    busy={busy}
    onSubmit={handleAuth}
    onGoogle={handleGoogleAuth} />;
  if (!data.profile || !token) return <SafeAreaView style={styles.loading}>
    <Brand />
    <Text style={styles.subheading}>Your account couldn’t load.</Text>
    <PrimaryButton title="Try again" busy={refreshing} onPress={refresh} />
    <Pressable onPress={doLogout}><Text style={styles.logoutText}>Sign out</Text></Pressable>
  </SafeAreaView>;

  const currentId = data.profile.id;
  const showHomeBar = tab === 'Home' && !typing;
  const payments = data.history.filter(tx => needsResponse(tx, currentId));
  const count = payments.length + data.incomingConnections.length;
  const selected = details ? data.history.find(tx => tx.id === details) : undefined;
  const reviewing = !scanner.pending && review && count > 0 && !modal && !inboxOpen && !typing && !selected;
  const importing = !modal && !inboxOpen && !selected ? scanner.pending : undefined;
  // Android payments share the activity window. Preserve the tab and its listeners underneath.
  const account = <Screen hidden={Platform.OS === 'android' && !!(modal || importing)}>
    {/* Keep notification listeners mounted when switching tabs. */}
    <View pointerEvents="box-none" style={showHomeBar ? styles.topbar : styles.notificationOverlay}>
      {showHomeBar && <Brand name={data.profile.name} />}
      <Inbox key={currentId} showBell={showHomeBar} token={token} userId={currentId} history={data.history} incoming={data.incomingConnections}
        go={(page, id) => {
          setReview(false);
          setDetails(page === 'Activity' ? id : undefined);
          if (page === 'Connections') search('');
          setTab(page);
        }} refresh={refresh} onOpen={setInboxOpen} />
      {showHomeBar && <Pressable accessibilityRole="button" hitSlop={4} accessibilityLabel="Open profile" onPress={() => setTab('Profile')}>
        <Avatar name={data.profile.name} />
      </Pressable>}
    </View>
    {showHomeBar && update.remind && !reviewing && !selected && !modal && !inboxOpen && <UpdateBanner update={update} />}
    <FormScroll
      key={tab === 'Profile' && settingsOpen ? 'Settings' : tab}
      resetKey={tab === 'Connections' ? query : undefined}
      header={tab === 'Connections' ? <PeopleSearch query={query} setQuery={search} typing={typing} /> : undefined}
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.green} />}>
      <Animated.View entering={reduced ? undefined : FadeInDown.duration(200)}>
        {tab === 'Home' && <HomeTutorial key={currentId} userId={currentId} createdAt={data.profile.createdAt}
          entry={entry} canImport={scanner.available}
          paused={!!scanner.pending || !!modal || reviewing || !!selected || inboxOpen || busy}>
          {discovery.phone && !discovery.phone.lastFour && !discovery.dismissed &&
            <View style={[styles.infoCard, { marginBottom: 16 }]}>
              <Text style={styles.infoTitle}>Let friends find you on Owe</Text>
              <Text style={styles.infoText}>Add your number and choose whether friends can find you by phone.</Text>
              <View style={styles.infoRow}>
                <SmallButton secondary wide label="Not now" onPress={discovery.hide} />
                <SmallButton wide label="Add number" onPress={() => { discovery.hide(); setTab('Profile'); setSettingsOpen(true); }} />
              </View>
            </View>}
        </HomeTutorial>}
        {tab === 'Home' && <HomeTab scanner={scanner} data={data} go={setTab} openModal={setModal} record={record} busy={busy || refreshing}
          openEntry={openEntry} count={count} review={() => setReview(true)} />}
        {tab === 'Connections' && <ConnectionsTab
          data={data}
          query={query}
          setQuery={search}
          discovery={discovery}
          results={localOnly ? saved : [...saved, ...results.filter(p => !saved.some(s => s.id === p.id))]}
          searchAll={localOnly ? () => { setGlobalSearch(true); setSearchStatus('Searching…'); } : undefined}
          message={localOnly || (saved.length && searchStatus === 'No matching people.') ? '' : searchStatus}
          onSend={sendConnection}
          onRespond={respondConnection}
          onRemove={removeConnection}
          start={(mode, person) => setModal({ mode, person })}
          viewHistory={person => setTab('Activity', person)}
          busy={busy} />}
        {tab === 'Activity' && <ActivityTab currentUserId={currentId} history={data.history}
          friend={friend} clearFriend={() => filterByFriend(undefined)} open={openEntry} onAction={transactionAction} busy={busy} />}
        {tab === 'Profile' && <ProfileTab canImport={scanner.available} discovery={discovery} settingsOpen={settingsOpen} setSettingsOpen={setSettingsOpen}
          data={data}
          update={update}
          name={profileName}
          setName={setProfileName}
          busy={busy}
          onSave={() => {
            if (!profileName?.trim()) { showDialog('Enter your name'); return; }
            void withAction(async () => {
              const profile = await api.updateProfile(token, profileName.trim(), data.profile?.upiId ?? null);
              setData(previous => ({ ...previous, profile }));
              setProfileName(null);
            }, 'Profile updated.');
          }}
          onLogout={doLogout} />}
      </Animated.View>
    </FormScroll>
    {busy && !modal && !reviewing && <View accessibilityLiveRegion="polite" style={styles.saving}>
      <ActivityIndicator size="small" color={C.green} />
      <Text style={styles.sectionAction}>Saving…</Text>
    </View>}
    <View style={[styles.nav, typing && styles.hidden]}>
      {tabs.map(item => {
        const active = tab === item;
        return <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityLabel={item === 'Connections' ? 'People' : item}
          accessibilityState={{ selected: active }}
          onPress={() => setTab(item)}
          style={styles.navItem}>
          {active && <Animated.View entering={reduced ? undefined : FadeIn.duration(140)} style={styles.active} />}
          <Icon name={item} color={active ? C.lime : '#C4CDC8'} size={21} />
          <Text style={{ fontSize: 11, color: active ? C.lime : '#C4CDC8', fontWeight: active ? '700' : '500' }}>
            {item === 'Connections' ? 'People' : item}
          </Text>
        </Pressable>;
      })}
    </View>
    {reviewing && <ReviewSheet close={() => setReview(false)} count={count} busy={busy}>
      {payments.map(tx => <TransactionCard key={tx.id} tx={tx} currentUserId={currentId} onAction={transactionAction} busy={busy} />)}
      {data.incomingConnections.map(req => <ConnectionCard key={req.id} req={req} onRespond={respondConnection} busy={busy} />)}
    </ReviewSheet>}
    {selected && !modal && !inboxOpen && <TransactionDetails tx={selected} currentUserId={currentId} busy={busy}
      onAction={transactionAction} close={() => setDetails(undefined)} />}
  </Screen>;
  return <>
    {account}
    {importing && <Payment key={currentId} mode="import"
      people={data.connections} contacts={discovery.people} close={clearScan}
      context={{ scan: importing, token, history: data.history, refresh,
        findFriends: () => { clearScan(); setTab('Connections'); } }} />}
    {modal && <Payment
      mode={modal.mode}
      initialPerson={modal.person}
      initialCurrency={modal.currency}
      people={data.connections}
      busy={busy}
      close={() => setModal(null)}
      save={input => withAction(() => api.createTransaction(token, modal.mode === 'request' ? 'requests' : 'offline', input))} />}
  </>;
}

function AuthView({ update, mode, setMode, name, setName, username, setUsername, email, setEmail, password, setPassword, busy, onSubmit, onGoogle }: { update: ReturnType<typeof useRelease>; mode: 'login' | 'register'; setMode: (v: 'login' | 'register') => void; name: string; setName: (v: string) => void; username: string; setUsername: (v: string) => void; email: string; setEmail: (v: string) => void; password: string; setPassword: (v: string) => void; busy: boolean; onSubmit: () => void; onGoogle: () => void }) {
  const typing = useKeyboardTop() !== undefined;
  const [visible, showPassword] = useState(false);
  const usernameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  return <Screen>
    {update.remind && !typing && <UpdateBanner update={update} />}
    <FormScroll resetKey={mode} contentContainerStyle={[styles.authWrap, typing && { paddingVertical: 8 }]}>
      <View style={typing && styles.hidden}>
        <SummaryCard tone="brand" style={styles.authHero}>
          <Brand />
          <Text style={styles.authTagline}>Borrow, lend and settle up with friends.</Text>
        </SummaryCard>
        <Text accessibilityRole="header" style={styles.authTitle}>{mode === 'login' ? 'Welcome back' : 'Create your account'}</Text>
      </View>
      {mode === 'register' && <>
        <Field returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => usernameRef.current?.focus()} label="Your name" autoComplete="name" value={name} onChangeText={setName} placeholder="Name" autoCapitalize="words" />
        <Field
          ref={usernameRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} label="Username" autoComplete="username" autoCorrect={false}
          value={username}
          onChangeText={setUsername}
          placeholder="Letters, numbers, underscores"
          autoCapitalize="none" />
      </>}
      <Field
        ref={emailRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} label="Email" autoComplete="email" autoCorrect={false}
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none" />
      <Field
        ref={passwordRef} label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder={mode === 'login' ? 'Your password' : 'At least 6 characters'}
        autoCapitalize="none" autoCorrect={false}
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        secureTextEntry={!visible}
        accessory={<Pressable accessibilityRole="button" onPress={() => showPassword(v => !v)} hitSlop={10}>
          <Text style={styles.sectionAction}>{visible ? 'Hide' : 'Show'}</Text>
        </Pressable>}
        returnKeyType="done"
        onSubmitEditing={onSubmit} />
      <PrimaryButton title={mode === 'login' ? 'Sign in' : 'Create account'} onPress={() => { Keyboard.dismiss(); onSubmit(); }} busy={busy} />
      {showGoogle && <>
        <View style={styles.authDivider}>
          <View style={styles.authDividerLine} />
          <Text style={styles.authDividerText}>or</Text>
          <View style={styles.authDividerLine} />
        </View>
        <Pressable accessibilityRole="button" style={styles.googleButton} onPress={onGoogle} disabled={busy}>
          <Text style={styles.googleButtonMark}>G</Text>
          <Text style={styles.googleButtonText}>Continue with Google</Text>
        </Pressable>
      </>}
      <Pressable accessibilityRole="button" style={styles.authSwitch} onPress={() => { showPassword(false); setMode(mode === 'login' ? 'register' : 'login'); }}>
        <Text style={styles.authSwitchText}>
          {mode === 'login' ? 'New to Owe? ' : 'Already have an account? '}
          <Text style={styles.authSwitchLink}>{mode === 'login' ? 'Create account' : 'Sign in'}</Text>
        </Text>
      </Pressable>
    </FormScroll>
  </Screen>;
}

function HomeTab({ scanner, data, go, openModal, openEntry, record, busy, count, review }: {
  scanner: ReturnType<typeof useReceipt>; data: Snapshot; go: (tab: Tab) => void; openModal: (start: PaymentStart) => void; openEntry: (id: string) => void;
  record: (payment: Repayment, amount: string) => Promise<boolean>; busy: boolean; count: number; review: () => void;
}) {
  const showDialog = useDialog();
  const balances = data.balance?.currencies ?? [];
  const [currency, choose] = useState('');
  const item = balances.find(b => b.currency === currency) ?? balances[0];
  const waiting = data.history.filter(tx => (tx.loanId || tx.settlement) && tx.status === 'REPORTED_PAID' && !needsResponse(tx, data.profile!.id) && tx.currency === item?.currency);
  const rows = item ? suggestions(item, data.profile!.id) : [];
  const canRecord = rows.some(row => row.repayment);
  const startPayment = (mode: PaymentMode) => {
    if (data.connections.length) return openModal({ mode, currency: currency ? item?.currency : undefined });
    showDialog('Add a connection first', 'Choose someone to connect with before you borrow or lend money.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Find people', onPress: () => go('Connections') }
    ]);
  };
  return <>
    {balances.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10 }}>
      {balances.map(b => <Pressable key={b.currency} onPress={() => choose(b.currency)}
        accessibilityRole="tab" accessibilityState={{ selected: b === item }}
        style={[styles.chip, b === item && { backgroundColor: C.lime }]}>
        <Text style={styles.chipLabel}>{b.currency}</Text>
      </Pressable>)}
    </ScrollView>}
    <BalanceCard item={item} />
    <View style={styles.quickActions}><LoanActions start={startPayment} /></View>
    {scanner.available && <Pressable accessibilityRole="button" disabled={scanner.picking || busy}
      onPress={scanner.pick} style={styles.noticeCard}>
      <Icon name="receipt" color={C.green} size={21} />
      <Text style={[styles.personInfo, styles.noticeTitle]}>{scanner.picking ? 'Reading screenshot…' : 'Import payment screenshot'}</Text>
      <Icon name="forward" size={17} color={C.green} />
    </Pressable>}
    {count > 0 && <Pressable accessibilityRole="button" onPress={review} style={styles.noticeCard}>
      <View style={styles.countBadge}><Text style={styles.countText}>{count}</Text></View>
      <Text style={[styles.personInfo, styles.noticeTitle]}>{count === 1 ? 'Update to review' : 'Updates to review'}</Text>
      <Icon name="forward" size={17} color={C.green} />
    </Pressable>}
    {!data.connections.length && !count && <Pressable accessibilityRole="button" style={styles.noticeCard} onPress={() => go('Connections')}>
      <Icon name="Connections" color={C.green} size={20} />
      <Text style={[styles.personInfo, styles.noticeTitle]}>Find a friend to get started</Text>
      <Icon name="forward" size={17} color={C.green} />
    </Pressable>}
    {!!waiting.length && <Pressable accessibilityRole="button" onPress={() => go('Activity')} style={styles.pendingRow}>
      <Icon name="Activity" size={17} color={C.muted} />
      <Text style={[styles.personInfo, styles.waitingText]}>{waiting.length} {waiting.length === 1 ? 'repayment' : 'repayments'} awaiting confirmation</Text>
      <Icon name="forward" size={16} color={C.muted} />
    </Pressable>}
    {!!rows.length && <>
      <SectionHeading title="Suggested payments" />
      <View style={styles.suggestions}>
        {rows.map((row, index) => <View key={row.payment.loanId ?? [row.payment.fromUserId, row.payment.toUserId, item.currency, !!row.payment.privatePayment].join('-')}>
          {index > 0 && <View style={styles.divider} />}
          <Settlement row={row} currency={item.currency} userId={data.profile!.id} busy={busy} record={record} />
        </View>)}
      </View>
      {canRecord && <View style={styles.swipeTip}>
        <Icon name="swipe" size={16} color={C.muted} />
        <Text style={styles.tipText}>Swipe right to record · Tap for amount</Text>
      </View>}
    </>}
    <SectionHeading title="Recent activity" action="View all" onAction={() => go('Activity')} />
    {data.history.slice(0, 4).map(tx => <TransactionRow key={tx.id} recent open={openEntry} tx={tx} currentUserId={data.profile!.id} />)}
    {!data.history.length && <EmptyState icon="receipt" title="No activity yet" body="Loans and repayments will appear here." />}
  </>;
}

function PeopleSearch({ query, setQuery, typing }: { query: string; setQuery: (v: string) => void; typing: boolean }) {
  return <View style={{ paddingHorizontal: 20, paddingTop: typing ? 8 : 0, paddingBottom: 4 }}>
    {!typing && <Text accessibilityRole="header" style={styles.pageTitle}>People</Text>}
    <SearchBox placeholder="Name, username or email" value={query} change={setQuery} />
  </View>;
}

type PeopleProps = {
  data: Snapshot; query: string; setQuery: (v: string) => void; results: Person[]; message: string; discovery: Discovery; searchAll?: () => void;
  onSend: (user: Person) => void; onRespond: (id: string, accept: boolean) => void;
  onRemove: (id: string, name: string) => void; busy: boolean;
  start: (mode: PaymentMode, person: Connection) => void; viewHistory: (person: Connection) => void;
};

function ConnectionsTab({ discovery, searchAll, data, query, setQuery, results, message, onSend, onRespond, onRemove, busy, start, viewHistory }: PeopleProps) {
  const [expanded, expand] = useState<string>();
  const reduced = useReducedMotion();
  const movement = reduced ? undefined : LinearTransition.duration(180);
  const [showAll, setShowAll] = useState(false);
  const matches = new Map(discovery.people.map(p => [p.id, p]));
  const connectedIds = new Set([...data.connections.map(p => p.userId), ...data.incomingConnections.map(r => r.requesterId),
    ...data.outgoingConnections.map(r => r.recipientId), data.profile?.id]);
  const suggested = discovery.people.filter(p => !connectedIds.has(p.id));
  const personRow = (person: Connection, username?: string) => {
    const open = person.userId === expanded;
    const match = matches.get(person.userId);
    return <Animated.View key={person.userId} layout={movement} style={[styles.friend, open && styles.friendOpen]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityHint="Show loan actions and history"
        onPress={() => { Keyboard.dismiss(); expand(open ? undefined : person.userId); }}
        style={({ pressed }) => [styles.personRow, pressed && { opacity: 0.6 }]}>
        <Avatar name={person.name} />
        <View style={styles.personInfo}>
          <Text style={styles.personName} numberOfLines={open ? undefined : 1}>{match?.alias || person.name}</Text>
          <Text style={styles.personEmail} numberOfLines={open ? undefined : 1}>{match?.alias ? person.name + ' · @' + match.username : username && !open ? '@' + username : person.email}</Text>
        </View>
        <Icon name={open ? 'up' : 'down'} size={20} color={C.muted} />
      </Pressable>
      {open && <Animated.View entering={reduced ? undefined : FadeIn.duration(140)} style={styles.friendActions}>
        <LoanActions name={person.name} disabled={busy} start={mode => start(mode, person)} />
        <View style={styles.friendFooter}>
          <Pressable accessibilityRole="button" style={styles.textAction} onPress={() => viewHistory(person)}>
            <Icon name="Activity" size={17} color={C.green} />
            <Text style={styles.sectionAction}>View history</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} accessibilityLabel={`Remove connection with ${person.name}`}
            style={styles.textAction} onPress={() => onRemove(person.userId, person.name)}>
            <Icon name="remove" color={C.red} size={18} />
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        </View>
      </Animated.View>}
    </Animated.View>;
  };
  const resultRow = (person: Person) => {
    const connected = data.connections.find(p => p.userId === person.id);
    if (connected) return personRow(connected, person.username);
    const incoming = data.incomingConnections.find(r => r.requesterId === person.id);
    if (incoming) return <ConnectionCard key={incoming.id} req={incoming} onRespond={onRespond} busy={busy} />;
    const state = person.id === data.profile?.id ? 'You' : data.outgoingConnections.some(r => r.recipientId === person.id) ? 'Sent' : '';
    return <View key={person.id} style={styles.personRow}>
      <Avatar name={person.name} />
      <View style={styles.personInfo}>
        <Text style={styles.personName}>{person.alias || person.name}</Text>
        <Text style={styles.personEmail}>{person.alias && person.name + ' · '}@{person.username}</Text>
      </View>
      {state ? <Text style={styles.pendingText}>{state}</Text> : <SmallButton label="Connect" disabled={busy} onPress={() => onSend(person)} />}
    </View>;
  };
  if (query.trim()) return <View style={{ marginTop: 12 }}>
    {message === 'Searching…' ? <ActivityIndicator style={{ marginVertical: 15 }} color={C.green} accessibilityLabel={message} /> :
      message && <Pressable accessibilityRole={message.includes('retry') ? 'button' : undefined}
        disabled={!message.includes('retry')} onPress={() => setQuery(query)}>
        <EmptyState icon="search" title={message} body={message.includes('retry') ? undefined : 'Try another name, username or email.'} />
      </Pressable>}
    {discovery.state === 'loading' && searchAll && <Text style={styles.infoText}>Checking your contacts…</Text>}
    {results.map(resultRow)}
    {searchAll && <SmallButton secondary label="Search all of Owe" onPress={searchAll} />}

  </View>;
  return <View>
    {!!data.incomingConnections.length && <>
      <SectionHeading title="Incoming requests" count={data.incomingConnections.length} />
      {data.incomingConnections.map(req => <ConnectionCard key={req.id} req={req} onRespond={onRespond} busy={busy} />)}
    </>}
    {discovery.available && <>
      <SectionHeading title="From your contacts" action={discovery.state === 'ready' ? 'Refresh' : undefined} onAction={discovery.refresh} />
      {discovery.state === 'ready' ? <>
        <Text style={styles.infoText}>{suggested.length ? 'Numbers are unverified. Check the Owe username before connecting.' : 'No new matches. You can still search above.'}</Text>
        {(showAll ? suggested : suggested.slice(0, 3)).map(resultRow)}
        {suggested.length > 3 && <SmallButton secondary label={showAll ? 'Show less' : 'See all (' + suggested.length + ')'} onPress={() => setShowAll(!showAll)} />}
      </> : <ContactControl discovery={discovery} />}
    </>}
    <SectionHeading title="Your connections" count={data.connections.length} />
    {data.connections.map(person => personRow(person))}
    {!data.connections.length && <EmptyState icon="add" title="Add your first friend" body="Search above to send a connection request." />}
    {!!data.outgoingConnections.length && <>
      <SectionHeading title="Sent requests" count={data.outgoingConnections.length} />
      {data.outgoingConnections.map(req => <View style={styles.personRow} key={req.id}>
        <Avatar name={req.recipientName} />
        <View style={styles.personInfo}>
          <Text style={styles.personName}>{req.recipientName}</Text>
          <Text style={styles.personEmail}>{req.recipientEmail}</Text>
        </View>
        <Text style={styles.pendingText}>Pending</Text>
      </View>)}
    </>}
  </View>;
}

function ReviewSheet({ children, close, count, busy }: {
  children: React.ReactNode; close: () => void; count: number; busy: boolean;
}) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  return <Modal transparent statusBarTranslucent animationType={reduced ? 'none' : 'fade'} onRequestClose={close}>
    <View style={styles.shade}>
      <Pressable accessibilityRole="button" accessibilityLabel="Review later" style={StyleSheet.absoluteFill} onPress={close} />
      <Animated.View entering={reduced ? undefined : FadeInDown.duration(210)} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
        <View style={styles.sheetBar} />
        <View style={styles.sheetHeader}>
          <Text accessibilityRole="header" style={styles.sheetTitle}>Review updates</Text>
          <View style={styles.countBadge}><Text style={styles.countText}>{count}</Text></View>
          <View style={styles.personInfo} />
          {busy && <ActivityIndicator color={C.green} />}
          <Pressable accessibilityRole="button" onPress={close} hitSlop={10} style={styles.textAction}><Text style={styles.sectionAction}>Later</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 6 }}>{children}</ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}

function ConnectionCard({ req, onRespond, busy }: {
  req: ConnectionRequest; onRespond: (id: string, accept: boolean) => void; busy: boolean;
}) {
  return <View style={styles.requestCard}>
    <View style={styles.requestHeader}>
      <Avatar name={req.requesterName} />
      <View style={styles.personInfo}>
        <Text style={styles.requestLabel}>Wants to connect</Text>
        <Text style={styles.personName}>{req.requesterName}</Text>
        <Text style={styles.personEmail}>{req.requesterEmail}</Text>
      </View>
    </View>
    <View style={styles.requestActions}>
      <SmallButton wide label="Accept" disabled={busy} onPress={() => onRespond(req.id, true)} />
      <SmallButton wide label="Decline" secondary disabled={busy} onPress={() => onRespond(req.id, false)} />
    </View>
  </View>;
}

const explanations = [
  { icon: 'check', title: 'Confirmed payments', body: 'Owe records payments you make elsewhere. Your balance updates when the other person confirms.', bg: C.paleGreen, color: C.green },
  { icon: 'Connections', title: 'Shared loans', body: 'Loans can cancel each other out across friends, so you may need fewer payments.', bg: C.paleBlue, color: C.blue },
  { icon: 'lock', title: 'Private loans', body: 'Only you and your friend see these. You settle them directly with each other.', bg: '#FFE6C6', color: '#80450E' },
] as const;

function ContactControl({ discovery: d }: { discovery: Discovery }) {
  const blocked = d.state === 'blocked';
  const failed = d.state === 'error';
  return <View style={styles.infoCard}>
    <Text style={styles.infoText}>{blocked ? 'Allow Contacts in device settings to find friends.' :
      failed ? d.error : d.state === 'loading' ? 'Checking your contacts…' :
      d.state === 'ready' ? 'Matching is on for this device. Turning it off clears saved names from Owe.' :
      'Find friends by the names you saved. Only phone numbers are sent for matching.'}</Text>
    {d.state === 'off' && <SmallButton label="Find friends" onPress={d.enable} />}
    {blocked && <SmallButton label="Open settings" onPress={d.settings} />}
    {failed && <SmallButton label="Try again" onPress={d.enable} />}
    {d.state !== 'off' && <SmallButton secondary label="Stop matching" onPress={d.stop} />}
  </View>;
}

function PhoneCard({ discovery: d }: { discovery: Discovery }) {
  const dialog = useDialog();
  const [draft, edit] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const phone = d.phone;
  const hasNumber = !!phone?.lastFour;
  const editing = draft !== null || !hasNumber;
  async function change(action: 'save' | 'remove' | 'toggle') {
    if (!d.token || saving || !phone) return;
    const number = normalizePhone(draft ?? '');
    if (action === 'save' && !number) {
      dialog('Check your number', 'Enter a 10-digit Indian mobile number or include the country code, such as +44.');
      return;
    }
    Keyboard.dismiss();
    setSaving(true);
    try {
      const token = d.token;
      await d.savePhone(async () => {
        if (action === 'remove') {
          await api.removePhone(token);
          return { lastFour: null, discoverable: false, verified: false };
        }
        return action === 'toggle' ? api.visibility(token, !phone.discoverable)
          : api.savePhone(token, number!, visible);
      });
      edit(null); setVisible(false);
    } catch (e) { dialog('Couldn’t update your number', errorText(e)); }
    finally { setSaving(false); }
  }
  return <>
    <SectionHeading title="Phone number" action={hasNumber && !saving ? editing ? 'Cancel' : 'Change' : undefined}
      onAction={() => { edit(editing ? null : ''); setVisible(false); }} />
    <View style={styles.infoCard}>
      {phone === undefined ? <ActivityIndicator color={C.green} /> : phone === null ?
        <SmallButton secondary label="Retry phone settings" onPress={d.loadPhone} /> : <>
        {editing ? <Field label={hasNumber ? 'New mobile number' : 'Mobile number (optional)'} placeholder="98765 43210"
          value={draft ?? ''} keyboardType="phone-pad" autoComplete="tel" maxLength={40} editable={!saving} onChangeText={edit} /> :
          <Text style={styles.infoTitle}>•••• ••{phone.lastFour} · Unverified</Text>}
        <View style={styles.infoRow}>
          <View style={styles.personInfo}>
            <Text style={styles.infoTitle}>Let friends find me</Text>
            <Text style={styles.infoText}>People with your number can find your Owe profile. Numbers aren’t verified yet.</Text>
          </View>
          <Switch accessibilityLabel="Let friends find me by phone" disabled={saving} trackColor={{ true: C.green }}
            value={editing ? visible : phone.discoverable} onValueChange={editing ? setVisible : () => change('toggle')} />
        </View>
        {editing ? <PrimaryButton title="Save number" busy={saving} onPress={() => change('save')} /> :
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => dialog('Remove number?',
            'Friends will no longer find you by phone. Your connections will stay.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => change('remove') },
            ])}><Text style={styles.removeText}>Remove number</Text></Pressable>}
      </>}
    </View>
    {d.available && <><SectionHeading title="Contact matching" /><ContactControl discovery={d} /></>}
  </>;
}

function ProfileTab({ canImport, discovery, settingsOpen, setSettingsOpen, data, name, setName, busy, onSave, onLogout, update }: {
  data: Snapshot; name: string | null; setName: (v: string | null) => void; busy: boolean; onSave: () => void; onLogout: () => void;
  canImport: boolean; discovery: Discovery; update: ReturnType<typeof useRelease>; settingsOpen: boolean; setSettingsOpen: (open: boolean) => void;
}) {
  const typing = useKeyboardTop() !== undefined;
  const profile = data.profile!;
  const since = new Date(profile.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const save = () => {
    if (busy) return;
    Keyboard.dismiss();
    if (name?.trim() === profile.name) setName(null);
    else onSave();
  };
  if (settingsOpen) return <View>
    <View style={styles.settingsHeader}>
      <RoundButton name="back" label="Back to profile" onPress={() => { Keyboard.dismiss(); setSettingsOpen(false); }} />
      <Text accessibilityRole="header" style={styles.settingsTitle}>Settings</Text>
    </View>
    <PhoneCard discovery={discovery} />
    <TutorialLinks canImport={canImport} />
    <View style={styles.settings}>
      <Pressable accessibilityRole="button" disabled={busy} style={styles.textAction} onPress={onLogout}>
        <Icon name="logout" color={C.red} size={19} />
        <Text style={styles.logoutText}>Sign out</Text>
      </Pressable>
      <Text style={styles.version}>Owe · v{version}</Text>
      {update.release && <SmallButton label={`Get v${update.release.version}`} onPress={update.open} />}
    </View>
  </View>;
  return <View>
    <View style={typing && styles.hidden}>
      <Text accessibilityRole="header" style={styles.pageTitle}>Profile</Text>
      <SummaryCard tone="brand" style={styles.profileHero}>
        <Avatar name={profile.name} large />
        <View style={styles.personInfo}>
          <Text style={styles.profileName}>{profile.name}</Text>
          <Text style={styles.profileEmail}>@{profile.username}</Text>
          {!!profile.createdAt && <Text style={styles.member}>Joined {since}</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit display name" disabled={busy}
          style={styles.edit} onPress={() => setName(name ?? profile.name)}>
          <Icon name="edit" size={19} />
        </Pressable>
      </SummaryCard>
    </View>
    {name !== null && <View style={styles.formCard}>
      <Field autoFocus returnKeyType="done" onSubmitEditing={save} label="Display name" value={name}
        autoCapitalize="words" onChangeText={setName} maxLength={120} placeholder="Your name"
        accessory={<Pressable disabled={busy} accessibilityRole="button" hitSlop={10} onPress={() => { Keyboard.dismiss(); setName(null); }}>
          <Text style={styles.sectionAction}>Cancel</Text>
        </Pressable>} />
      <PrimaryButton busy={busy} title="Save changes" onPress={save} />
    </View>}
    <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => {
      Keyboard.dismiss();
      setSettingsOpen(true);
    }} style={({ pressed }) => [styles.settingsLink, pressed && { opacity: 0.7 }]}>
      <View style={[styles.infoIcon, { backgroundColor: C.paleGreen }]}><Icon name="settings" size={20} color={C.green} /></View>
      <View style={styles.personInfo}>
        <Text style={styles.infoTitle}>Settings</Text>
        <Text style={styles.infoText}>{discovery.available ? 'Phone, contacts and account' : 'Phone and account'}</Text>
      </View>
      <Icon name="right" size={20} color={C.muted} />
    </Pressable>
    <SectionHeading title="How balances work" />
    <View style={styles.infoCard}>
      {explanations.map(({ icon, title, body, bg, color }) => <View key={title} style={styles.infoRow}>
        <View style={[styles.infoIcon, { backgroundColor: bg }]}><Icon name={icon} size={19} color={color} /></View>
        <View style={styles.personInfo}>
          <Text style={styles.infoTitle}>{title}</Text>
          <Text style={styles.infoText}>{body}</Text>
        </View>
      </View>)}
    </View>
  </View>;
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string; accessory?: React.ReactNode }) {
  const { label, style, accessory, ...inputProps } = props;
  const [focused, setFocused] = useState(false);
  return <View style={styles.fieldWrap}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {accessory}
    </View>
    <FormInput {...inputProps} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={[styles.fieldInput, focused && { borderColor: C.green }, style]} accessibilityLabel={label} placeholderTextColor={C.muted} />
  </View>;
}
function PrimaryButton({ title, onPress, busy = false }: { title: string; onPress: () => void; busy?: boolean }) {
  return <Pressable
    onPress={onPress}
    accessibilityRole="button"
    disabled={busy}
    style={({ pressed }) => [styles.primaryButton, pressed && { opacity: 0.85 }, busy && { opacity: 0.7 }]}>
    {busy ? <ActivityIndicator color={C.ink} /> : <Text style={styles.primaryButtonText}>{title}</Text>}
  </Pressable>;
}
function SmallButton({ label, onPress, secondary = false, disabled = false, wide = false }: { wide?: boolean; label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    style={({ pressed }) => [styles.smallButton, wide && { flex: secondary ? 1 : 1.35 }, secondary && styles.smallButtonSecondary, (disabled || pressed) && { opacity: 0.6 }]}>
    <Text style={[styles.smallButtonText, secondary && styles.smallButtonSecondaryText]}>{label}</Text>
  </Pressable>;
}
function SectionHeading({ title, count, action, onAction }: { title: string; count?: number; action?: string; onAction?: () => void }) {
  return <View style={styles.sectionHeader}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {count !== undefined && <Text style={styles.sectionCount}>{count}</Text>}
    </View>
    {action && <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}>
      <Text style={styles.sectionAction}>{action}</Text>
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  sheetTitle: { fontSize: 23, fontWeight: '700', color: C.ink, letterSpacing: -0.6, flexShrink: 1 },
  sheetBar: { width: 38, height: 4, borderRadius: 2, backgroundColor: C.line, alignSelf: 'center', marginTop: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, marginBottom: 12 },
  requestActions: { flexDirection: 'row', gap: 9, marginTop: 13 },
  requestCard: { backgroundColor: C.white, padding: 15, borderRadius: 20, marginBottom: 10 },
  requestHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  requestLabel: { color: C.muted, fontSize: 12, marginBottom: 2 },
  authHero: { paddingHorizontal: 16, paddingVertical: 22, marginBottom: 24, gap: 10, alignItems: 'center' },
  authTagline: { color: '#45564D', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  authTitle: { color: C.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.8, marginBottom: 22 },
  fieldLabel: { color: C.ink, fontSize: 14, fontWeight: '600', marginBottom: 8 },
  fieldInput: { minHeight: 51, borderRadius: 16, paddingHorizontal: 15, backgroundColor: C.white, color: C.ink, fontSize: 16, borderWidth: 1, borderColor: C.line },
  profileHero: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 22 },
  profileName: { color: C.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.5 },
  profileEmail: { color: '#45564D', fontSize: 14, marginTop: 3 },
  member: { color: C.muted, fontSize: 12, marginTop: 6 },
  edit: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.white, borderRadius: 22, width: 44, height: 44 },
  formCard: { marginTop: 20 },
  infoCard: { backgroundColor: C.white, borderRadius: 20, padding: 17, gap: 18 },
  infoRow: { flexDirection: 'row', gap: 12 },
  infoIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  infoTitle: { color: C.ink, fontSize: 15, fontWeight: '600' },
  infoText: { fontSize: 13, lineHeight: 19, color: C.muted, marginTop: 4 },
  settingsHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingsTitle: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.6 },
  settingsLink: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, backgroundColor: C.white, borderRadius: 20, padding: 16 },
  settings: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 12, flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 5 },
  version: { color: C.muted, fontSize: 13 },
  logoutText: { color: C.red, fontWeight: '600', fontSize: 14 },
  smallButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: C.green, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 22 },
  smallButtonSecondary: { backgroundColor: C.paper },
  smallButtonSecondaryText: { color: C.ink },
  smallButtonText: { color: C.white, fontWeight: '700', fontSize: 13 },
  sectionTitle: { fontSize: 19, fontWeight: '700', color: C.ink, letterSpacing: -0.6, flexShrink: 1 },
  sectionHeader: { marginTop: 22, marginBottom: 11, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  hidden: { display: 'none' },
  countBadge: { backgroundColor: C.green, minWidth: 23, height: 23, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  countText: { color: C.white, fontWeight: '700', fontSize: 12 },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#12171680' },
  sheet: { ...column, maxHeight: '86%', backgroundColor: C.paper, paddingHorizontal: 20, borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  active: { position: 'absolute', top: -5, width: 28, height: 3, backgroundColor: C.lime, borderRadius: 3 },
  authDivider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 13 },
  authDividerLine: { flex: 1, height: 1, backgroundColor: C.line },
  authDividerText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  authSwitch: { alignItems: 'center', paddingVertical: 17 },
  authSwitchLink: { color: C.green, fontWeight: '800' },
  authSwitchText: { color: C.muted, fontSize: 14 },
  authWrap: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 20, justifyContent: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 13, marginRight: 7, borderRadius: 25, backgroundColor: C.white },
  chipLabel: { fontSize: 13, color: C.ink, fontWeight: '700' },
  fieldWrap: { marginBottom: 15 },
  googleButton: { minHeight: 50, borderRadius: 24, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 13 },
  googleButtonMark: { color: '#4285F4', fontSize: 18, fontWeight: '900' },
  googleButtonText: { color: C.ink, fontSize: 15, fontWeight: '700' },
  noticeTitle: { fontSize: 14, color: C.green, fontWeight: '600' },
  suggestions: { borderRadius: 20, overflow: 'hidden', backgroundColor: C.white },
  divider: { backgroundColor: '#EBEEE9', height: 1, marginLeft: 62, marginRight: 15 },
  swipeTip: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 9, paddingHorizontal: 4 },
  tipText: { fontSize: 12, lineHeight: 16, color: C.muted, flexShrink: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, gap: 12 },
  nav: { flexDirection: 'row', backgroundColor: C.deep, borderRadius: 30, paddingHorizontal: 12, paddingVertical: 5, marginHorizontal: 18, marginVertical: 7, boxShadow: '0 4px 10px #13231B18' },
  navItem: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 },
  noticeCard: { backgroundColor: '#E4F3E6', marginTop: 10, paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pageTitle: { color: C.ink, fontSize: 29, fontWeight: '800', letterSpacing: -1, marginTop: 6, marginBottom: 16 },
  pendingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 3, minHeight: 44, marginTop: 5 },
  pendingText: { color: '#904709', fontSize: 12, fontWeight: '800' },
  personEmail: { maxWidth: '100%', color: C.muted, fontSize: 13, marginTop: 3 },
  personInfo: { flex: 1 },
  personName: { maxWidth: '100%', color: C.ink, fontSize: 15, fontWeight: '600' },
  friend: { paddingHorizontal: 3, overflow: 'hidden' },
  friendOpen: { paddingHorizontal: 14, backgroundColor: C.white, borderRadius: 20, marginVertical: 4 },
  friendActions: { paddingTop: 12 },
  friendFooter: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  removeText: { color: C.red, fontWeight: '600', fontSize: 13 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  primaryButton: { minHeight: 55, borderRadius: 30, backgroundColor: C.lime, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18 },
  primaryButtonText: { color: C.ink, fontSize: 16, fontWeight: '800' },
  quickActions: { marginTop: 10 },
  saving: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 6 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  sectionAction: { color: C.green, fontWeight: '600', fontSize: 13 },
  sectionCount: { color: C.muted, fontSize: 13, backgroundColor: '#E6EAE3', overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 18 },
  subheading: { color: C.muted, fontSize: 16, lineHeight: 21, marginTop: 5, marginBottom: 18 },
  notificationOverlay: { position: 'absolute', top: 0, left: 0, right: 0, height: 68, zIndex: 10 },
  topbar: { minHeight: 70, paddingHorizontal: 20, paddingBottom: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  waitingText: { color: C.muted, fontSize: 13, lineHeight: 18 },
});
