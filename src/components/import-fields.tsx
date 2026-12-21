import { useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { ImportContext, usePaymentImport } from '@/lib/use-payment-import';
import { FormInput } from './form-scroll';
import { C, Icon, money } from './owe';

type ImportState = ReturnType<typeof usePaymentImport>;

function Toggle({ label, value, change }: { label: string; value: boolean; change: (v: boolean) => void }) {
  return <View style={s.row}>
    <Text style={[s.bold, s.flex]}>{label}</Text>
    <Switch accessibilityLabel={label} value={value} onValueChange={change} trackColor={{ true: C.green }} />
  </View>;
}

export function ImportFields({ context, state, amount, currency, setCurrency }: {
  context: ImportContext; state: ImportState; amount: string; currency: string; setCurrency: (v: string) => void;
}) {
  const { draft, edit, review, validation } = state;
  const [expanded, expand] = useState(false);
  const first = review?.options[0];
  const invalidDetails = !!validation?.match(/date|reference|currency/i);
  const details = expanded || invalidDetails;
  const summary = [currency, draft.paymentDate, draft.paymentReference && 'Ref …' + draft.paymentReference.slice(-4)].filter(Boolean).join(' · ');
  const describe = (id: string | null) => {
    const tx = context.history.find(t => t.id === id);
    return tx ? [new Date(tx.createdAt).toLocaleString('en-IN'), tx.note].filter(Boolean).join(' · ') : id?.slice(0, 8);
  };
  return <>
    <View style={s.segment}>
      {(['SENT', 'RECEIVED'] as const).map(direction =>
        <Pressable key={direction} accessibilityRole="radio" accessibilityState={{ checked: draft.direction === direction }}
          style={[s.choice, draft.direction === direction && s.active]}
          onPress={() => { if (draft.direction !== direction) edit({ direction }); }}>
          <Icon name={direction === 'SENT' ? 'record' : 'request'} size={17} />
          <Text style={s.bold}>{direction === 'SENT' ? 'I sent' : 'I received'}</Text>
        </Pressable>)}
    </View>
    <View style={s.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} accessibilityLabel="Edit receipt details"
        style={s.row} onPress={() => { Keyboard.dismiss(); expand(!details); }}>
        <Icon name="receipt" color={C.green} size={19} />
        <Text style={[s.flex, s.body]}>{summary || 'Receipt details'}</Text>
        <Icon name={details ? 'up' : 'down'} size={18} color={C.muted} />
      </Pressable>
      {details && <>
        <View style={s.row}>
          <View style={{ width: 86, gap: 6 }}>
            <Text style={s.body}>Currency</Text>
            <FormInput accessibilityLabel="Currency" value={currency} onChangeText={v => setCurrency(v.toUpperCase().replace(/[^A-Z]/g, ''))}
              autoCapitalize="characters" maxLength={3} style={s.field} />
          </View>
          <View style={[s.flex, { gap: 6 }]}>
            <Text style={s.body}>Payment date</Text>
            <FormInput accessibilityLabel="Payment date" value={draft.paymentDate} placeholder="YYYY-MM-DD"
              maxLength={10} onChangeText={paymentDate => edit({ paymentDate })} style={s.field} />
          </View>
        </View>
        <Text style={s.body}>UTR or transaction ID</Text>
        <FormInput accessibilityLabel="UTR or transaction ID" value={draft.paymentReference} maxLength={100} autoCorrect={false}
          placeholder="Optional" onChangeText={paymentReference => edit({ paymentReference })} style={s.field} />
      </>}
    </View>
    {context.scan.receipt.status === 'UNKNOWN' &&
      <Toggle label="I checked that this payment succeeded" value={draft.confirmed} change={confirmed => edit({ confirmed })} />}
    {!!validation && (draft.confirmed || !validation.startsWith('Confirm')) && <Text style={s.body}>{validation}</Text>}
    {state.checking && <View style={s.row}><ActivityIndicator size="small" color={C.green} /><Text style={s.body}>Checking your balance…</Text></View>}
    {!!state.failure && <Text accessibilityRole="alert" style={s.error}>{state.failure}</Text>}
    {!!state.error && <View style={s.card}>
      <Text accessibilityRole="alert" style={s.error}>{state.error}</Text>
      <Pressable accessibilityRole="button" onPress={() => edit()} style={s.row}><Text style={s.link}>Check again</Text></Pressable>
    </View>}
    {review && <>
      {review.action === 'DUPLICATE' && <Text style={s.error}>This reference is already recorded. Check Activity for the original payment.</Text>}
      {review.action === 'PENDING_REPAYMENT' && <Text style={s.body}>An earlier repayment is awaiting confirmation. Check Activity before recording another.</Text>}
      {review.action === 'EXCESS' && first && <Text style={s.error}>The balance is {money(first.limit!, currency)}. This payment is {money(first.excess, currency)} over it. Check the amount or record the parts separately.</Text>}
      {(review.action === 'SELECT_REQUEST' || review.action === 'SELECT_REPAYMENT') && <View style={s.card}>
        <Text style={s.bold}>{review.action === 'SELECT_REQUEST' ? 'Which request did this cover?' : 'Which balance did this repay?'}</Text>
        {review.options.map((option, index) =>
          <Pressable accessibilityRole="button" key={option.requestId ?? option.loanId ?? index} style={s.row} onPress={() => edit({ target: option })}>
            <View style={s.flex}>
              <Text style={s.bold}>{option.incognito ? 'Private' : 'Shared'} · {money(option.limit!, currency)}</Text>
              <Text style={s.body}>{describe(option.requestId ?? option.loanId) ?? 'Shared balance'}</Text>
            </View>
            <Icon name="right" size={18} />
          </Pressable>)}
      </View>}
      {!!draft.target && <Pressable accessibilityRole="button" style={s.row} onPress={() => edit()}>
        <Text style={s.link}>{draft.target.requestId ? 'Change request' : 'Change balance'}</Text>
      </Pressable>}
      {review.canSubmit && first && <>
        {first.requestId ? <Text style={s.body}>Applies to the {first.incognito ? 'private' : 'existing'} request · {describe(first.requestId)}</Text>
          : first.limit != null ? <Text style={s.body}>{first.incognito ? 'Private' : 'Shared'} balance after confirmation · {money(Math.max(0, first.limit - Number(amount)), currency)}</Text>
          : <Toggle label="Private record" value={first.incognito} change={value => edit({ privateLoan: value || undefined })} />}
        {!!review.possibleDuplicates.length && <View style={s.card}>
          <Text style={s.error}>Similar payment found</Text>
          {review.possibleDuplicates.map(id => <Text key={id} style={s.body}>{describe(id)}</Text>)}
          <Toggle label="This is a different payment" value={state.acknowledged} change={state.acknowledge} />
        </View>}
      </>}
    </>}
  </>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  flex: { flex: 1, minWidth: 0 },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 18, backgroundColor: C.white },
  choice: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 15 },
  active: { backgroundColor: C.paleGreen },
  bold: { color: C.ink, fontSize: 15, fontWeight: '700' },
  body: { color: C.muted, fontSize: 14, lineHeight: 20 },
  error: { color: C.red, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  link: { color: C.green, fontSize: 15, fontWeight: '700' },
  card: { backgroundColor: C.white, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 8, gap: 10 },
  field: { minHeight: 48, paddingHorizontal: 12, borderRadius: 13, backgroundColor: C.paper, fontSize: 16, color: C.ink },
});
