# `apps/mobile` — Native Mobile App (Phase 0 Skeleton)

- **Stack:** Expo SDK 58 / React Native 0.88 (**development build** — not Expo Go) + TypeScript.
- **Auth:** `react-native-nitro-google-signin` (`MIT`; Android Credential Manager + iOS Google Sign-In SDK), passing the returned ID token into Firebase Auth.
- **Store & Account Parity:**
  - Guest / offline play MUST continue working when signed out.
  - Include in-app account deletion (cascading user profile, `games`, and `puzzleAttempts`).
  - Plan **Sign in with Apple** parity for iOS App Store submission (Guideline 4.8).
- **Secrets Hygiene:** Keep `google-services.json`, `GoogleService-Info.plist`, keystores (`*.jks`, `*.keystore`), and provisioning files out of Git (covered in `.gitignore`; inject via EAS/CI secret files). Never place server secrets in `EXPO_PUBLIC_*`.
- **Status:** Phase 0 skeleton only — no native project, dependencies, or signing artifacts created yet.
