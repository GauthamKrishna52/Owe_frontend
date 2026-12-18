import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing, interpolateColor, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { completesSwipe, swipeProgress, type Repayment, type Suggestion } from '@/lib/workflow';
import { useDialog } from './dialogs';
import { C, Icon, money } from './owe';

type Props = {
  row: Suggestion; currency: string; userId: string; busy: boolean;
  record: (payment: Repayment, amount: string) => Promise<boolean>;
};

export function Settlement({ row: { payment, amount, repayment }, currency, userId, busy, record }: Props) {
  const dialog = useDialog();
  const sending = payment.fromUserId === userId;
  const name = sending ? payment.toName : payment.fromName;
  const total = money(amount, currency);
  const direction = (sending ? 'You owe' : 'Owes you') + (payment.privatePayment ? ' · Private' : '');
  const label = `You owe ${name} ${total}${payment.privatePayment ? ', private' : ''}`;
  if (!repayment) {
    const content = <>
      <View style={[s.icon, { backgroundColor: sending ? C.paleBlue : C.paleGreen }]}>
        <Icon name={sending ? 'record' : 'request'} color={sending ? C.blue : C.green} size={19} />
      </View>
      <View style={s.person}>
        <Text numberOfLines={1} style={s.name}>{name}</Text>
        <Text style={s.hint}>{direction}{sending ? ' · View only' : ''}</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.total, !sending && { color: C.green }]}>{total}</Text>
    </>;
    if (!sending) return <View style={s.row}>{content}</View>;
    return <Pressable style={s.row} disabled={busy} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint="See why this payment is view only"
      onPress={() => dialog('Suggested payment', `This older private payment with ${name} has no linked loan and can only be viewed.`)}>
      {content}
    </Pressable>;
  }

  const details = () => {
    dialog('Record repayment', `How much have you already paid to ${name}? They’ll confirm receipt.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Record', onPress: value => record(repayment, value) },
    ], repayment.limit, currency);
  };

  return <SwipePayment {...{ repayment, busy, record, name, total, direction, label, details }} />;
}

type SwipeProps = Pick<Props, 'busy' | 'record'> & {
  repayment: Repayment; name: string; total: string; direction: string; label: string; details: () => void;
};

function SwipePayment({ repayment, busy, record, name, total, direction, label, details }: SwipeProps) {
  const [recording, setRecording] = useState(false);
  const reduced = useReducedMotion();
  const width = useSharedValue(0);
  const progress = useSharedValue(0);
  const ready = useSharedValue(false);

  const reset = () => {
    'worklet';
    ready.value = false;
    progress.value = reduced ? 0 : withTiming(0, { duration: 190, easing: Easing.out(Easing.cubic) });
  };

  const submit = async () => {
    if (busy || recording) return;
    setRecording(true);
    try {
      await record(repayment, repayment.limit.toFixed(2));
    } finally {
      // A successful refresh usually removes this row. Restore it if it remains.
      setRecording(false);
      reset();
    }
  };

  const pan = usePanGesture({
    enabled: !busy && !recording,
    maxPointers: 1,
    activeOffsetX: 10,
    failOffsetX: -10,
    failOffsetY: [-9, 9],
    onUpdate: e => {
      'worklet';
      const travel = Math.round(width.value * 0.7);
      progress.value = swipeProgress(e.translationX, travel);
      ready.value = completesSwipe(e.translationX, e.translationY, travel);
    },
    onDeactivate: e => {
      'worklet';
      if (e.canceled || !completesSwipe(e.translationX, e.translationY, Math.round(width.value * 0.7))) {
        reset();
        return;
      }
      progress.value = 1;
      ready.value = true;
      scheduleOnRN(submit);
    },
  });

  // Move the background instead of pushing the recipient and amount off screen.
  const fill = useAnimatedStyle(() => ({
    opacity: progress.value > 0 ? 1 : 0,
    transform: [{ translateX: (progress.value - 1) * width.value }],
  }));
  const badge = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 0.65, 1], [C.paleBlue, C.white, C.lime]),
  }));
  const reveal = useDerivedValue(() => withTiming(ready.value ? 1 : 0, { duration: reduced ? 0 : 90 }));
  const arrow = useAnimatedStyle(() => ({
    opacity: 1 - reveal.value,
    transform: [{ rotate: `${reduced ? 0 : progress.value * 45}deg` }],
  }));
  const cue = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const hint = useAnimatedStyle(() => ({ opacity: 1 - reveal.value }));

  return <GestureDetector gesture={pan} touchAction="pan-y">
    <Pressable onPress={details} accessibilityRole="button" disabled={busy || recording}
      onLayout={e => { width.value = e.nativeEvent.layout.width; }}
      accessibilityLabel={label} accessibilityHint={`Tap to enter a repayment or swipe right to record ${total}`}
      style={({ pressed }) => [s.row, pressed && !busy && s.pressed]}>
      <Animated.View pointerEvents="none" style={[s.fill, fill]} />
      <Animated.View style={[s.icon, badge]}>
        <Animated.View style={arrow}><Icon name="record" color={C.blue} size={19} /></Animated.View>
        <Animated.View style={[s.overlay, cue]}><Icon name="check" color={C.ink} size={20} /></Animated.View>
      </Animated.View>
      <View style={s.person}>
        <Text numberOfLines={1} style={s.name}>{name}</Text>
        <View>
          <Animated.Text numberOfLines={1} style={[s.hint, hint]}>{direction}</Animated.Text>
          <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={[s.hint, s.cue, cue]}>
            {recording ? 'Recording…' : 'Release to record'}
          </Animated.Text>
        </View>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={s.total}>{total}</Text>
    </Pressable>
  </GestureDetector>;
}

const s = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, backgroundColor: C.paleGreen },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  cue: { ...StyleSheet.absoluteFill, color: C.green, fontWeight: '600' },
  row: { overflow: 'hidden', minHeight: 64, paddingVertical: 11, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: C.white },
  pressed: { backgroundColor: '#F1F7ED' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  person: { flex: 1, gap: 2 },
  hint: { color: C.muted, fontSize: 12, lineHeight: 16 },
  name: { maxWidth: '100%', fontSize: 15, fontWeight: '600', letterSpacing: -0.2, color: C.ink },
  total: { maxWidth: '48%', fontSize: 17, fontWeight: '700', letterSpacing: -0.4, color: C.ink, fontVariant: ['tabular-nums'] },
});
