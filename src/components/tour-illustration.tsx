import type { ReactNode } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import type { TourStep } from '@/lib/tutorial';
import { C, Icon } from './owe';
import { SummaryCard } from './summary-card';

// The ink follows the size of the example control, including on narrow screens.
function Mark({ children }: { children: ReactNode }) {
  return <View style={s.mark}>
    {children}
    <View style={s.ink} />
    <View style={[s.ink, s.second]} />
    {[-55, -20, 15].map((angle, i) => <View key={angle} style={[s.ray, {
      top: -11 + i * 7, right: 5 - i * 6, transform: [{ rotate: angle + 'deg' }],
    }]} />)}
  </View>;
}

function Receipt({ completed = false }: { completed?: boolean }) {
  return <View style={s.center}>
    <Text maxFontSizeMultiplier={1.2} style={s.label}>To Maya</Text>
    <Text maxFontSizeMultiplier={1.2} style={s.amount}>₹500</Text>
    {completed && <View style={s.line}>
      <View style={s.check}><Icon name="check" color={C.white} size={14} /></View>
      <Text maxFontSizeMultiplier={1.2} style={s.label}>Completed</Text>
    </View>}
  </View>;
}

function ShareSheet() {
  return <View style={s.sheet}>
    <View style={s.handle} />
    <View style={s.line}>
      <View style={s.thumbnail}><Icon name="receipt" size={21} /></View>
      <Text maxFontSizeMultiplier={1.2} style={s.label}>Share screenshot</Text>
    </View>
    <View style={s.apps}>
      <View style={s.other}><Icon name="Connections" color={C.muted} /></View>
      <Mark>
        <Image source={require('../../assets/branding/icon.png')} style={s.appIcon} />
        <Text maxFontSizeMultiplier={1.2} style={s.label}>Owe</Text>
      </Mark>
      <View style={s.other}><Icon name="share" color={C.muted} /></View>
    </View>
  </View>;
}

function LoanExample({ borrow }: { borrow: boolean }) {
  return <>
    <View style={s.choices}>
      {[true, false].map(request => {
        const action = <View style={[s.action, { backgroundColor: request ? C.lime : C.lavender }]}>
          <Icon name={request ? 'request' : 'record'} size={16} />
          <Text maxFontSizeMultiplier={1.15} style={s.label}>{request ? 'Borrow' : 'Lend'}</Text>
        </View>;
        return <View key={String(request)} style={s.choice}>
          {request === borrow ? <Mark>{action}</Mark> : action}
        </View>;
      })}
    </View>
    <SummaryCard tone={borrow ? 'mint' : 'lavender'} style={s.loan}>
      <Text maxFontSizeMultiplier={1.2} style={s.label}>{borrow ? 'From Maya' : 'To Maya'}</Text>
      <Text maxFontSizeMultiplier={1.2} style={s.amount}>₹500</Text>
    </SummaryCard>
    <View style={[s.action, { backgroundColor: borrow ? C.lime : C.lavender }]}>
      <Text maxFontSizeMultiplier={1.2} style={s.label}>{borrow ? 'Ask to borrow' : 'Record loan'}</Text>
    </View>
  </>;
}

// All controls here are illustrations. No real payment, photo or contact is used.
export function TourIllustration({ step }: { step: TourStep }) {
  const android = Platform.OS === 'android';
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={s.device}>
    <View style={s.speaker} />
    {step === 'lend' || step === 'borrow' ? <LoanExample borrow={step === 'borrow'} /> :
      step === 'share' ? <>
        <Receipt completed />
        <Mark>
          <View style={s.action}>
            <Icon name={android ? 'share' : 'receipt'} size={18} />
            <Text maxFontSizeMultiplier={1.2} style={s.label}>{android ? 'Share' : 'Screenshot'}</Text>
          </View>
        </Mark>
      </> : step === 'chooseOwe' ? android ? <ShareSheet /> : <>
        <Image source={require('../../assets/branding/icon.png')} style={s.appIcon} />
        <Mark><View style={s.action}>
          <Icon name="receipt" color={C.green} size={18} />
          <Text style={s.label} maxFontSizeMultiplier={1.15}>Import payment screenshot</Text>
        </View></Mark>
      </> : <>
        <SummaryCard tone="lavender" style={s.loan}><Receipt /></SummaryCard>
        <View style={s.line}>
          <Icon name="record" size={16} color={C.green} />
          <Text style={s.label} maxFontSizeMultiplier={1.2}>I sent</Text>
        </View>
        <Mark><View style={[s.action, { backgroundColor: C.lavender }]}>
          <Text style={s.label} maxFontSizeMultiplier={1.2}>Record loan</Text>
        </View></Mark>
      </>}
  </View>;
}

const s = StyleSheet.create({
  device: { width: '100%', maxWidth: 296, minHeight: 282, alignSelf: 'center', alignItems: 'center',
    justifyContent: 'space-evenly', backgroundColor: C.paper, paddingHorizontal: 14, paddingTop: 10,
    paddingBottom: 22, borderRadius: 36, borderWidth: 5, borderColor: '#31463C', gap: 18 },
  speaker: { backgroundColor: C.deep, width: 48, height: 5, borderRadius: 4 },
  center: { alignItems: 'center', gap: 8 },
  label: { fontSize: 14, color: C.ink, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  amount: { fontWeight: '800', color: C.ink, fontSize: 36, letterSpacing: -1 },
  check: { borderRadius: 12, padding: 3, backgroundColor: C.green },
  line: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  choices: { alignSelf: 'stretch', flexDirection: 'row', gap: 12 },
  choice: { flex: 1, justifyContent: 'center' },
  action: { paddingVertical: 12, paddingHorizontal: 12, backgroundColor: C.paleGreen, borderRadius: 22,
    flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' },
  loan: { width: '100%', padding: 13, gap: 4, alignItems: 'center' },
  sheet: { width: '100%', backgroundColor: C.white, padding: 16, borderRadius: 24, gap: 20, alignItems: 'center' },
  handle: { width: 38, height: 4, backgroundColor: C.line, borderRadius: 4 },
  thumbnail: { backgroundColor: C.lavender, padding: 8, borderRadius: 10 },
  apps: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  other: { backgroundColor: C.paper, padding: 9, borderRadius: 24 },
  appIcon: { width: 46, height: 46, borderRadius: 13 },
  mark: { alignItems: 'center', gap: 4, maxWidth: '100%' },
  ink: { position: 'absolute', left: -7, right: -7, top: -6, bottom: -6,
    borderColor: C.green, borderWidth: 2.3, borderRadius: 60, transform: [{ rotate: '-5deg' }] },
  second: { top: -4, left: -5, borderWidth: 1, borderBottomColor: 'transparent', transform: [{ rotate: '3deg' }] },
  ray: { position: 'absolute', width: 10, height: 2.5, backgroundColor: C.green, borderRadius: 3 },
});
