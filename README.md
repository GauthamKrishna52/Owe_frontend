# Microloan mobile app

React Native app built with Expo and TypeScript for the Microloan Spring Boot API.

## Run during development

1. Start the backend on port `8080`.
2. Install Android Studio and its Android SDK, then connect an Android phone with USB debugging enabled (or start an Android emulator).
3. Set the API URL for the device you are using:

   - Localhost (web/desktop): `EXPO_PUBLIC_API_URL=http://localhost:8080`
   - Android emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:8080`
   - Android phone over the same Wi-Fi: `EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:8080`
   - Android phone through USB port forwarding: `EXPO_PUBLIC_API_URL=http://127.0.0.1:8080`

   Put the selected value in a `.env` file in this folder. For USB, run `adb reverse tcp:8080 tcp:8080` while the phone is connected. The backend can then stay bound to localhost.

4. Run `npx expo start`. For an emulator, press `a` in the Expo terminal. For a phone, open the app in Expo Go while the phone and computer are connected to the same development network.

## Build and install an Android APK over USB

After Android Studio, the Android SDK, and `adb` are installed:

```bash
# Set EXPO_PUBLIC_API_URL in .env to http://127.0.0.1:8080 first.
adb reverse tcp:8080 tcp:8080
npx expo prebuild --platform android
cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Keep USB debugging enabled and the `adb reverse` mapping active when testing the APK against a backend running on the computer. For a phone on Wi-Fi, set the URL to the computer's LAN IP instead. Android blocks plain HTTP outside development unless the app explicitly permits it; this app currently permits HTTP for local testing. Use HTTPS and a production API URL before distributing the app.

## Backend behavior in the app

- Sign in and account creation use `/api/auth`; the access token is stored with Expo SecureStore.
- The Home screen reads the saved balance snapshot from `/api/balances`. Settlement suggestions come from the backend and show only payments involving the current user.
- Connection search uses names; the backend's search response does not include email addresses, so sending a connection request asks for the account email separately.
- Money requests, offline payment records, confirmation, disputes, connection changes, history, and profile edits call their existing backend routes.
- Only confirmed shared transactions affect displayed balances. Incognito entries are labeled as private.

## API URL configuration

The app uses `EXPO_PUBLIC_API_URL` at bundle time. If unset, it defaults to `http://localhost:8080`. For Android emulators and phones, set the device-specific URL above. Do not place backend signing keys or payment-provider secrets in this mobile app.
