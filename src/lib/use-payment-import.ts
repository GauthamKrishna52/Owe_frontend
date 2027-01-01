import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type Transaction } from './api';
import { chooseTarget, paymentInput, reviewIssue, schedulePreview, submission, type Option, type PaymentInput, type Preview, type Receipt } from './receipt';
import type { Scan } from './use-receipt';

export type ImportContext = {
  scan: Scan;
  token: string;
  history: Transaction[];
  refresh: () => void;
  findFriends: () => void;
};

type Draft = {
  direction?: Receipt['direction'];
  paymentDate: string;
  paymentReference: string;
  confirmed: boolean;
  privateLoan?: boolean;
  target?: Option;
};
type Check = { input: PaymentInput; review?: Preview; error?: string };

export function usePaymentImport(context: ImportContext | undefined, personId: string | undefined, amount: string, currency: string) {
  const receipt = context?.scan.receipt;
  const source = context?.scan.source;
  const token = context?.token;
  const [draft, setDraft] = useState<Draft>(() => ({
    direction: receipt?.direction, paymentDate: receipt?.paymentDate ?? '',
    paymentReference: receipt?.paymentReference ?? '', confirmed: false,
  }));
  const [check, setCheck] = useState<Check>();
  const [acknowledged, acknowledge] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const lock = useRef(false);

  // Each edit creates a new input, even when the user changes a value back.
  // A late response must never enable submission for a different draft.
  const { input, validation } = useMemo(() => {
    if (!receipt || !source || !personId) return {};
    try {
      const base = paymentInput({ ...receipt, ...draft, amount, currency }, personId, source, draft.confirmed);
      return { input: draft.target ? chooseTarget(base, draft.target) : { ...base, incognito: draft.privateLoan } };
    } catch (error) {
      return { validation: error instanceof Error ? error.message : 'Check your payment details.' };
    }
  }, [receipt, source, personId, draft, amount, currency]);

  useEffect(() => {
    if (!input || !token) return;
    return schedulePreview(
      signal => api.previewImport(token, input, signal),
      review => setCheck({ input, review }),
      error => {
        const status = (error as { status?: number })?.status;
        setCheck({ input, error: status === 409 ? 'This choice has changed. Check again to see available options.'
          : status === 403 || status === 404 ? 'Check that you’re still connected with this friend.'
          : 'Couldn’t check this payment. Check your connection and try again.' });
      },
    );
  }, [input, token]);

  const current = input && check?.input === input ? check : undefined;
  const review = current?.review;
  const checking = !!input && !current;
  const issue = validation ?? current?.error ?? (review ? reviewIssue(review, acknowledged) : undefined);
  const ready = !!review && !issue;
  function edit(patch: Partial<Draft> = {}) {
    if (lock.current) return;
    setDraft(old => ({
      ...old,
      target: undefined,
      privateLoan: patch.direction || patch.target ? undefined : old.privateLoan,
      ...patch,
    }));
    acknowledge(false);
    setFailure('');
  }

  async function submit() {
    if (!context || !input || !review || !ready || lock.current) return false;
    lock.current = true;
    setSaving(true);
    try {
      await api.submitImport(context.token, submission(input, review, acknowledged));
      context.refresh();
      return true;
    } catch (error) {
      const conflict = (error as { status?: number }).status === 409;
      setFailure(conflict ? 'Payment details changed. Check the updated result before saving again.'
        : 'Couldn’t verify the save. Check Activity before trying again.');
      acknowledge(false);
      setDraft(old => ({ ...old, target: undefined }));
      context.refresh();
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return { draft, edit, review, validation, checking, issue, error: current?.error, failure,
    acknowledged, acknowledge, saving, ready, submit };
}
