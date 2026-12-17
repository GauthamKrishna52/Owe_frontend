import { DialogProvider, useDialog } from '@/components/dialogs';
import { Inbox, unregisterPush } from '@/components/inbox';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  api, Balance, clearToken, Connection, ConnectionRequest, CurrencyBalance, getStoredToken,
  login, loginWithGoogle, logout, Profile, register, Transaction,
} from '@/lib/api';

import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { FormInput, FormScroll, useKeyboardTop } from '@/components/form-scroll';
import { Amount, Brand, C, Icon, money, Rings, Skeleton } from '@/components/owe';
import { Payment } from '@/components/payment';

type Tab = 'Home' | 'Connections' | 'Activity' | 'Profile';
type Snapshot = { profile: Profile | null; balance: Balance | null; connections: Connection[]; incomingConnections: ConnectionRequest[]; outgoingConnections: ConnectionRequest[]; history: Transaction[] };
const EMPTY: Snapshot = { profile: null, balance: null, connections: [], incomingConnections: [], outgoingConnections: [], history: [] };
const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || 'there';
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const showGoogle = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && !!GOOGLE_WEB_CLIENT_ID;

export default function HomeScreen() {
  return <DialogProvider><AccountScreen /></DialogProvider>;
}

function AccountScreen() {
  const showDialog = useDialog();
  const typing = useKeyboardTop() !== undefined;
  const [token, setToken] = useState<string | null>(null);
  const [screen, setScreen] = useState<'auth' | 'app'>('auth');
  const { page } = useLocalSearchParams<{ page?: Tab }>();
  const tabs: Tab[] = ['Home', 'Connections', 'Activity', 'Profile'];
  const tab = page && tabs.includes(page) ? page : 'Home';
  const setTab = (page: Tab) => { Keyboard.dismiss(); router.setParams({ page }); };
  const [restoring, restore] = useState(true);
  const lock = useRef(false);
  const sequence = useRef(0);
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [modal, setModal] = useState<'request' | 'offline' | null>(null);
  const [profileName, setProfileName] = useState('');
  const [searchStatus, setSearchStatus] = useState('');
  const [retry, again] = useState(0);
  const reset = useCallback(() => {
    sequence.current++;
    setToken(null);
    setScreen('auth');
    setData(EMPTY);
    setAuthPassword('');
    setModal(null);
    setQuery('');
    setResults([]);
    setRefreshing(false);
    setLoading(false);
  }, []);

  const load = useCallback(async (activeToken: string, spinner = false) => {
    const id = ++sequence.current;
    if (spinner) setRefreshing(true);
    try {
      const [profile, balance, connections, incomingConnections, outgoingConnections, history] = await Promise.all([
        api.profile(activeToken), api.balance(activeToken), api.connections(activeToken), api.incomingConnections(activeToken), api.outgoingConnections(activeToken), api.history(activeToken),
      ]);
      if (id !== sequence.current) return;
      setData({ profile, balance, connections, incomingConnections, outgoingConnections, history });
      setProfileName(previous => spinner ? previous : profile.name);
    } catch (error) {
      if (id !== sequence.current) return;
      const message = error instanceof Error ? error.message : 'Could not load your account.';
      if (message.toLowerCase().includes('401') || message.toLowerCase().includes('unauthorized')) {
        await clearToken(); reset();
        showDialog('Session expired', 'Please sign in again.');
      } else showDialog('Could not refresh', message);
    } finally { if (id === sequence.current) { setLoading(false); setRefreshing(false); } }
  }, [reset, showDialog]);

  useEffect(() => {
    let alive = true;
    getStoredToken().then((saved) => { if (alive && saved) { setLoading(true); setToken(saved); setScreen('app'); } else if (alive) setLoading(false); })
      .catch(() => { if (alive) showDialog('Please sign in again'); })
      .finally(() => { if (alive) restore(false); });
    return () => { alive = false; };
  }, [showDialog]);
  useEffect(() => { if (token && screen === 'app') void Promise.resolve().then(() => load(token)); }, [token, screen, load]);

  useEffect(() => {
    const term = query.trim();
    if (tab !== 'Connections' || !token || !term) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const matches = await api.searchUsers(token, term);
        if (active) { setResults(matches); setSearchStatus(matches.length ? '' : 'No matching people.'); }
      } catch { if (active) setSearchStatus('Search unavailable. Tap to retry.'); }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [token, query, tab, retry]);

  function search(value: string) {
    setQuery(value); setResults([]); setSearchStatus(value.trim() ? 'Searching…' : '');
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
      setLoading(true);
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
      const newToken = await loginWithGoogle(idToken);
      setLoading(true);
      setToken(newToken);
      setScreen('app');
      setTab('Home');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      if (!message.toLowerCase().includes('cancel')) showDialog('Google sign-in failed', message);
    } finally { lock.current = false; setBusy(false); }
  };

  const refresh = () => { if (token) load(token, true); };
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
      showDialog('Could not complete action', error instanceof Error ? error.message : 'Please try again.');
      return false;
    } finally { lock.current = false; setBusy(false); }
  };
  const sendConnection = (user: Profile) => showDialog('Send connection request?', `Send a request to ${user.name} (@${user.username})?`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Send request', onPress: () => withAction(() => api.sendConnection(token!, user.id), 'Connection request sent.') },
  ]);
  const respondConnection = (id: string, accept: boolean) => withAction(() => api.respondConnection(token!, id, accept), accept ? 'Connection added.' : 'Request declined.');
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

  return <SafeAreaView style={styles.safe}>
    <View style={[styles.topbar, typing && styles.hidden]}>
      <Brand />
      <Inbox key={data.profile.id} token={token!} go={setTab} refresh={refresh} />
      <Pressable accessibilityLabel="Open profile" onPress={() => setTab('Profile')}>
        <Avatar name={data.profile.name} />
      </Pressable>
    </View>
    <FormScroll
      key={tab}
      resetKey={tab === 'Connections' ? query : undefined}
      header={tab === 'Connections' ? <PeopleSearch query={query} setQuery={search} typing={typing} /> : undefined}
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.green} />}>
      <Animated.View entering={FadeInDown.duration(220)}>
        {tab === 'Home' && <HomeTab data={data} go={setTab} openModal={setModal} />}
        {tab === 'Connections' && <ConnectionsTab
          data={data}
          query={query}
          setQuery={search}
          results={results}
          message={searchStatus}
          onSend={sendConnection}
          onRespond={respondConnection}
          onRemove={removeConnection}
          busy={busy} />}
        {tab === 'Activity' && <ActivityTab data={data} repay={(id, amount) => withAction(() => api.repay(token, id, amount), 'Repayment recorded. Waiting for the lender to confirm.')} onAction={(id, action) => withAction(() => api.transactionAction(token, id, action))} busy={busy} />}
        {tab === 'Profile' && <ProfileTab
          data={data}
          name={profileName}
          setName={setProfileName}
          busy={busy}
          onSave={() => profileName.trim() ? withAction(() => api.updateProfile(token, profileName.trim(), data.profile?.upiId ?? null), 'Profile updated.') : showDialog('Enter your name')}
          onLogout={doLogout} />}
      </Animated.View>
    </FormScroll>
    <View style={[styles.nav, typing && styles.hidden]}>
      {tabs.map(item => {
        const active = tab === item;
        return <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityState={{ selected: active }}
          onPress={() => setTab(item)}
          style={styles.navItem}>
          {active && <Animated.View entering={ZoomIn.duration(180)} style={styles.active} />}
          <Icon name={item} color={active ? C.ink : C.white} size={22} />
          <Text style={{ fontSize: 10, color: active ? C.ink : C.white, fontWeight: '600' }}>
            {item === 'Connections' ? 'People' : item}
          </Text>
        </Pressable>;
      })}
    </View>
    {modal && <Payment
      mode={modal}
      people={data.connections}
      busy={busy}
      close={() => setModal(null)}
      save={input => withAction(() => api.createTransaction(token, modal === 'request' ? 'requests' : 'offline', input))} />}
  </SafeAreaView>;
}

