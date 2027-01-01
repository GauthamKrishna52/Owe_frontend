import type { ConnectionRequest, CurrencyBalance, SuggestedPayment, Transaction } from './api';

export type TransactionAction = 'decline' | 'report-paid' | 'confirm' | 'dispute';
export type Notice = {
  id: string; referenceId?: string; message: string; destination: 'Activity' | 'Connections';
  createdAt: string; readAt: string | null;
};

export function balanceStatus(balance?: Pick<CurrencyBalance, 'netAmount' | 'suggestedPayments'>) {
  const net = balance?.netAmount ?? 0;
  if (net > 0) return 'owe';
  if (net < 0) return 'owed';
  // Separate payments can cancel each other out without being settled.
  return balance?.suggestedPayments.length ? 'even' : 'settled';
}

export function needsResponse(tx: Transaction, userId: string) {
  if (tx.status === 'REPORTED_PAID') return (tx.confirmationUserId ?? tx.recipientId) === userId;
  return (tx.status === 'REQUESTED' || tx.status === 'ACCEPTED') && tx.payerId === userId;
}

// The API gives a reference ID but no event type. Only retire known prompts.
// Keep outcome notifications (accepted, declined, confirmed, disputed) in the inbox.
export function resolvedNotices(items: Notice[], history: Transaction[], incoming: ConnectionRequest[], userId: string) {
  const byId = new Map(history.map(tx => [tx.id, tx]));
  const pending = new Set(incoming.map(request => request.id));
  return items.filter(item => {
    if (!item.referenceId) return false;
    if (item.destination === 'Connections') {
      return item.message.endsWith(' sent you a connection request') && !pending.has(item.referenceId);
    }
    const tx = byId.get(item.referenceId);
    if (!tx) return false;
    if (tx.payerId === userId && item.message.includes(' requested money from you · ')) {
      return tx.status !== 'REQUESTED';
    }
    return ((tx.recipientId === userId && item.message.includes(' reported a payment for you to confirm · '))
      || (tx.payerId === userId && item.message.includes(' reported receiving money from you. Confirm or dispute')))
      && (tx.status === 'CONFIRMED' || tx.status === 'DISPUTED');
  });
}

// Use the same threshold for the fill, the release cue and the actual submission.
export function swipeProgress(dx: number, travel: number) {
  'worklet';
  return travel > 0 ? Math.max(0, Math.min(1, dx / (travel * 0.88))) : 0;
}

export function completesSwipe(dx: number, dy: number, travel: number) {
  'worklet';
  return swipeProgress(dx, travel) === 1 && Math.abs(dy) < 65;
}

export type Repayment = { limit: number } & (
  | { kind: 'shared'; recipientId: string; currency: string }
  | { kind: 'private'; loanId: string }
);
export type Suggestion = {
  payment: SuggestedPayment;
  amount: number;
  repayment?: Repayment;
};

// The balance API already deducts pending reports for both kinds of payment.
export function suggestions(balance: CurrencyBalance, userId: string): Suggestion[] {
  const rows: Suggestion[] = [];
  for (const payment of balance.suggestedPayments) {
    const { fromUserId, toUserId, amount, privatePayment, loanId } = payment;
    if (fromUserId !== userId && toUserId !== userId) continue;
    if (!(amount > 0)) continue;
    const row: Suggestion = { payment, amount };
    if (fromUserId === userId) {
      if (!privatePayment) {
        row.repayment = { kind: 'shared', recipientId: toUserId, currency: balance.currency, limit: amount };
      } else if (loanId) {
        row.repayment = { kind: 'private', loanId, limit: amount };
      }
    }
    rows.push(row);
  }
  return rows;
}

export function activityGroups(history: Transaction[], userId: string, query: string, friendId?: string) {
  const term = query.trim().toLowerCase();
  const amountTerm = term.replace(/[₹,]/g, '').trim();
  const all: Transaction[] = [];
  const mine: Transaction[] = [];
  const waiting: Transaction[] = [];
  for (const tx of history) {
    const sent = tx.payerId === userId;
    if (friendId && (sent ? tx.recipientId : tx.payerId) !== friendId) continue;
    if (term) {
      const name = sent ? tx.recipientName : tx.payerName;
      const text = [name, tx.note, tx.currency].join(' ').toLowerCase();
      if (!text.includes(term) && !(amountTerm && Number(tx.amount).toFixed(2).includes(amountTerm))) continue;
    }
    all.push(tx);
    if (needsResponse(tx, userId)) mine.push(tx);
    else if (['REQUESTED', 'ACCEPTED', 'REPORTED_PAID'].includes(tx.status)) waiting.push(tx);
  }
  return [all, mine, waiting];
}

// Keep the user's trailing decimal point and zeros intact while typing.
// Keep formatted amounts and partially typed values (including a trailing decimal point) intact.
export function amountParts(value: string) {
  const start = Math.max(0, value.search(/\d/));
  const point = value.indexOf('.', start);
  const end = point < 0 ? value.length : point;
  return { prefix: value.slice(0, start), whole: value.slice(start, end), fraction: value.slice(end) };
}

// Native keyboards may use a decimal comma. Reject ambiguous pasted amounts
// instead of truncating them or silently changing their magnitude.
export function amountDraft(text: string) {
  const value = text.trim().replace(',', '.').replace(/^\./, '0.').replace(/^0+(?=\d)/, '');
  return value === '' || /^\d{1,13}(?:\.\d{0,2})?$/.test(value) ? value : undefined;
}

export function displayDigits(input: string) {
  const [whole, fraction] = input.split('.');
  const grouped = Number(whole).toLocaleString('en-IN');
  return fraction === undefined ? grouped : grouped + '.' + fraction;
}
