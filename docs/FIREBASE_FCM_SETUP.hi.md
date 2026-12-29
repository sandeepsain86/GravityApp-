# Firebase FCM — Local Secure Setup

**Project ID:** `gravity-hub-6686`  
**Secrets:** chat mein share nahi karne hain. Service account JSON और private key local secure folder में रखें।

## 1. Firebase Console

1. Firebase Console में project `gravity-hub-6686` खोलें।
2. Project settings → Your apps।
3. Android app जोड़ें:
   - Partner: `com.energyhub.partner`
   - Customer/Service Admin: `com.gravityhub.serviceadmin`
4. दोनों apps register करने के बाद `google-services.json` download करें।
5. Downloaded file को दोनों local paths पर copy करें:
   - `energy_hub_app/android/app/google-services.json`
   - `service_admin_app/android/app/google-services.json`
6. यह file Git ignore है। इसे commit/share नहीं करें।

## 2. Backend service account

1. Firebase Console → Project settings → Service accounts।
2. Generate new private key।
3. JSON file को secure local folder में रखें, उदाहरण:
   `C:\secure\gravity-hub-firebase-admin.json`
4. Chat mein JSON/private key paste नहीं करें।
5. Current PowerShell में:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS='C:\secure\gravity-hub-firebase-admin.json'
$env:FIREBASE_PROJECT_ID='gravity-hub-6686'
```

6. Production/Render में secret file mount करके same env set करें:

```text
GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/gravity-hub-firebase-admin.json
FIREBASE_PROJECT_ID=gravity-hub-6686
```

## 3. Android build

Current source में:

- `@react-native-firebase/app`
- `@react-native-firebase/messaging`
- `@notifee/react-native`
- Google Services Gradle plugin
- Android 13 notification permission

Google services file absent होने पर build अभी भी compile हो सकता है, पर FCM configuration absent रहेगी। File place करने के बाद rebuild करें:

```powershell
cd E:\gravityhub\energy_hub_app\android
.\gradlew.bat :app:assembleRelease

cd E:\gravityhub\service_admin_app\android
.\gradlew.bat :app:assembleRelease
```

## 4. Backend endpoint और token

Apps login होने के बाद FCM token automatically:

- Partner: `POST /api/v1/marketplace/device-token`
- Customer: `POST /api/notifications/device-token`

पर register करती हैं। Token refresh पर फिर register होता है।

## 5. Notification behavior

- Foreground: Notifee local system-style notification।
- Background: Firebase FCM notification।
- App killed: Firebase FCM notification।
- Notification tap:
  - Partner → `JobMessages`
  - Customer → `JobTracking` with chat open

## 6. Test sequence

1. Backend credentials env set करके backend start करें।
2. Partner app और Customer app दोनों fresh install करें।
3. Login करें।
4. Customer से partner को message भेजें।
5. Partner app:
   - foreground notification
   - background notification
   - killed-state notification
   - tap → direct JobMessages
6. Partner से customer को message भेजें।
7. Customer app:
   - foreground notification
   - background notification
   - killed-state notification
   - tap → direct chat open
8. Android 13/14 permission allow करें।

## 7. Current blocker

Service account JSON और `google-services.json` local files अभी repository में नहीं हैं। इनके बिना background/killed FCM notification live verify नहीं हो सकती। Credentials chat में नहीं भेजनी हैं।