function AuthView({ mode, setMode, name, setName, username, setUsername, email, setEmail, password, setPassword, busy, onSubmit, onGoogle }: { mode: 'login' | 'register'; setMode: (v: 'login' | 'register') => void; name: string; setName: (v: string) => void; username: string; setUsername: (v: string) => void; email: string; setEmail: (v: string) => void; password: string; setPassword: (v: string) => void; busy: boolean; onSubmit: () => void; onGoogle: () => void }) {
  const typing = useKeyboardTop() !== undefined;
  const usernameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  return <SafeAreaView style={styles.authSafe}>
    <FormScroll resetKey={mode} contentContainerStyle={[styles.authWrap, typing && { paddingVertical: 8 }]}>
      <View style={typing && styles.hidden}>
        <View style={styles.authHero}>
          <Rings />
          <Text style={styles.wordmark}>Owe</Text>
          <Text style={{ color: C.white, fontSize: 17 }}>Shared money, made simple.</Text>
        </View>
        <Text style={styles.authTitle}>{mode === 'login' ? 'Welcome back' : 'Create your account'}</Text>
        <Text style={styles.authSubtitle}>
          {mode === 'login' ? 'Keep track of who owes whom.' : 'Make shared money easier to manage.'}
        </Text>
      </View>
      {mode === 'register' && <>
        <Field returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => usernameRef.current?.focus()} label="YOUR NAME" value={name} onChangeText={setName} placeholder="Name" autoCapitalize="words" />
        <Field
          ref={usernameRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} label="USERNAME"
          value={username}
          onChangeText={setUsername}
          placeholder="letters, numbers, underscores"
          autoCapitalize="none" />
      </>}
      <Field
        ref={emailRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} label="EMAIL ADDRESS"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none" />
      <Field
        ref={passwordRef} label="PASSWORD"
        value={password}
        onChangeText={setPassword}
        placeholder="At least 6 characters"
        secureTextEntry
        returnKeyType="done"
        onSubmitEditing={onSubmit} />
      <PrimaryButton title={mode === 'login' ? 'Sign in' : 'Create account'} onPress={() => { Keyboard.dismiss(); onSubmit(); }} busy={busy} />
      {showGoogle && <>
        <View style={styles.authDivider}>
          <View style={styles.authDividerLine} />
          <Text style={styles.authDividerText}>OR</Text>
          <View style={styles.authDividerLine} />
        </View>
        <Pressable style={styles.googleButton} onPress={onGoogle} disabled={busy}>
          <Text style={styles.googleButtonMark}>G</Text>
          <Text style={styles.googleButtonText}>Continue with Google</Text>
        </Pressable>
      </>}
      <Pressable style={styles.authSwitch} onPress={() => setMode(mode === 'login' ? 'register' : 'login')}>
        <Text style={styles.authSwitchText}>
          {mode === 'login' ? 'New to Owe? ' : 'Already have an account? '}
          <Text style={styles.authSwitchLink}>{mode === 'login' ? 'Create account' : 'Sign in'}</Text>
        </Text>
      </Pressable>
    </FormScroll>
  </SafeAreaView>;
}

