export type Direction = 'SENT' | 'RECEIVED';
export type Source = 'SCREENSHOT' | 'SHARED_RECEIPT';
export type Receipt = {
  amount: string; currency: string; paymentReference: string; paymentDate: string;
  direction?: Direction; name: string; status: 'SUCCESS' | 'UNKNOWN' | 'FAILED' | 'PENDING';
};
export type PaymentInput = {
  otherUserId: string; amount: string; currency: string; direction: Direction;
  paymentStatus: 'SUCCESS'; importSource: Source; paymentReference?: string; paymentDate?: string;
  requestId?: string; loanId?: string; incognito?: boolean;
};
export type Option = { requestId: string | null; loanId: string | null; incognito: boolean; limit: number | null; excess: number };
export type Preview = {
  previewId: string | null; canSubmit: boolean; possibleDuplicates: string[]; options: Option[];
  action: 'LEND' | 'BORROW' | 'REPAYMENT' | 'RECEIVED_REPAYMENT' | 'SELECT_REQUEST' |
    'SELECT_REPAYMENT' | 'EXCESS' | 'PENDING_REPAYMENT' | 'DUPLICATE';
};

export function validDate(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readDate(text: string) {
  const iso = text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  if (iso && validDate(iso)) return iso;
  const parts = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?[ ./\-]+([a-z]{3,9}|\d{1,2})[, ./\-]+(\d{4})\b/i);
  if (!parts) return '';
  const month = Number(parts[2]) || 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(parts[2].slice(0, 3).toLowerCase()) + 1;
  const date = [parts[3], String(month).padStart(2, '0'), parts[1].padStart(2, '0')].join('-');
  return validDate(date) ? date : '';
}

// Google Pay repeats both parties in the bank details. Only the heading describes
// the user's perspective. Keep phone suffixes and account IDs out of amount matching.
function readAmount(text: string) {
  const header = text.split(/\b(?:pay again|upi (?:ref|transaction)|transaction id|utr\b|bank account)/i)[0];
  const lines = header.split('\n').map(line => line.trim()).filter(Boolean);
  const candidates = new Map<string, { amount: string; currency: string }>();
  function add(raw: string, unit = 'INR') {
    const amount = raw.replace(/,/g, '');
    if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(amount) || !Number(amount)) return;
    const currency = /USD|\$/i.test(unit) ? 'USD' : /EUR|€/i.test(unit) ? 'EUR' : /GBP|£/i.test(unit) ? 'GBP' : 'INR';
    candidates.set(currency + Number(amount), { amount, currency });
  }
  for (const match of header.matchAll(/(₹|₨|\bINR|\bRs\.?|\$|€|£|\bUSD|\bGBP|\bEUR)\s*(\d[\dOo,]*(?:\.[\dOo]{1,2})?)(?![\w.,])/gi)) {
    if (!/(?:balance|cashback|reward|fee|discount)\s*[:\-]?\s*$/i.test(header.slice(0, match.index))) add(match[2].replace(/[Oo]/g, '0'), match[1]);
  }
  if (!candidates.size) {
    const payAgain = /\bpay again\b/i.test(text);
    for (const [i, line] of lines.entries()) {
      const labeled = line.match(/^(?:amount(?: paid| sent| received)?|total paid)\s*[:\-]?\s*([\d,.]+)$/i);
      if (labeled) { add(labeled[1]); continue; }
      const before = lines[i - 1] ?? '';
      if (/(?:account|bank|ending|mobile|phone|number|ref|id|[•*])\s*[:\-]?\s*$/i.test(before)) continue;
      const nearPayment = /^(?:amount|paid|sent|received|total paid)\s*:?$/i.test(before)
        || (payAgain && i === lines.length - 1 && /^(?:to|paid to)\b/im.test(header))
        || (/^(?:completed|successful|payment successful)$/i.test(lines[i + 1] ?? '') && /^(?:to|from)\b/im.test(header));
      if (!nearPayment) continue;
      // Latin OCR can drop ₹ or read it as a letter. Only correct a numeric line in the amount slot.
      const digits = line.replace(/^(?:[rztf?]|rs)\s*/i, '').replace(/[oO]/g, '0').replace(/[Il]/g, '1');
      if (/^\d[\d,]{0,8}(?:\.\d{1,2})?$/.test(digits) && !/^20\d\d$/.test(digits)) add(digits);
    }
  }
  return candidates.size === 1 ? [...candidates.values()][0] : { amount: '', currency: 'INR' };
}

