import test from 'node:test';
import assert from 'node:assert/strict';
import { activityGroups, amountParts, balanceStatus, displayDigits, completesSwipe, swipeProgress, needsResponse, resolvedNotices, suggestions } from '../.expo/tests/workflow.js';
import { newerRelease, reminderDue, reminderInterval } from '../.expo/tests/releases.js';

const loan = {
  id: 'a', payerId: 'friend', recipientId: 'me', trackedLoan: true,
  currency: 'INR', amount: 100, status: 'CONFIRMED', visibility: 'SHARED', createdAt: '2026-01-01',
};
const repayment = {
  ...loan, id: 'r', loanId: loan.id, trackedLoan: false, payerId: 'me', recipientId: 'friend',
  amount: 20, status: 'REPORTED_PAID',
};
function rows(amount = 100, overrides = {}, userId = 'me') {
  return suggestions({
    currency: 'INR',
    suggestedPayments: [{ fromUserId: 'me', toUserId: 'friend', amount, ...overrides }],
  }, userId);
}

test('the balance direction follows the net amount down to the smallest unit', () => {
  assert.equal(balanceStatus({ netAmount: 0.01, suggestedPayments: [] }), 'owe');
  assert.equal(balanceStatus({ netAmount: -0.01, suggestedPayments: [] }), 'owed');
});

test('a zero balance is only settled when there are no remaining payments', () => {
  const payment = { fromUserId: 'me', toUserId: 'friend', amount: 260 };
  assert.equal(balanceStatus({ netAmount: 0, suggestedPayments: [payment] }), 'even');
  assert.equal(balanceStatus({ netAmount: 0, suggestedPayments: [] }), 'settled');
  assert.equal(balanceStatus(), 'settled');
});

test('only the participant whose turn it is sees a prompt', () => {
  for (const [status, actor] of Object.entries({
    REQUESTED: 'friend', ACCEPTED: 'friend', REPORTED_PAID: 'me',
    CONFIRMED: null, DECLINED: null, DISPUTED: null,
  })) {
    for (const user of ['me', 'friend', 'another']) assert.equal(needsResponse({ ...loan, status }, user), actor === user);
  }
});

test('a combined shared suggestion records its entire amount in one settlement', () => {
  const [row] = rows(165);
  assert.deepEqual(row.repayment, { kind: 'shared', recipientId: 'friend', currency: 'INR', limit: 165 });
  assert.equal(row.amount, row.repayment.limit);
});

test('indirect suggestions need no loan ID and respect the remaining server amount', () => {
  assert.equal(rows(10)[0].repayment.limit, 10);
  assert.equal(rows(0.01)[0].repayment.limit, 0.01);
  assert.deepEqual(rows(0), []);
});

test('private repayments use their own loan and never fall through to shared settlements', () => {
  assert.deepEqual(rows(80, { privatePayment: true, loanId: 'p' })[0].repayment,
    { kind: 'private', loanId: 'p', limit: 80 });
  assert.equal(rows(80, { privatePayment: true })[0].repayment, undefined);
});

test('incoming payments stay read-only and unrelated payments are hidden', () => {
  assert.equal(rows(100, {}, 'friend')[0].repayment, undefined);
  assert.deepEqual(rows(100, {}, 'outsider'), []);
});

test('only resolved prompts are removed, including across devices', () => {
  const request = { id: '1', destination: 'Connections', referenceId: 'x', message: 'A sent you a connection request' };
  const reported = { id: '2', destination: 'Activity', referenceId: 'a', message: 'B reported a payment for you to confirm · INR 100' };
  const asked = { id: '3', destination: 'Activity', referenceId: 'b', message: 'C requested money from you · INR 40' };
  const items = [request, reported, asked, { ...request, message: 'A accepted your connection request' },
    { ...reported, message: 'B accepted your request · INR 100' }, { ...asked, referenceId: 'unknown' }];
  const other = { ...loan, id: 'b', payerId: 'me', recipientId: 'c' };
  assert.deepEqual(resolvedNotices(items, [{ ...loan, status: 'REPORTED_PAID' }, { ...other, status: 'REQUESTED' }], [{ id: 'x' }], 'me'), []);
  assert.deepEqual(resolvedNotices(items, [loan, { ...other, status: 'ACCEPTED' }], [], 'me'), [request, reported, asked]);
});