function HomeTab({ data, go, openModal }: { data: Snapshot; go: (tab: Tab) => void; openModal: (mode: 'request' | 'offline') => void }) {
  const showDialog = useDialog();
  const balances = data.balance?.currencies ?? [];
  const [currency, choose] = useState('');
  const item = balances.find(b => b.currency === currency) ?? balances[0];
  const pending = data.history.filter(t => !['CONFIRMED', 'DECLINED'].includes(t.status)).length;
  return <>
    <Text style={styles.greeting}>Hi, {firstName(data.profile?.name)}</Text>
    {balances.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {balances.map(b => <Pressable key={b.currency} onPress={() => choose(b.currency)}
        style={[styles.chip, b === item && { backgroundColor: C.lime }]}>
        <Text>{b.currency}</Text>
      </Pressable>)}
    </ScrollView>}
    <BalanceCard key={item?.currency} item={item} />
    <View style={styles.quickActions}>
      {(['request', 'offline'] as const).map(mode => <Pressable
        key={mode}
        onPress={() => data.connections.length ? openModal(mode) : showDialog('Add a connection first', 'Choose someone to connect with before you borrow or lend money.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Find people', onPress: () => go('Connections') }
        ])}
        style={({ pressed }) => [styles.actionCard, { backgroundColor: mode === 'request' ? C.lime : '#DCD7FF' }, pressed && { transform: [{ scale: 0.97 }] }]}>
        <Icon name={mode === 'request' ? 'request' : 'record'} size={28} />
        <Text style={styles.actionTitle}>{mode === 'request' ? 'Borrow money' : 'Lend money'}</Text>
      </Pressable>)}
    </View>
    {!data.connections.length && <Pressable style={styles.noticeCard} onPress={() => go('Connections')}>
      <Icon name="Connections" />
      <Text style={styles.personInfo}>Add a connection to request or record money.</Text>
      <Text>→</Text>
    </Pressable>}
    {!!data.incomingConnections.length && <Pressable style={styles.noticeCard} onPress={() => go('Connections')}>
      <Text style={styles.personInfo}>Connection requests ({data.incomingConnections.length})</Text>
      <Text>→</Text>
    </Pressable>}
    {!!pending && <Pressable style={styles.noticeCard} onPress={() => go('Activity')}>
      <Icon name="Activity" />
      <Text style={styles.personInfo}>{pending} open {pending === 1 ? 'transaction' : 'transactions'}</Text>
      <Text>→</Text>
    </Pressable>}
    {item?.suggestedPayments?.length ? <>
      <SectionHeading title="Suggested payments" />
      {item.suggestedPayments.map((p, i) => <View key={i} style={styles.txRow}>
        <Text style={styles.personInfo}>{p.fromName} → {p.toName}</Text>
        <Text style={styles.txAmount}>{money(p.amount, item.currency)}</Text>
      </View>)}
    </> : null}
    <SectionHeading title="Recent activity" action="View all" onAction={() => go('Activity')} />
    {data.history.slice(0, 4).map(tx => <TransactionRow key={tx.id} tx={tx} currentUserId={data.profile?.id} />)}
    {!data.history.length && <Text style={styles.softEmpty}>Your requests and payments will appear here.</Text>}
  </>;
}