export function parseReceipt(raw: string): Receipt {
  const text = raw.slice(0, 12000).replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/^ +| +$/gm, '');
  const status = /\b(failed|unsuccessful|declined|reversed|refunded|cancelled|canceled|not successful|not completed)\b/i.test(text) ? 'FAILED'
    : /\b(pending|processing|in progress|initiated|awaiting)\b/i.test(text) ? 'PENDING'
    : /\b(success(?:ful(?:ly)?)?|completed|paid to|money received|payment received|money sent)\b/i.test(text) ? 'SUCCESS' : 'UNKNOWN';
  const header = text.split(/\b(?:upi (?:ref|transaction)|transaction id|utr\b|bank account)/i)[0];
  const sent = /\b(paid to|sent to|you paid|you sent|debited from|money sent|pay again)\b/i.test(header);
  const received = /\b(received from|you received|credited to|money received|payment received)\b/i.test(header);
  const to = header.match(/^(?:(?:money |payment )?(?:paid |sent ))?to\b[ :\-]*\n? *([^\n]{2,70})/im);
  const from = header.match(/^(?:(?:money |payment )?received )?from\b[ :\-]*\n? *([^\n]{2,70})/im);
  const direction = sent && received ? undefined : sent ? 'SENT' : received ? 'RECEIVED'
    : to && !from ? 'SENT' : from && !to ? 'RECEIVED' : undefined;
  const name = (direction === 'RECEIVED' ? from : to)?.[1].trim() ?? '';
  const { amount, currency } = readAmount(text);
  const upi = text.match(/\b(?:UTR(?: number| no\.?)?|UP[I1l]\s+(?:transaction ID|ref(?:erence)?(?: no\.?| number| ID)?)|bank reference(?: number)?)\s*[:#-]?\s*([A-Z0-9-]{6,64})\b/i);
  const ref = upi ?? text.match(/\b(?:transaction ID|reference ID|txn ID)\s*[:#-]?\s*([A-Z0-9-]{6,64})\b/i);
  return {
    status, name: /[₹@$]|^\d/.test(name) ? '' : name, currency, amount, paymentDate: readDate(text), direction,
    paymentReference: ref && /\d/.test(ref[1]) ? ref[1] : '',
  };
}

export function paymentIssue(amount: string, currency: string) {
  if (!amount || Number(amount) <= 0) return 'Enter an amount greater than zero.';
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(amount)) return 'Use up to 13 digits and two decimal places.';
  if (!/^[A-Z]{3}$/.test(currency)) return 'Enter a three-letter currency code like INR.';
}

// Whitelist the fields sent to Owe. OCR text and local contact labels never leave the device.
export function paymentInput(r: Receipt, id: string, source: Source, confirmed: boolean): PaymentInput {
  if (r.status === 'FAILED' || r.status === 'PENDING') throw new Error('Only completed payments can be recorded.');
  if (!id) throw new Error('Choose a friend.');
  if (!r.direction) throw new Error('Choose “I sent” or “I received”.');
  const issue = paymentIssue(r.amount, r.currency);
  if (issue) throw new Error(issue);
  if (r.paymentDate && (!validDate(r.paymentDate) || r.paymentDate > new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10))) {
    throw new Error('Enter a valid payment date in YYYY-MM-DD format, up to today.');
  }
  const reference = r.paymentReference.replace(/[ -]/g, '').toUpperCase();
  if (reference && !/^[A-Z0-9]{6,64}$/.test(reference)) throw new Error('Check the payment reference or leave it blank.');
  if (r.status !== 'SUCCESS' && !confirmed) throw new Error('Confirm the payment succeeded before continuing.');
  return { otherUserId: id, direction: r.direction, amount: r.amount, currency: r.currency, importSource: source,
    paymentStatus: 'SUCCESS', paymentDate: r.paymentDate || undefined, paymentReference: reference || undefined };
}

export function chooseTarget(input: PaymentInput, option: Option): PaymentInput {
  return { ...input, requestId: option.requestId ?? undefined, loanId: option.loanId ?? undefined, incognito: option.incognito };
}

// Use the same rules for the explanation, button state and final submission.
export function reviewIssue(review: Preview, acknowledged: boolean) {
  switch (review.action) {
    case 'DUPLICATE': return 'Already recorded. Check Activity for the original payment.';
    case 'PENDING_REPAYMENT': return 'An earlier repayment is awaiting confirmation. Check Activity first.';
    case 'EXCESS': return 'This exceeds the balance. Check the amount or record the parts separately.';
    case 'SELECT_REQUEST': return 'Select the request this payment covers.';
    case 'SELECT_REPAYMENT': return 'Choose which balance this payment repays.';
  }
  if (!review.canSubmit || !review.previewId) return 'Check the payment details and try again.';
  if (review.possibleDuplicates.length && !acknowledged) return 'Confirm this is a different payment to avoid recording it twice.';
}

export function submission(input: PaymentInput, review: Preview, acknowledged: boolean) {
  const issue = reviewIssue(review, acknowledged);
  if (issue) throw new Error(issue);
  return { ...input, previewId: review.previewId, acknowledgeDuplicate: acknowledged };
}

// A receipt can use the account holder’s name or the user's local address-book label.
// Only a single, complete match is safe to prefill.
export function receiptFriends<T extends { userId: string; name: string }>(
  name: string, people: T[], aliases: Map<string, string | undefined>,
) {
  const normalize = (value = '') => value.trim().toLowerCase().replace(/[.\s-]+/g, '');
  const target = normalize(name);
  return target ? people.filter(p => [p.name, aliases.get(p.userId)].some(label => normalize(label) === target)) : [];
}

export function importLabels(review?: Preview) {
  const request = review?.options[0]?.requestId;
  switch (review?.action) {
    case 'LEND': return request
      ? { title: 'Borrow request', button: 'I’ve paid', success: 'Payment reported' }
      : { title: 'Lend money', button: 'Record loan', success: 'Loan recorded' };
    case 'BORROW': return request
      ? { title: 'Borrow request', button: 'I’ve received it', success: 'Receipt reported' }
      : { title: 'Borrowed money', button: 'Record borrowing', success: 'Borrowing recorded' };
    case 'REPAYMENT': return { title: 'Repayment', button: 'Record repayment', success: 'Repayment recorded' };
    case 'RECEIVED_REPAYMENT': return { title: 'Repayment received', button: 'Record repayment received', success: 'Repayment recorded' };
    default: return { title: 'Record payment', button: 'Record payment', success: 'Payment recorded' };
  }
}

// Cancel both the debounce timer and in-flight work. Some clients can still
// resolve after cancellation, so check the signal before publishing a result.
export function schedulePreview(
  load: (signal: AbortSignal) => Promise<Preview>,
  receive: (review: Preview) => void,
  fail: (error: unknown) => void,
  delay = 350,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(async () => {
    try {
      const result = await load(signal);
      if (!signal.aborted) receive(result);
    } catch (error) {
      if (!signal.aborted) fail(error);
    }
  }, delay);
  return () => { clearTimeout(timer); controller.abort(); };
}
