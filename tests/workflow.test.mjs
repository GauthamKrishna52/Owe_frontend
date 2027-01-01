import { importLabels, receiptFriends, schedulePreview, parseReceipt, paymentInput, paymentIssue, reviewIssue, chooseTarget, submission } from "../.expo/tests/receipt.js";
import { normalizePhone, matchPeople, searchSaved } from '../.expo/tests/contacts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { activityGroups, amountDraft, amountParts, balanceStatus, displayDigits, completesSwipe, swipeProgress, needsResponse, resolvedNotices, suggestions } from '../.expo/tests/workflow.js';
import { newerRelease, reminderDue, reminderInterval } from '../.expo/tests/releases.js';
import { tutorialFor, tutorialKey, tourPosition } from '../.expo/tests/tutorial.js';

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

test('new accounts start with lending and resume their tour after a session restore', () => {
  const created = '2026-12-22T09:00:00Z';
  assert.equal(tutorialFor('registered', created, null, '1.2.0', true), 'lend');
  assert.equal(tutorialFor('registered', created, null, '1.2.0', false), 'lend');
  for (const saved of ['lend', 'borrow', 'done']) {
    assert.equal(tutorialFor('existing', created, saved, '1.2.0', true), saved);
  }
});

test('Google sign-in distinguishes accounts created during login from returning users', () => {
  const googleStarted = Date.parse('2026-12-22T09:00:00Z');
  const entry = { googleStarted, googleFinished: googleStarted + 2000 };
  assert.equal(tutorialFor(entry, '2026-12-22T09:00:01Z', null, '1.2.0', true), 'lend');
  assert.equal(tutorialFor(entry, '2026-11-01T09:00:01Z', null, '1.2.0', true), 'share');
  assert.equal(tutorialFor(entry, '2026-12-22T09:00:01Z', 'done', '1.2.0', true), 'done');
});

test('the Share to Owe tip only appears on supported 1.2.0 installs and dismisses per account', () => {
  const saved = new Map([[tutorialKey('first'), 'done']]);
  const tip = (user, version, available) => tutorialFor('existing', '2026-03-01',
    saved.get(tutorialKey(user)) ?? null, version, available);
  assert.equal(tip('first', '1.2.0', true), 'done');
  assert.equal(tip('second', '1.2.0', true), 'share');
  assert.equal(tip('second', '1.2.0', false), 'done');
  assert.equal(tip('second', '1.3.0', true), 'done');
});

test('the two guides have separate forward and back paths and resume saved steps', () => {
  for (const steps of [['lend', 'borrow'], ['share', 'chooseOwe', 'review']]) {
    steps.forEach((step, index) => {
      assert.deepEqual(tourPosition(step), {
        index, count: steps.length, previous: steps[index - 1], next: steps[index + 1] ?? 'done',
      });
      assert.equal(tutorialFor('existing', '2026-12-01', step, '1.2.0', true), step);
    });
  }
  assert.equal(tutorialFor('existing', '2026-12-01', 'chooseOwe', '1.2.0', false), 'done');
  assert.equal(tutorialFor('existing', '2026-12-01', 'review', '1.3.0', true), 'done');
});

