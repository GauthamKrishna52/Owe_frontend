import type { PaymentInput, Preview, Source, submission } from "./receipt";
import * as SecureStore from 'expo-secure-store';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';
const TOKEN_KEY = 'microloan_access_token';
const REFRESH_TOKEN_KEY = 'microloan_refresh_token';
let refreshInFlight: Promise<string | null> | null = null;

export type Profile = { id: string; username: string; name: string; upiId?: string | null; createdAt: string };
export type Connection = { userId: string; name: string; email: string; upiId?: string | null; connectedAt: string };
export type ConnectionRequest = { id: string; requesterId: string; requesterName: string; requesterEmail: string; recipientId: string; recipientName: string; recipientEmail: string; status: string; createdAt: string };
export type Transaction = { importSource?: Source | null; paymentDate?: string | null; confirmationUserId?: string | null; settlement?: boolean; loanId?: string | null; trackedLoan?: boolean; id: string; payerId: string; payerName: string; payerEmail: string; recipientId: string; recipientName: string; recipientEmail: string; amount: number; currency: string; note?: string; visibility: 'SHARED' | 'INCOGNITO'; origin: 'REQUEST' | 'OFFLINE'; status: 'REQUESTED' | 'ACCEPTED' | 'REPORTED_PAID' | 'CONFIRMED' | 'DECLINED' | 'DISPUTED'; createdAt: string };
export type SuggestedPayment = { fromUserId: string; fromName: string; toUserId: string; toName: string; amount: number; privatePayment?: boolean; loanId?: string | null };
export type IncludedTransaction = { transactionId: string; direction: 'PAID' | 'RECEIVED'; counterpartyId: string; counterpartyName: string; amount: number; recordedAt: string };
export type CurrencyBalance = { currency: string; netAmount: number; totalPaid: number; totalReceived: number; includedTransactions: IncludedTransaction[]; suggestedPayments: SuggestedPayment[] };
export type Balance = { currentUserId: string; calculatedAt: string; currencies: CurrencyBalance[] };

type Options = { signal?: AbortSignal; method?: string; body?: unknown; token?: string | null; retry?: boolean };

export async function send<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, token, retry = true } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  headers['X-Client-Type'] = 'mobile';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      signal: options.signal,
    });
  } catch {
    throw new Error('Couldn’t reach Owe. Check your connection and try again.');
  }
  if (!options.signal?.aborted && response.status === 401 && token && retry && !path.startsWith('/api/auth/')) {
    const fresh = await refreshToken();
    if (fresh) return send<T>(path, { ...options, token: fresh, retry: false });
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      message = data.message ?? data.error ?? data.detail ?? (typeof data === 'string' ? data : message);
    } catch { /* retain status message */ }
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return text ? JSON.parse(text) as T : undefined as T;
}

export async function getStoredToken() { return SecureStore.getItemAsync(TOKEN_KEY); }
export async function saveToken(token: string) { await SecureStore.setItemAsync(TOKEN_KEY, token); }
export async function clearToken() {
  await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)]);
}
async function saveAuthentication(data: { token: string; refreshToken?: string | null }) {
  await saveToken(data.token);
  if (data.refreshToken) await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);
}

export async function login(email: string, password: string) {
  const data = await send<{ token: string; refreshToken?: string }>('/api/auth/login', { method: 'POST', body: { email, password }, retry: false });
  await saveAuthentication(data);
  return data.token;
}
export async function register(name: string, username: string, email: string, password: string) {
  const data = await send<{ token: string; refreshToken?: string }>('/api/auth/register', { method: 'POST', body: { name, username, email, password }, retry: false });
  await saveAuthentication(data);
  return data.token;
}
export async function loginWithGoogle(idToken: string) {
  const data = await send<{ token: string; refreshToken?: string }>('/api/auth/google', { method: 'POST', body: { idToken }, retry: false });
  await saveAuthentication(data);
  return data.token;
}
function refreshToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = performTokenRefresh().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

