import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { C, Icon, money } from './owe';

type Action = { text: string; style?: 'cancel' | 'destructive'; onPress?: (value: string) => unknown };
type Dialog = { title: string; message?: string; actions: Action[]; limit?: number; currency?: string };
type Show = (title: string, message?: string, actions?: Action[], limit?: number, currency?: string) => void;

const DialogContext = createContext<Show>(() => {});
export const useDialog = () => useContext(DialogContext);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Dialog[]>([]);
  const show = useCallback<Show>((title, message, actions = [{ text: 'OK' }], limit, currency) => {
    Keyboard.dismiss();
    setQueue(previous => [...previous, { title, message, actions, limit, currency }]);
  }, []);
  const dismiss = () => setQueue(previous => previous.slice(1));
  return <DialogContext.Provider value={show}>
    {children}
    {queue.length > 0 && <Sheet dialog={queue[0]} dismiss={dismiss} />}
  </DialogContext.Provider>;
}

function Sheet({ dialog, dismiss }: { dialog: Dialog; dismiss: () => void }) {
  const { title, message, actions, limit, currency } = dialog;
  const [value, change] = useState('');
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const danger = actions.some(action => action.style === 'destructive');
  const success = title === 'Done';
  const invalid = limit !== undefined && (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0 || Number(value) > limit);
  return <Modal transparent statusBarTranslucent animationType={reduced ? 'none' : 'fade'} onRequestClose={dismiss}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.shade}>
      <Pressable accessibilityLabel="Dismiss" style={StyleSheet.absoluteFill} onPress={dismiss} />
      <Animated.View entering={reduced ? undefined : FadeInDown.duration(200)}
        style={[s.card, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
          <View style={s.bar} />
          <View style={[s.badge, { backgroundColor: danger ? C.paleRed : success ? C.lime : C.paleGreen }]}>
            <Icon name={danger ? 'close' : success ? 'check' : limit !== undefined ? 'record' : actions.length > 1 ? 'Connections' : 'bell'}
              color={danger ? C.red : C.ink} />
          </View>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
          {!!message && <Text style={s.body}>{message}</Text>}
          {limit !== undefined && currency && <>
            <TextInput accessibilityLabel="Amount repaid" autoFocus keyboardType="decimal-pad" value={value}
              placeholder="0.00" placeholderTextColor={C.muted} onChangeText={change} style={s.amount} />
            <Text style={{ color: invalid && value ? C.red : C.muted }}>Enter up to {money(limit, currency)} with at most two decimal places.</Text>
          </>}
          <View style={s.actions}>
            {actions.map(action => {
              const cancel = action.style === 'cancel';
              const disabled = invalid && !cancel;
              return <Pressable key={action.text} accessibilityRole="button" disabled={disabled}
                onPress={() => { dismiss(); action.onPress?.(value); }}
                style={({ pressed }) => [s.button, { backgroundColor: cancel ? C.white : danger ? C.red : C.lime,
                  opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }]}>
                <Text style={{ textAlign: 'center', fontWeight: '700', color: danger && !cancel ? C.white : C.ink }}>{action.text}</Text>
              </Pressable>;
            })}
          </View>
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  </Modal>;
}

const s = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(18,23,22,0.48)', justifyContent: 'flex-end' },
  card: { maxHeight: '90%', backgroundColor: C.paper, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 24, paddingTop: 12 },
  bar: { width: 38, height: 4, backgroundColor: C.line, borderRadius: 2, alignSelf: 'center' },
  badge: { alignSelf: 'flex-start', padding: 13, borderRadius: 18 },
  title: { fontWeight: '800', color: C.ink, fontSize: 25, letterSpacing: -0.7 },
  body: { color: C.muted, fontSize: 16, lineHeight: 23 },
  amount: { backgroundColor: C.white, padding: 16, fontSize: 26, color: C.ink, borderRadius: 16 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  button: { flex: 1, minHeight: 52, padding: 12, borderRadius: 18, justifyContent: 'center' },
});
