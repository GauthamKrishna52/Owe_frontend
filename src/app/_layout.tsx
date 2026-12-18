import { isRunningInExpoGo } from 'expo';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';

// Keep the native logo still until the first screen is ready.
if (!isRunningInExpoGo()) SplashScreen.setOptions({ duration: 0, fade: false });

export default function RootLayout() {
  return <GestureHandlerRootView>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false }} />
  </GestureHandlerRootView>;
}
