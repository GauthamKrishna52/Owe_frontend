import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { parseReceipt, type Receipt, type Source } from './receipt';

const scanner = requireOptionalNativeModule<{
  take?: () => { text: string; source: Source } | null;
  pick: () => Promise<string | null | void>;
}>('OweReceipts');

export type Scan = { receipt: Receipt; source: Source; readable: boolean };

function scan(text: string, source: Source): Scan {
  return { receipt: parseReceipt(text), source, readable: !!text.trim() };
}

export function useReceipt(enabled: boolean) {
  const [pending, setPending] = useState<Scan>();
  const [picking, setPicking] = useState(false);
  const close = useCallback(() => setPending(undefined), []);
  useEffect(() => {
    if (!enabled || pending || !scanner?.take) return;
    const receive = () => {
      const result = scanner.take?.();
      if (result) setPending(scan(result.text, result.source));
    };
    receive();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') receive();
    });
    return () => sub.remove();
  }, [enabled, pending]);

  async function pick() {
    if (!enabled || !scanner || picking) return;
    setPicking(true);
    try {
      const result = await scanner.pick();
      if (typeof result === 'string') setPending(scan(result, 'SCREENSHOT'));
    } catch {
      setPending(scan('', 'SCREENSHOT'));
    } finally { setPicking(false); }
  }

  return { pending, close, pick, picking, available: !!scanner };
}