test('only stable newer versions from a valid feed can trigger an update', () => {
  const url = 'https://example.org/owe';
  assert.deepEqual(newerRelease('1.9.0', { tag_name: 'v1.10.0', html_url: url }), { version: '1.10.0', url });
  assert.deepEqual(newerRelease('1.0.0', { version: '2.0.0', url }), { version: '2.0.0', url });
  for (const version of ['1.0.0', '0.9.9', '1.2.0-beta', 'v1.1', 'bad']) {
    assert.equal(newerRelease('1.0.0', { version, url }), undefined);
  }
  assert.equal(newerRelease('1.0.0', { version: '1.2.0', url: 'file:///bad' }), undefined);
  assert.equal(newerRelease('1.0.0', { version: '1.2.0', url, prerelease: true }), undefined);
  assert.equal(reminderDue(null, 1000), true);
  assert.equal(reminderDue('1000', 1000 + reminderInterval - 1), false);
  assert.equal(reminderDue('1000', 1000 + reminderInterval), true);
});

test('swipe feedback fills at the submission threshold and reverses with the drag', () => {
  assert.equal(swipeProgress(100, 0), 0);
  assert.equal(swipeProgress(-10, 200), 0);
  assert.equal(swipeProgress(88, 200), 0.5);
  assert.equal(swipeProgress(176, 200), 1);
  assert.equal(completesSwipe(176, 0, 200), true);
  assert.equal(swipeProgress(280, 200), 1);
  assert.equal(completesSwipe(175, 0, 200), false);
  assert.equal(completesSwipe(176, 65, 200), false);
});

test('only a deliberate right swipe can submit a repayment', () => {
  assert.equal(completesSwipe(0, 0, 0), false);
  assert.equal(completesSwipe(-240, 0, 240), false);
  assert.equal(completesSwipe(175, 2, 240), false);
  assert.equal(completesSwipe(240, 90, 240), false);
  assert.equal(completesSwipe(232, 10, 240), true);
});

test('activity search uses the other person, notes, currency and formatted amounts', () => {
  const incoming = { ...loan, payerName: 'Nina Roy', recipientName: 'Ari', amount: 123456.5 };
  const outgoing = { ...repayment, payerName: 'Ari', recipientName: 'Nina Roy', note: 'Train tickets' };
  const search = term => activityGroups([incoming, outgoing], 'me', term)[0];
  assert.deepEqual(search('  NINA '), [incoming, outgoing]);
  assert.deepEqual(search('Ari'), []);
  assert.deepEqual(search('ticket'), [outgoing]);
  assert.deepEqual(search('inr'), [incoming, outgoing]);
  assert.deepEqual(search('₹1,23,456.50'), [incoming]);
  assert.deepEqual(search('₹20.00'), [outgoing]);
});

test('person filter keeps both directions and separates your turn from waiting', () => {
  const requested = { ...repayment, id: 'q', status: 'REQUESTED', recipientName: 'Nina Roy' };
  const waiting = { ...loan, id: 'w', status: 'ACCEPTED', payerName: 'Nina Roy' };
  const other = { ...requested, id: 'different', recipientId: 'another' };
  const history = [requested, other, waiting, loan, repayment];
  assert.deepEqual(activityGroups(history, 'me', '', 'friend'), [
    [requested, waiting, loan, repayment], [requested], [waiting, repayment],
  ]);
  assert.deepEqual(activityGroups(history, 'me', 'Nina', 'another'), [[other], [other], []]);
  assert.deepEqual(activityGroups(history, 'me', 'missing'), [[], [], []]);
});

test('card typography preserves currency, grouping and incomplete keypad entries', () => {
  for (const [prefix, whole, fraction] of [
    ['₹', '1,250', ''], ['USD ', '0', '.'], ['', '123', '.0'], ['₹', '1,23,456', '.05'], ['AED\u00a0', '20', '.00'],
  ]) {
    assert.deepEqual(amountParts(prefix + whole + fraction), { prefix, whole, fraction });
  }
});

test('keypad display preserves decimals as typed and uses Indian grouping', () => {
  for (const [input, expected] of [['', '0'], ['0.', '0.'], ['987654.', '9,87,654.'], ['1250.00', '1,250.00'], ['1234567.80', '12,34,567.80']]) {
    assert.equal(displayDigits(input), expected);
  }
});
