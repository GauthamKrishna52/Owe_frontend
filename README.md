# Owe mobile app

React Native app built with Expo and TypeScript for the Microloan Spring Boot API.

[Six screen previews](docs/owe-screens.png) · [Home](docs/owe-home-preview.png) · [Balance card states](docs/owe-balance-states.png) · [Account and payment cards](docs/owe-cards.png)

These layout previews use sample data and approximate system fonts.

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
- Connection requests use the selected account ID. In People, expand a friend to borrow, record a loan, view their history or remove the connection.
- Tap a recent transaction or an activity notification to see the payment details. Activity groups records by date and can search names, notes, currencies and amounts. Clear the friend filter to see everyone again.
- Money requests, offline payment records, confirmation, disputes, connection changes, history, and profile edits call their existing backend routes.
- Confirmed shared transactions can offset each other. Private loans contribute to your balance but stay separate from group offsets.
- Swipe right to report the full suggested amount or tap to enter a partial amount. Shared payments use `POST /api/transactions/settlements` and require one confirmation even across multiple loans or friends. Private repayments stay linked to their original loan. The server reserves pending reports and updates balances on confirmation. Deploy the updated API before distributing this client.
- **Your turn** in Activity shows the same payment decisions as the opening review sheet. **Later** keeps the actions available on Home. Handled prompts are hidden and marked read using the existing notifications API. Unrelated updates stay visible.

## Optional update reminders

The installed version comes from Expo's `version` in `app.json`. For each Android release, increment `android.versionCode`, update the version in the app and package files, and run `npx expo prebuild --platform android` before building from an existing generated Android directory. Check the generated version name and code before sharing the APK.

By default Owe checks the latest published stable GitHub Release for `GauthamKrishna52/Owe_frontend`. Publish a public release tagged like `v1.2.0` with the signed APK attached. A commit or tag by itself does not trigger an update. A private repository needs an alternative public feed.

For a separate distribution channel, set `EXPO_PUBLIC_RELEASE_URL` at build time to a public HTTPS endpoint returning JSON like this.

```json
{ "version": "1.2.0", "url": "https://example.org/owe/download" }
```

Only advertise a version after its download page is available. The banner is optional and appears at most once every seven days per newer version on a device. The update link remains available on Profile. Failed checks leave the app usable. APKs built before this feature need a manual upgrade first.

## Frontend checks

Run `npm test`, `npx tsc --noEmit` and `npx expo lint` from the frontend directory.

## API URL configuration

The app uses `EXPO_PUBLIC_API_URL` at bundle time. If unset, it defaults to `http://localhost:8080`. For Android emulators and phones, set the device-specific URL above. Do not place backend signing keys or payment-provider secrets in this mobile app.
