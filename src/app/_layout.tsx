import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [opening, setOpening] = useState(true);
  const [progress] = useState(() => new Animated.Value(0));
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();

  useEffect(() => {
    let alive = true;
    let animation: Animated.CompositeAnimation | undefined;
    void SplashScreen.hideAsync().then(() => {
      if (!alive) return;
      animation = Animated.sequence([
        Animated.delay(reduceMotion ? 0 : 180),
        Animated.timing(progress, {
          toValue: 1, duration: reduceMotion ? 0 : 550,
          easing: Easing.out(Easing.cubic), useNativeDriver: true,
        }),
      ]);
      animation.start(({ finished }) => { if (alive && finished) setOpening(false); });
    }).catch(() => setOpening(false));
    return () => { alive = false; animation?.stop(); };
  }, [progress, reduceMotion]);

  return <View style={{ flex: 1 }}>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false }} />
    {opening && <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: '#ADFA60', alignItems: 'center', justifyContent: 'center',
        opacity: progress.interpolate({ inputRange: [0, 0.65, 1], outputRange: [1, 1, 0] }) }]}>
      <Animated.View style={{ transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }}>
        <Image source={require('../../assets/branding/splash-icon.png')}
          style={{ width: Math.min(width * 0.65, 240), height: Math.min(width * 0.65, 240) }} resizeMode="contain" />
      </Animated.View>
    </Animated.View>}
  </View>;
}