test('the 1.2.0 GitHub release prompts 1.1.0 users only after publication', () => {
  const release = { tag_name: 'v1.2.0', html_url: 'https://example.org/releases/tag/v1.2.0' };
  assert.deepEqual(newerRelease('1.1.0', release), { version: '1.2.0', url: release.html_url });
  assert.equal(newerRelease('1.2.0', release), undefined);
  assert.equal(newerRelease('1.1.0', { ...release, draft: true }), undefined);
  assert.equal(newerRelease('1.1.0', { ...release, prerelease: true }), undefined);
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

test('card typography preserves currency, grouping and incomplete amount entries', () => {
  for (const [prefix, whole, fraction] of [
    ['₹', '1,250', ''], ['USD ', '0', '.'], ['', '123', '.0'], ['₹', '1,23,456', '.05'], ['AED\u00a0', '20', '.00'],
  ]) {
    assert.deepEqual(amountParts(prefix + whole + fraction), { prefix, whole, fraction });
  }
});

test('native payment editing supports clearing, pasting and decimal commas', () => {
  for (const [input, expected] of [
    ['', ''], ['0', '0'], ['.', '0.'], [',5', '0.5'], ['.05', '0.05'], ['00042,10', '42.10'],
    ['100.', '100.'], [' 250.00 ', '250.00'], ['1234567890123.99', '1234567890123.99'],
  ]) assert.equal(amountDraft(input), expected);
});

test('native payment editing rejects invalid amounts without truncating pasted digits', () => {
  for (const invalid of ['1.234', '1,234', '1,2.5', '12..', '-10', '+10', '1e3', '1 000', '12345678901234']) {
    assert.equal(amountDraft(invalid), undefined);
  }
});

test('amount display preserves decimals as typed and uses Indian grouping', () => {
  for (const [input, expected] of [['', '0'], ['0.', '0.'], ['987654.', '9,87,654.'], ['1250.00', '1,250.00'], ['1234567.80', '12,34,567.80']]) {
    assert.equal(displayDigits(input), expected);
  }
});

test('only the lender responds to new and previously accepted borrowing requests', () => {
  for (const status of ['REQUESTED', 'ACCEPTED']) {
    assert.equal(needsResponse({ ...loan, status }, 'friend'), true);
    assert.equal(needsResponse({ ...loan, status }, 'me'), false);
  }
});

test('the designated payer confirms incoming reports, with recipient fallback for old reports', () => {
  const incoming = { ...repayment, confirmationUserId: 'me' };
  assert.equal(needsResponse(incoming, 'me'), true);
  assert.equal(needsResponse(incoming, 'friend'), false);
  assert.equal(needsResponse(repayment, 'friend'), true);
  const notice = { referenceId: 'r', message: 'R reported receiving money from you. Confirm or dispute · ₹20' };
  assert.deepEqual(resolvedNotices([notice], [incoming], [], 'me'), []);
  assert.deepEqual(resolvedNotices([notice], [{ ...incoming, status: 'CONFIRMED', confirmationUserId: null }], [], 'me'), [notice]);
});

test('phone formats match the Indian and international lookup rules', () => {
  for (const value of ['9876543210', '09876543210', '91 98765 43210', '+91 (98765)-43210', '00919876543210']) {
    assert.equal(normalizePhone(value), '+919876543210');
  }
  assert.equal(normalizePhone('0044 7700 900123'), '+447700900123');
  for (const bad of ['123', '+911234567890', 'unknown', '+0123456789', '9'.repeat(41)]) {
    assert.equal(normalizePhone(bad), undefined);
  }
});

test('matching sends only unique numbers, resolves batch-relative indices and searches local names', async () => {
  const rows = Array.from({ length: 501 }, (_, i) => ({ number: String(9000000000 + i), name: 'Local ' + i }));
  rows.push({ number: '+919000000000', name: 'Other' }, { number: 'invalid', name: 'Bad' });
  const sizes = [];
  const people = await matchPeople(rows, async numbers => {
    sizes.push(numbers.length);
    assert.ok(numbers.every(number => /^\+91\d{10}$/.test(number)));
    return [{ index: 0, id: numbers[0], name: 'Owe name', username: 'friend' }];
  }, () => true);
  assert.deepEqual(sizes, [500, 1]);
  assert.deepEqual(people.map(p => p.alias), ['Local 0', 'Local 500']);
  assert.equal(searchSaved(people, ' LOCAL 50 ')[0].id, '+919000000500');
  assert.deepEqual(searchSaved(people, ''), []);
});

test('stopping matching prevents the next batch', async () => {
  let calls = 0;
  const rows = Array.from({ length: 501 }, (_, i) => ({ number: String(9000000000 + i), name: '' }));
  await matchPeople(rows, async () => { calls++; return []; }, () => calls === 0);
  assert.equal(calls, 1);
});

const outgoing = parseReceipt('Payment successful\nPaid to\nNeha K\n₹ 1,25,000.50\n24 Aug 2026, 8:20 PM\nTransaction ID T123123123\nUTR: 654321098765\nAccount XX1234');
test('on-device receipt parsing prefers a UTR over an app ID', () => {
  assert.deepEqual(outgoing, { amount: '125000.50', direction: 'SENT', status: 'SUCCESS', name: 'Neha K',
    paymentReference: '654321098765', paymentDate: '2026-08-24', currency: 'INR' });
});
test('only structured fields go into the preview', () => {
  assert.deepEqual(paymentInput(outgoing, 'friend', 'SHARED_RECEIPT', false), {
    otherUserId: 'friend', direction: 'SENT', currency: 'INR', amount: '125000.50',
    paymentStatus: 'SUCCESS', importSource: 'SHARED_RECEIPT', paymentDate: '2026-08-24', paymentReference: '654321098765',
  });
});
test('incoming receipts and conflicting directions require the correct roles', () => {
  const receipt = parseReceipt('Money received from Riya\nINR 250\n03/12/2025\nUPI transaction ID\n123456789123');
  assert.equal(receipt.name, 'Riya');
  assert.equal(receipt.paymentDate, '2025-12-03');
  assert.equal(paymentInput(receipt, 'friend', 'SCREENSHOT', false).direction, 'RECEIVED');
  assert.equal(parseReceipt('Paid to A\nReceived from B').direction, undefined);
  assert.throws(() => paymentInput({ ...receipt, direction: undefined }, 'friend', 'SCREENSHOT', true));
});
test('pending and unsuccessful payments cannot be overridden', () => {
  for (const text of ['Failed', 'Payment pending', 'Not successful', 'Refunded', 'Processing', 'Reversed']) {
    const receipt = parseReceipt('Paid to Maya\nRs. 100\n' + text);
    assert.equal(receipt.amount, '100');
    assert.throws(() => paymentInput(receipt, 'friend', 'SCREENSHOT', true), /completed/);
  }
});
test('the next missing field is explained for manual and imported payments', () => {
  for (const [amount, currency, hint] of [
    ['', '', /amount/], ['0.00', 'INR', /amount/], ['5.', 'INR', /decimal/],
    ['100', '', /currency/], ['5.25', 'IN', /currency/],
  ]) {
    assert.match(paymentIssue(amount, currency), hint);
    assert.throws(() => paymentInput({ ...outgoing, amount, currency }, 'friend', 'SCREENSHOT', false), hint);
  }
  assert.equal(paymentIssue('5.25', 'INR'), undefined);
  assert.throws(() => paymentInput({ ...outgoing, direction: undefined }, 'friend', 'SCREENSHOT', false), /I sent.*I received/);
});

test('each blocked review explains the action and prevents recording', () => {
  const input = paymentInput(outgoing, 'friend', 'SCREENSHOT', false);
  for (const [action, hint] of [
    ['SELECT_REQUEST', /request/], ['SELECT_REPAYMENT', /balance/], ['EXCESS', /exceeds/],
    ['PENDING_REPAYMENT', /awaiting confirmation/], ['DUPLICATE', /Already recorded/],
  ]) {
    const review = { action, possibleDuplicates: [], canSubmit: false, previewId: null };
    assert.match(reviewIssue(review, false), hint);
    assert.throws(() => submission(input, review, false), hint);
  }
  const review = { action: 'LEND', possibleDuplicates: ['similar'], canSubmit: true, previewId: 'preview' };
  assert.match(reviewIssue(review, false), /different payment/);
  assert.equal(reviewIssue(review, true), undefined);
  assert.match(reviewIssue({ ...review, previewId: null }, true), /Check/);
});

test('uncertain OCR needs explicit confirmation and valid corrected data', () => {
  const receipt = parseReceipt('Sent to Manu\n₹300');
  assert.throws(() => paymentInput(receipt, 'friend', 'SCREENSHOT', false), /Confirm/);
  assert.equal(paymentInput(receipt, 'friend', 'SCREENSHOT', true).amount, '300');
  for (const change of [{ amount: '0' }, { amount: '10.123' }, { currency: '12' }, { paymentDate: '2026-02-30' },
    { paymentDate: '2999-01-01' }, { paymentReference: 'bad' }]) {
    assert.throws(() => paymentInput({ ...receipt, ...change }, 'friend', 'SCREENSHOT', true));
  }
});
test('preview selection narrows to a request or a private loan or the shared balance', () => {
  const input = paymentInput(outgoing, 'friend', 'SCREENSHOT', false);
  assert.equal(input.incognito, undefined);
  const request = chooseTarget(input, { requestId: 'req', loanId: null, incognito: false });
  assert.equal(request.requestId, 'req');
  assert.equal(request.loanId, undefined);
  const loan = chooseTarget(request, { requestId: null, loanId: 'loan', incognito: true });
  assert.equal(loan.requestId, undefined);
  assert.equal(loan.loanId, 'loan');
  assert.equal(chooseTarget(input, { loanId: null, requestId: null, incognito: false }).incognito, false);
});
test('only a current submittable preview can be saved and similar payments require acknowledgement', () => {
  const input = paymentInput(outgoing, 'friend', 'SCREENSHOT', false);
  const review = { action: 'REPAYMENT', previewId: 'review', possibleDuplicates: ['old'], canSubmit: true };
  assert.throws(() => submission(input, review, false));
  assert.deepEqual(submission(input, review, true), { ...input, previewId: 'review', acknowledgeDuplicate: true });
  assert.throws(() => submission(input, { ...review, previewId: null }, true));
  for (const action of ['DUPLICATE', 'EXCESS', 'SELECT_REQUEST', 'SELECT_REPAYMENT', 'PENDING_REPAYMENT']) {
    assert.throws(() => submission(input, { ...review, action, canSubmit: false }, true));
  }
});

// Synthetic identifiers preserve the shape of a Google Pay detail screen.
const googlePay = amount => [
  '10:33 5G 37%', 'To FRIEND KM', '+91 ••••• •3025', amount, 'Pay again', 'Completed',
  '18 Dec 2026, 5:40 pm', 'Federal Bank 3712', 'UPI reference number', '123456789012',
  'To: FRIEND K M', 'From: OTHER NAME (Federal Bank)', 'Google transaction ID', 'CICAg123456',
].join('\n');

test('Google Pay uses the heading and UPI reference, including when OCR loses the rupee sign', () => {
  for (const value of ['₹100', '₹\n100', '100', 'R100', '₹1OO', '1OO']) {
    assert.deepEqual(parseReceipt(googlePay(value)), {
      status: 'SUCCESS', direction: 'SENT', amount: '100', currency: 'INR',
      name: 'FRIEND KM', paymentDate: '2026-12-18', paymentReference: '123456789012',
    }, value);
  }
});
test('avoid amounts from bank details, masked phone numbers, unrelated offers or conflicting totals', () => {
  for (const value of ['', 'Account 7890', '123456789012', '₹100\n₹250']) {
    assert.equal(parseReceipt(googlePay(value)).amount, '');
  }
  assert.equal(parseReceipt(googlePay('₹100\nCashback ₹5')).amount, '100');
});
test('incoming Google Pay receipt uses sender and ignores the recipient in bank details', () => {
  const r = parseReceipt('From Mira\n250\nCompleted\nUPI reference number\n123456789012\nTo: Alex\nFrom: Mira');
  assert.equal(r.direction, 'RECEIVED');
  assert.equal(r.name, 'Mira');
  assert.equal(r.amount, '250');
});

test('receipt prefill requires one complete match across account names and local aliases', () => {
  const friends = [{ userId: 'a', name: 'Mira Km' }, { userId: 'b', name: 'Nila' }];
  const aliases = new Map([['a', 'Mira K.M.'], ['b', 'Nilu']]);
  assert.deepEqual(receiptFriends('MIRA K M', friends, aliases), [friends[0]]);
  assert.deepEqual(receiptFriends('Nilu', friends, aliases), [friends[1]]);
  assert.deepEqual(receiptFriends('Mir', friends, aliases), []);
  assert.deepEqual(receiptFriends('', friends, aliases), []);
  aliases.set('b', 'Mira Km');
  assert.equal(receiptFriends('MIRA K M', friends, aliases).length, 2);
});

test('import actions distinguish a completed borrowing, existing requests and both repayment directions', () => {
  const labels = (action, requestId = null) => importLabels({ action, options: [{ requestId }] });
  assert.equal(labels('LEND').button, 'Record loan');
  assert.equal(labels('BORROW').button, 'Record borrowing');
  assert.equal(labels('REPAYMENT').button, 'Record repayment');
  assert.equal(labels('RECEIVED_REPAYMENT').title, 'Repayment received');
  assert.equal(labels('LEND', 'open').button, 'I’ve paid');
  assert.equal(labels('BORROW', 'open').button, 'I’ve received it');
});

test('rapid edits skip obsolete previews and ignore late results from cancelled requests', async () => {
  const results = [];
  const errors = [];
  const publish = value => results.push(value);
  const fail = error => errors.push(error);
  let started = false;
  const cancelBeforeStart = schedulePreview(async () => { started = true; }, publish, fail, 0);
  cancelBeforeStart();
  const first = Promise.withResolvers();
  const loading = Promise.withResolvers();
  const cancel = schedulePreview(signal => {
    loading.resolve(signal);
    return first.promise;
  }, publish, fail, 0);
  const signal = await loading.promise;
  cancel();
  assert.equal(signal.aborted, true);
  const latest = Promise.withResolvers();
  schedulePreview(async () => 'new payment', v => { publish(v); latest.resolve(); }, fail, 0);
  await latest.promise;
  first.resolve('old payment');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(started, false);
  assert.deepEqual(results, ['new payment']);
  assert.deepEqual(errors, []);
});