function BalanceCard({ item }: { item?: CurrencyBalance }) {
  const net = item?.netAmount ?? 0;
  const currency = item?.currency ?? 'INR';
  return <View style={styles.balanceCard}>
    <Rings />
    <Text style={{ fontWeight: '700', color: net > 0 ? '#FFB4A7' : C.lime, fontSize: 15 }}>
      {net > 0 ? 'You owe' : net < 0 ? 'You’re owed' : 'All settled'} ·{" "}
      {currency}
    </Text>
    <Amount value={Math.abs(net)} currency={currency} />
    <View style={styles.balanceStats}>
      {[['Paid', money(item?.totalPaid ?? 0, currency)], ['Received', money(item?.totalReceived ?? 0, currency)], ['Records', item?.includedTransactions.length ?? 0]].map(([label, value], i) =>
        <View key={label} style={{ flex: i === 2 ? 0.65 : 1, gap: 5 }}>
          <Text style={{ color: '#B8C2BE', fontSize: 12 }}>{label}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 15, fontWeight: '700' }}>
            {value}
          </Text>
        </View>)}
    </View>
  </View>;
}

function PeopleSearch({ query, setQuery, typing }: { query: string; setQuery: (v: string) => void; typing: boolean }) {
  return <View style={{ paddingHorizontal: 22, paddingTop: typing ? 8 : 0 }}>
    <View style={typing && styles.hidden}>
      <Text style={styles.eyebrow}>YOUR PEOPLE</Text>
      <Text style={styles.pageTitle}>Connections</Text>
      <Text style={styles.subheading}>Balances only include people you’ve connected with.</Text>
    </View>
    <View style={styles.searchBox}>
      <Icon name="search" color={C.muted} />
      <TextInput
        style={styles.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder="Name, username or email"
        placeholderTextColor={C.muted}
        returnKeyType="done"
        autoCorrect={false}
        autoCapitalize="none" />
      {!!query && <Pressable accessibilityLabel="Clear search" style={{ padding: 10 }} onPress={() => setQuery('')}>
        <Icon name="close" />
      </Pressable>}
    </View>
  </View>;
}

function ConnectionsTab({ data, query, setQuery, results, message, onSend, onRespond, onRemove, busy }: { data: Snapshot; query: string; setQuery: (v: string) => void; results: Profile[]; message: string; onSend: (user: Profile) => void; onRespond: (id: string, accept: boolean) => void; onRemove: (id: string, name: string) => void; busy: boolean }) {
  return <View>
    {query.trim() ? <>
      {message ? <Pressable disabled={!message.includes('retry')} onPress={() => setQuery(query)}>
        <Text style={styles.softEmpty}>{message}</Text>
      </Pressable> : null}
      {results.map(person => {
        const state = person.id === data.profile?.id ? 'You' : data.connections.some(p => p.userId === person.id) ? 'Connected' :
          data.outgoingConnections.some(r => r.recipientId === person.id) ? 'Sent' : data.incomingConnections.some(r => r.requesterId === person.id) ? 'Incoming' : '';
        return <View key={person.id} style={styles.personRow}>
          <Avatar name={person.name} />
          <View style={styles.personInfo}>
            <Text style={styles.personName}>{person.name}</Text>
            <Text style={styles.personEmail}>@{person.username}</Text>
          </View>
          {state ? <Text style={styles.personEmail}>{state}</Text> : <SmallButton label="Connect" disabled={busy} onPress={() => onSend(person)} />}
        </View>;
      })}
    </> : <>
      <SectionHeading title="Incoming requests" count={data.incomingConnections.length} />
      {data.incomingConnections.map((req) => <View style={styles.requestCard} key={req.id}>
        <Avatar name={req.requesterName} />
        <View style={styles.personInfo}>
          <Text style={styles.personName}>{req.requesterName}</Text>
          <Text style={styles.personEmail}>{req.requesterEmail}</Text>
        </View>
        <Pressable style={styles.acceptButton} onPress={() => onRespond(req.id, true)}>
          <Text style={styles.acceptText}>Accept</Text>
        </Pressable>
        <Pressable onPress={() => onRespond(req.id, false)} accessibilityLabel="Decline connection" style={styles.declineButton}>
          <Text style={styles.declineText}>×</Text>
        </Pressable>
      </View>)}
      {!data.incomingConnections.length && <Text style={styles.softEmpty}>No pending incoming requests.</Text>}
      <SectionHeading title="Your connections" count={data.connections.length} />
      {data.connections.map((person) => <View style={styles.personRow} key={person.userId}>
        <Avatar name={person.name} />
        <View style={styles.personInfo}>
          <Text style={styles.personName}>{person.name}</Text>
          <Text style={styles.personEmail}>{person.email}</Text>
        </View>
        <Pressable onPress={() => onRemove(person.userId, person.name)} accessibilityLabel="Remove connection" style={styles.moreButton}>
          <Text style={styles.moreText}>•••</Text>
        </Pressable>
      </View>)}
      {!data.connections.length && <Text style={styles.softEmpty}>No connections yet. Search above to add someone.</Text>}
      {data.outgoingConnections.length > 0 && <>
        <SectionHeading title="Sent requests" count={data.outgoingConnections.length} />
        {data.outgoingConnections.map((req) => <View style={styles.personRow} key={req.id}>
          <Avatar name={req.recipientName} />
          <View style={styles.personInfo}>
            <Text style={styles.personName}>{req.recipientName}</Text>
            <Text style={styles.personEmail}>{req.recipientEmail}</Text>
          </View>
          <Text style={styles.pendingText}>Pending</Text>
        </View>)}
      </>}
    </>}
    {busy && <ActivityIndicator style={{ margin: 12 }} color={C.green} />}
  </View>;
}
function ActivityTab({ data, onAction, busy, repay }: { data: Snapshot; repay: (id: string, amount: string) => void; onAction: (id: string, action: 'accept' | 'decline' | 'report-paid' | 'confirm' | 'dispute') => void; busy: boolean }) {
  const showDialog = useDialog();
  const totals = new Map<string, { paid: number; pending: number }>();
  for (const tx of data.history) {
    if (!tx.loanId) continue;
    const amounts = totals.get(tx.loanId) ?? { paid: 0, pending: 0 };
    const cents = Math.round(Number(tx.amount) * 100);
    if (tx.status === 'CONFIRMED') amounts.paid += cents;
    if (tx.status === 'REPORTED_PAID') amounts.pending += cents;
    totals.set(tx.loanId, amounts);
  }
  const outstanding = (tx: Transaction) => Math.round(Number(tx.amount) * 100) - (totals.get(tx.id)?.paid ?? 0);
  const currentId = data.profile?.id;
  const [openOnly, filter] = useState(false);
  const pending = data.history.filter((t) => (t.status === 'CONFIRMED' && t.trackedLoan && outstanding(t) > 0) || ['REQUESTED', 'ACCEPTED', 'REPORTED_PAID', 'DISPUTED'].includes(t.status));
  return <View>
    <Text style={styles.eyebrow}>MONEY TRACKER</Text>
    <Text style={styles.pageTitle}>Activity</Text>
    <Text style={styles.subheading}>Requests, payment confirmations, and your history.</Text>
    <View style={{ flexDirection: 'row', marginBottom: 12 }}>
      {['All', 'Open'].map((label, i) => <Pressable key={label} onPress={() => filter(!!i)}
        style={[styles.chip, openOnly === !!i && { backgroundColor: C.lime }]}>
        <Text style={styles.personName}>{label} · {i ? pending.length : data.history.length}</Text>
      </Pressable>)}
    </View>
    {(openOnly ? pending : data.history).map(tx => {
      const balance = outstanding(tx);
      const reserved = totals.get(tx.id)?.pending ?? 0;
      const available = (balance - reserved) / 100;
      return <TransactionCard key={tx.id} tx={tx} currentUserId={currentId}
        incoming={tx.payerId === currentId} onAction={onAction} busy={busy}>
        {tx.status === 'CONFIRMED' && tx.trackedLoan && <>
          <Text style={styles.txNote}>{balance > 0 ? `Outstanding · ${money(balance / 100, tx.currency)}` : 'Repaid in full'}</Text>
          {reserved > 0 && <Text style={styles.txNote}>{money(reserved / 100, tx.currency)} awaiting confirmation</Text>}
          {tx.recipientId === currentId && available > 0 && <View style={styles.txActions}>
            <SmallButton label="Record repayment" disabled={busy} onPress={() => showDialog(
              'Record repayment', `How much have you already paid back to ${tx.payerName}? They’ll confirm receipt.`,
              [{ text: 'Cancel', style: 'cancel' }, { text: 'Record repayment', onPress: amount => repay(tx.id, amount) }],
              available, tx.currency)} />
          </View>}
        </>}
      </TransactionCard>;
    })}
    {openOnly && !pending.length && !!data.history.length && <Text style={styles.softEmpty}>All caught up.</Text>}
    {!data.history.length && <Text style={styles.softEmpty}>No activity yet. Borrow or lend money from Home.</Text>}
  </View>;
}
function ProfileTab({ data, name, setName, busy, onSave, onLogout }: { data: Snapshot; name: string; setName: (v: string) => void; busy: boolean; onSave: () => void; onLogout: () => void }) {
  const typing = useKeyboardTop() !== undefined;
  return <View>
    <View style={typing && styles.hidden}>
      <Text style={styles.eyebrow}>ACCOUNT</Text>
      <Text style={styles.pageTitle}>Your profile</Text>
      <View style={styles.profileHero}>
        <Avatar name={data.profile?.name ?? 'M'} large />
        <Text style={styles.profileName}>{data.profile?.name}</Text>
        <Text style={styles.profileEmail}>@{data.profile?.username}</Text>
        <Text style={styles.profileEmail}>
          {data.profile?.createdAt ? `Member since ${new Date(data.profile.createdAt).toLocaleDateString()}` : ''}
        </Text>
      </View>
    </View>
    <View style={styles.formCard}>
      <Field returnKeyType="done" onSubmitEditing={onSave} label="DISPLAY NAME" value={name} onChangeText={setName} maxLength={120} placeholder="Your name" />
      <PrimaryButton busy={busy} title="Save changes" onPress={() => { Keyboard.dismiss(); onSave(); }} />
    </View>
    <View style={styles.infoCard}>
      <Text style={styles.infoTitle}>About your balance</Text>
      <Text style={styles.infoText}>Only confirmed shared transactions are included. Settlement suggestions use direct connections in your network.</Text>
    </View>
    <Pressable style={styles.logoutButton} onPress={onLogout}>
      <Text style={styles.logoutText}>Sign out</Text>
    </Pressable>
  </View>;
}
function TransactionCard({ children, tx, currentUserId, incoming, onAction, busy }: { children: React.ReactNode; tx: Transaction; currentUserId?: string; incoming: boolean; onAction: (id: string, action: 'accept' | 'decline' | 'report-paid' | 'confirm' | 'dispute') => void; busy: boolean }) {
  const isPayer = tx.payerId === currentUserId;
  const counterparty = isPayer ? tx.recipientName : tx.payerName;
  const currentRecordedOffline = tx.origin === 'OFFLINE' && tx.payerId === currentUserId;
  const outgoingRequest = tx.origin === 'REQUEST' && tx.recipientId === currentUserId;
  return <View style={styles.txCard}>
    <View style={styles.txTop}>
      <Avatar name={counterparty} />
      <View style={styles.txTitleWrap}>
        <Text style={styles.txTitle}>
          {tx.loanId ? (isPayer ? 'Repayment to' : 'Repayment from')
            : tx.status === 'CONFIRMED' && !tx.trackedLoan ? (isPayer ? 'Past payment to' : 'Past payment from')
            : tx.status === 'CONFIRMED' ? (isPayer ? 'You lent to' : 'You borrowed from')
            : tx.origin === 'REQUEST' ? (outgoingRequest ? 'Asked to borrow from' : 'Loan requested by')
            : (isPayer ? 'Loan to' : 'Loan from')}
        </Text>
        <Text style={styles.txPerson}>{counterparty}</Text>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.txAmount, { color: currentRecordedOffline ? C.red : tx.origin === 'OFFLINE' ? C.green : (outgoingRequest ? C.green : C.red) }]}>
        {currentRecordedOffline ? '−' : tx.origin === 'OFFLINE' ? '+' : (outgoingRequest ? '+' : '−')}
        {money(Number(tx.amount), tx.currency)}
      </Text>
    </View>
    {tx.note ? <Text style={styles.txNote}>{tx.note}</Text> : null}
    <View style={styles.txMeta}>
      <StatusPill status={tx.status} />
      <Text style={styles.txMetaText}>
        {tx.visibility === 'INCOGNITO' ? 'Private · ' : ''}
        {new Date(tx.createdAt).toLocaleDateString()}
      </Text>
    </View>
    {tx.status === 'REQUESTED' && <View style={styles.txActions}>
      {incoming ? <>
        <SmallButton label="Accept" onPress={() => onAction(tx.id, 'accept')} disabled={busy} />
        <SmallButton label="Decline" secondary onPress={() => onAction(tx.id, 'decline')} disabled={busy} />
      </> : <Text style={styles.waitingText}>Waiting for their response</Text>}
    </View>}
    {tx.status === 'ACCEPTED' && <View style={styles.txActions}>
      {isPayer ? <SmallButton label="I’ve paid" onPress={() => onAction(tx.id, 'report-paid')} disabled={busy} /> : <Text style={styles.waitingText}>Waiting for payment to be reported</Text>}
    </View>}
    {tx.status === 'REPORTED_PAID' && <View style={styles.txActions}>
      {!isPayer ? <>
        <SmallButton
          label={tx.origin === 'OFFLINE' ? 'Confirm receipt' : 'Confirm payment'}
          onPress={() => onAction(tx.id, 'confirm')}
          disabled={busy} />
        <SmallButton label="Dispute" secondary onPress={() => onAction(tx.id, 'dispute')} disabled={busy} />
      </> : <Text style={styles.waitingText}>Waiting for confirmation</Text>}
    </View>}
    {children}
    {tx.status === 'DISPUTED' && <Text style={styles.disputedText}>This payment is disputed.</Text>}
  </View>;
}
function TransactionRow({ tx, currentUserId }: { tx: Transaction; currentUserId?: string }) {
  const isPayer = tx.payerId === currentUserId;
  const counterparty = isPayer ? tx.recipientName : tx.payerName;
  return <View style={styles.txRow}>
    <Avatar name={counterparty} />
    <View style={styles.txTitleWrap}>
      <Text style={styles.txPerson}>{counterparty}</Text>
      <Text style={styles.txMetaText}>
        {tx.status.replace('_', ' ').toLowerCase()} ·{" "}
        {tx.loanId ? 'repayment' : !tx.trackedLoan ? 'payment' : tx.origin === 'REQUEST' ? 'loan request' : 'loan'}
      </Text>
    </View>
    <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.txAmount, { color: isPayer ? C.red : C.green }]}>
      {isPayer ? '−' : '+'}
      {money(Number(tx.amount), tx.currency)}
    </Text>
  </View>;
}
function StatusPill({ status }: { status: string }) {
  const colors: Record<string, [string, string]> = { REQUESTED: [C.paleBlue, C.blue], ACCEPTED: ['#FFF2E8', '#B96624'], REPORTED_PAID: ['#FFF2E8', '#B96624'], CONFIRMED: [C.paleGreen, C.green], DECLINED: [C.paleRed, C.red], DISPUTED: [C.paleRed, C.red] };
  const [bg, fg] = colors[status] ?? [C.paper, C.muted];
  return <View style={[styles.statusPill, { backgroundColor: bg }]}>
    <Text style={[styles.statusText, { color: fg }]}>{status.replace('_', ' ')}</Text>
  </View>;
}
function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((v) => v[0]).join('').toUpperCase();
  return <View
    style={[styles.avatar, { backgroundColor: [C.paleGreen, C.paleBlue, "#FFE3BF", "#FFDAD0"][(name.charCodeAt(0) || 0) % 4] }, large && styles.avatarLarge]}>
    <Text style={[styles.avatarText, large && styles.avatarTextLarge]}>{initials || '?'}</Text>
  </View>;
}
function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { label, style, ...inputProps } = props;
  return <View style={styles.fieldWrap}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <FormInput {...inputProps} style={[styles.fieldInput, style]} accessibilityLabel={label} placeholderTextColor={C.muted} />
  </View>;
}
function PrimaryButton({ title, onPress, busy = false }: { title: string; onPress: () => void; busy?: boolean }) {
  return <Pressable
    onPress={onPress}
    disabled={busy}
    style={({ pressed }) => [styles.primaryButton, pressed && { opacity: 0.85 }, busy && { opacity: 0.7 }]}>
    {busy ? <ActivityIndicator color={C.ink} /> : <Text style={styles.primaryButtonText}>{title}</Text>}
  </Pressable>;
}
function SmallButton({ label, onPress, secondary = false, disabled = false }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[styles.smallButton, secondary && styles.smallButtonSecondary, disabled && { opacity: 0.6 }]}>
    <Text style={[styles.smallButtonText, secondary && styles.smallButtonSecondaryText]}>{label}</Text>
  </Pressable>;
}
function SectionHeading({ title, count, action, onAction }: { title: string; count?: number; action?: string; onAction?: () => void }) {
  return <View style={styles.sectionHeader}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {count !== undefined && <Text style={styles.sectionCount}>{count}</Text>}
    </View>
    {action && <Pressable hitSlop={12} onPress={onAction}>
      <Text style={styles.sectionAction}>{action}</Text>
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  acceptButton: { backgroundColor: C.green, paddingHorizontal: 11, paddingVertical: 13, borderRadius: 18 },
  acceptText: { color: C.white, fontWeight: '800', fontSize: 12 },
  actionCard: { flex: 1, borderRadius: 24, padding: 16, gap: 14 },
  actionTitle: { fontSize: 15, fontWeight: '700', color: C.ink, letterSpacing: -0.4 },
  active: { ...StyleSheet.absoluteFill, backgroundColor: C.lime, borderRadius: 36 },
  authDivider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 13 },
  authDividerLine: { flex: 1, height: 1, backgroundColor: C.line },
  authDividerText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  authHero: { backgroundColor: C.ink, borderRadius: 30, padding: 24, marginBottom: 24, overflow: 'hidden', gap: 12 },
  authSafe: { flex: 1, backgroundColor: C.paper },
  authSubtitle: { color: C.muted, fontSize: 16, marginTop: 7, marginBottom: 27 },
  authSwitch: { alignItems: 'center', paddingVertical: 17 },
  authSwitchLink: { color: C.green, fontWeight: '800' },
  authSwitchText: { color: C.muted, fontSize: 14 },
  authTitle: { color: C.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  authWrap: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 20, justifyContent: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarLarge: { width: 84, height: 84, borderRadius: 42, backgroundColor: C.lime },
  avatarText: { fontSize: 15, fontWeight: '800', color: C.ink },
  avatarTextLarge: { color: C.ink, fontSize: 28 },
  balanceCard: { padding: 22, borderRadius: 30, backgroundColor: C.ink, overflow: 'hidden', marginTop: 6 },
  balanceStats: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderColor: '#FFFFFF35', paddingTop: 17, marginTop: 8 },
  chip: { paddingHorizontal: 18, paddingVertical: 13, marginRight: 8, borderRadius: 25, backgroundColor: C.white },
  declineButton: { width: 42, height: 42, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paleRed },
  declineText: { color: C.red, fontSize: 19, fontWeight: '600' },
  disputedText: { color: C.red, fontSize: 12, marginTop: 10 },
  eyebrow: { color: C.green, fontSize: 12, letterSpacing: 1.8, fontWeight: '800', marginTop: 18 },
  fieldInput: { minHeight: 54, borderRadius: 18, paddingHorizontal: 16, backgroundColor: C.white, color: C.ink, fontSize: 16, borderWidth: 1, borderColor: C.line },
  fieldLabel: { color: C.muted, fontSize: 12, letterSpacing: 1.1, fontWeight: '800', marginBottom: 7 },
  fieldWrap: { marginBottom: 15 },
  formCard: { marginTop: 14, padding: 16, backgroundColor: C.white, borderRadius: 18, borderWidth: 1, borderColor: C.line },
  googleButton: { minHeight: 50, borderRadius: 24, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 13 },
  googleButtonMark: { color: '#4285F4', fontSize: 18, fontWeight: '900' },
  googleButtonText: { color: C.ink, fontSize: 15, fontWeight: '700' },
  greeting: { fontSize: 29, fontWeight: '800', letterSpacing: -1, color: C.ink, marginVertical: 12 },
  infoCard: { padding: 20, borderRadius: 22, backgroundColor: C.paleGreen, marginTop: 14 },
  infoText: { fontSize: 14, color: C.muted, lineHeight: 21, marginTop: 6 },
  infoTitle: { color: C.ink, fontSize: 14, fontWeight: '800' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, gap: 12 },
  logoutButton: { marginTop: 17, borderWidth: 1, borderColor: '#F0CBCD', backgroundColor: C.white, padding: 15, borderRadius: 24, alignItems: 'center' },
  logoutText: { color: C.red, fontWeight: '800', fontSize: 14 },
  moreButton: { padding: 8 },
  moreText: { color: C.muted, fontWeight: '900', letterSpacing: 1 },
  nav: { flexDirection: 'row', backgroundColor: C.ink, borderRadius: 40, padding: 6, marginHorizontal: 16, marginVertical: 8, boxShadow: '0 6px 15px #13231B24' },
  navItem: { flex: 1, minHeight: 55, alignItems: 'center', justifyContent: 'center', gap: 3 },
  noticeCard: { backgroundColor: C.white, marginTop: 14, padding: 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pageTitle: { color: C.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.7, marginTop: 6 },
  pendingText: { color: '#B96624', fontSize: 12, fontWeight: '800' },
  personEmail: { color: C.muted, fontSize: 12, marginTop: 4 },
  personInfo: { flex: 1 },
  personName: { color: C.ink, fontSize: 15, fontWeight: '800' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  primaryButton: { minHeight: 55, borderRadius: 30, backgroundColor: C.lime, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18 },
  primaryButtonText: { color: C.ink, fontSize: 16, fontWeight: '800' },
  profileEmail: { color: '#CCD5CE', fontSize: 14, marginTop: 5 },
  profileHero: { backgroundColor: C.ink, padding: 24, alignItems: 'center', marginTop: 18, borderRadius: 28 },
  profileName: { color: C.white, fontSize: 24, fontWeight: '700', marginTop: 14 },
  quickActions: { flexDirection: 'row', gap: 11, marginTop: 14 },
  requestCard: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: C.white, padding: 11, borderRadius: 15, marginBottom: 8, borderColor: C.line, borderWidth: 1 },
  safe: { flex: 1, backgroundColor: C.paper },
  scrollContent: { paddingHorizontal: 22, paddingBottom: 32 },
  searchBox: { minHeight: 54, backgroundColor: C.white, borderRadius: 26, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, marginBottom: 10 },
  searchInput: { flex: 1, color: C.ink, fontSize: 16, paddingVertical: 12, marginLeft: 10 },
  sectionAction: { color: C.green, fontWeight: '800', fontSize: 13 },
  sectionCount: { color: C.muted, fontSize: 13, backgroundColor: '#E8EDF0', overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 18 },
  sectionHeader: { marginTop: 25, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: C.ink, letterSpacing: -0.5 },
  smallButton: { backgroundColor: C.green, paddingHorizontal: 13, paddingVertical: 13, borderRadius: 18, alignSelf: 'flex-start' },
  smallButtonSecondary: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  smallButtonSecondaryText: { color: C.muted },
  smallButtonText: { color: C.white, fontWeight: '800', fontSize: 12 },
  softEmpty: { color: C.muted, fontSize: 14, lineHeight: 18, paddingVertical: 8 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 },
  statusText: { fontSize: 12, fontWeight: '900', letterSpacing: 0.4 },
  subheading: { color: C.muted, fontSize: 16, lineHeight: 21, marginTop: 5, marginBottom: 18 },
  topbar: { height: 68, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  txActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, alignItems: 'center' },
  txAmount: { fontSize: 15, fontWeight: '800', maxWidth: '46%', color: C.ink },
  txCard: { backgroundColor: C.white, padding: 17, borderRadius: 23, marginBottom: 12 },
  txMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 11 },
  txMetaText: { color: C.muted, fontSize: 12 },
  txNote: { color: C.muted, fontSize: 13, marginTop: 10 },
  txPerson: { color: C.ink, fontSize: 14, fontWeight: '800', marginTop: 3 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomColor: C.line, borderBottomWidth: 1 },
  txTitle: { color: C.muted, fontSize: 12 },
  txTitleWrap: { flex: 1 },
  txTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  waitingText: { color: C.muted, fontSize: 12 },
  wordmark: { fontSize: 55, color: C.lime, fontWeight: '900', letterSpacing: -4 },
});
