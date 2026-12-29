# Timetable Studio — Android App Setup & Release Guide

## 1. Original Backup
Your original website before the Android conversion is safely preserved on:
- Git branch: `backup/pre-android`
- Git tag: `backup-pre-android`

To compare or restore at any time:
```powershell
git checkout backup/pre-android
```

---

## 2. Backend Setup (Supabase — Real Auth, Database & Storage)

1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor → New Query**, paste the full contents of **`supabase/schema.sql`**, and click **Run**.
   This sets up:
   - `profiles` table (with Row Level Security)
   - `timetables` table (user-specific saved timetables with RLS)
   - `notifications` table (with RLS)
   - `avatars` public Storage bucket (owner-only upload/delete)
   - `handle_new_user()` trigger & `delete_my_account()` self-service RPC
3. Go to **Authentication → URL Configuration**:
   - **Site URL**: `https://timetable-studio-one.vercel.app`
   - **Redirect URLs**: Add both:
     - `https://timetable-studio-one.vercel.app/`
     - `com.timetablestudio.app://auth/callback`
4. *(Optional)* **Google Sign-In**:
   - Go to **Authentication → Providers → Google**, enable it, and add your Google Cloud OAuth Client ID & Secret.
5. Copy **Project URL** and **Publishable / Anon Key** from **Project Settings → API** (NEVER use `service_role`!).
6. Copy `.env.example` to `.env` and fill in your two public values:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
   ```

Also add those same two variables to Vercel (**Settings → Environment Variables**) before redeploying the website.

---

## 3. Build Web Assets & Sync to Android

Whenever you edit React code or `.env`:
```powershell
npm.cmd run build
npx.cmd cap sync android
```

---

## 4. Install Android SDK (One-Time Setup)

To compile APKs and AABs on your PC:
- **Easiest option**: Install [Android Studio](https://developer.android.com/studio) (includes JDK, Android SDK, and Emulator).
- **Or** open `D:\Time table\timetable-app\android` inside Android Studio and let Gradle sync automatically.

---

## 5. Build Debug APK (Install on Your Phone for Testing)

```powershell
cd android
.\gradlew.bat assembleDebug
```
Output:
```
android\app\build\outputs\apk\debug\app-debug.apk
```
Transfer `app-debug.apk` to your Android phone and tap it to install (allow "Install unknown apps" for your file manager/browser).

---

## 6. Sign & Build Release APK + Google Play AAB

1. Generate your **private release keystore** (keep it safe & NEVER commit it!):
   ```powershell
   keytool -genkey -v -keystore android\app\timetable-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias timetable-studio
   ```
2. Copy `android\key.properties.example` to `android\key.properties` and enter your keystore password & alias.
   *(Both `*.jks` and `android/key.properties` are already in `.gitignore`.)*
3. Build **Release APK**:
   ```powershell
   cd android
   .\gradlew.bat assembleRelease
   ```
   Output: `android\app\build\outputs\apk\release\app-release.apk`
4. Build **Android App Bundle (AAB)** for Google Play Store:
   ```powershell
   cd android
   .\gradlew.bat bundleRelease
   ```
   Output: `android\app\build\outputs\bundle\release\app-release.aab`

---

## 7. Updating the App Later

1. Make your code changes.
2. Increment `versionCode` (e.g., `2`) and `versionName` (e.g., `"1.0.1"`) inside `android/app/build.gradle`.
3. Run:
   ```powershell
   npm.cmd run build
   npx.cmd cap sync android
   cd android
   .\gradlew.bat bundleRelease
   ```