async function performTokenRefresh(): Promise<string | null> {
  try {
    const currentRefreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    const data = await send<{ token: string; refreshToken?: string }>('/api/auth/refresh', { method: 'POST', body: { refreshToken: currentRefreshToken }, retry: false });
    await saveAuthentication({ ...data, refreshToken: data.refreshToken ?? currentRefreshToken });
    return data.token;
  } catch {
    await clearToken();
    return null;
  }
}
export async function logout(token: string) {
  try {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    await send('/api/auth/logout', { method: 'POST', body: { refreshToken }, token, retry: false });
  } finally { await clearToken(); }
}

export type PhoneSettings = { lastFour: string | null; discoverable: boolean; verified: boolean };
export type ContactMatch = Pick<Profile, 'id' | 'username' | 'name'> & { index: number; verified: boolean };

export const api = {
  previewImport: (token: string, body: PaymentInput, signal?: AbortSignal) => send<Preview>('/api/transactions/import/preview', { method: 'POST', token, body, signal }),
  submitImport: (token: string, body: ReturnType<typeof submission>) => send<Transaction>('/api/transactions/import', { method: 'POST', token, body }),
  phone: (token: string) => send<PhoneSettings>('/api/users/phone', { token }),
  savePhone: (token: string, phoneNumber: string, discoverable: boolean) =>
    send<PhoneSettings>('/api/users/phone', { token, method: 'PUT', body: { phoneNumber, discoverable } }),
  removePhone: (token: string) => send<void>('/api/users/phone', { token, method: 'DELETE' }),
  visibility: (token: string, discoverable: boolean) =>
    send<PhoneSettings>('/api/users/discoverability', { token, method: 'PATCH', body: { discoverable } }),
  matchContacts: (token: string, phoneNumbers: string[], signal: AbortSignal) =>
    send<ContactMatch[]>('/api/users/contacts/match', { token, signal, method: 'POST', body: { phoneNumbers } }),
  profile: (token: string) => send<Profile>('/api/users/me', { token }),
  updateProfile: (token: string, name: string, upiId: string | null) => send<Profile>('/api/users/me', { method: 'PUT', body: { name, upiId }, token }),
  searchUsers: (token: string, q: string) => send<Profile[]>(`/api/users/search?q=${encodeURIComponent(q)}`, { token }),
  connections: (token: string) => send<Connection[]>('/api/connections', { token }),
  incomingConnections: (token: string) => send<ConnectionRequest[]>('/api/connections/requests/incoming', { token }),
  outgoingConnections: (token: string) => send<ConnectionRequest[]>('/api/connections/requests/outgoing', { token }),
  sendConnection: (token: string, userId: string) => send<ConnectionRequest>('/api/connections/requests', { method: 'POST', body: { userId }, token }),
  respondConnection: (token: string, id: string, accept: boolean) => send<ConnectionRequest>(`/api/connections/requests/${id}/${accept ? 'accept' : 'decline'}`, { method: 'POST', token }),
  removeConnection: (token: string, userId: string) => send<void>(`/api/connections/${userId}`, { method: 'DELETE', token }),
  balance: (token: string) => send<Balance>('/api/balances', { token }),
  history: (token: string) => send<Transaction[]>('/api/transactions', { token }),
  incomingTransactions: (token: string) => send<Transaction[]>('/api/transactions/requests/incoming', { token }),
  outgoingTransactions: (token: string) => send<Transaction[]>('/api/transactions/requests/outgoing', { token }),
  createTransaction: (token: string, route: 'requests' | 'offline', input: { otherUserEmail: string; amount: number; currency: string; note: string; incognito: boolean }) => send<Transaction>(`/api/transactions/${route}`, { method: 'POST', body: input, token }),
  settle: (token: string, recipientId: string, currency: string, amount: string) =>
    send<Transaction>('/api/transactions/settlements', { method: 'POST', body: { recipientId, currency, amount }, token }),
  repay: (token: string, id: string, amount: string) =>
    send<Transaction>(`/api/transactions/${id}/repayments`, { method: 'POST', body: { amount }, token }),
  transactionAction: (token: string, id: string, action: 'decline' | 'report-paid' | 'confirm' | 'dispute') => send<Transaction>(`/api/transactions/${id}/${action}`, { method: 'POST', token }),
};
