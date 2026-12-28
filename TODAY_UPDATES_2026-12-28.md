# Today Updates - 28 December 2026

## Customer / Service Admin App

- Mobile/OTP signup has been kept as a verification-only step.
- Registration verification now asks only for the mobile number.
- Mobile and email verification is no longer mixed with name-entry fields.
- First name, middle name, and last name have been moved to the personal/profile information step.
- The customer profile form now collects:
  - First name
  - Middle name (optional)
  - Last name
- Existing full-name data is split safely and shown again when editing the profile.

## Partner / Energy Hub App

- The partner app was not intended to change and has been restored to its original personal-information layout.
- Personal information keeps all three name fields:
  - First name
  - Middle name (optional)
  - Last name
- Existing multi-part names are still split correctly between first, middle, and last name fields.
- No partner profile field was intentionally removed.

## New Job Popup

- A partner app popup is shown when a new open job becomes available.
- The popup polls open jobs while the partner app is active.
- It shows new-job details and provides accept/dismiss actions.
- Seen job IDs are stored locally so the same popup is not repeatedly shown for every already-seen job.

## Environment and Emulators

- The local backend was made available to the Android emulators.
- Android port forwarding was set for the backend and Metro servers.
- Both apps were launched on the emulator devices.
- The live/demo environment URL in `energy_hub_app/.env.otp-demo` was not changed.

## Verification

- Customer registration tests: 2 passed.
- Customer auth and profile test set: 5 passed.
- Partner TypeScript check: passed.
- Partner name-helper and registration-auth tests: 6 passed.
- Partner registration flow suite: 18 passed and 1 existing documents-flow test remained failing because it could not find the old documents button text.
- Android emulator packages installed:
  - `com.energyhub.partner`
  - `com.gravityhub.serviceadmin`
- Local backend health check: OK.

## Release APK Builds

- Partner APK: live API, demo/development OTP screen enabled, v0.9.
- Customer APK: live API, demo/development OTP screen enabled, v0.8.
- Both APK builds include `armeabi-v7a` for older 32-bit phones and `arm64-v8a` for current 64-bit phones.
- Live Render API health check: OK, using the `neondb` database.

### APK Files

- [EnergyHub-Partner-v0.9-live-demo-otp.apk](E:/gravityhub/apk_v0.9/EnergyHub-Partner-v0.9-live-demo-otp.apk)
- [EnergyHub-Customer-v0.8-live-demo-otp.apk](E:/gravityhub/apk_v0.8/EnergyHub-Customer-v0.8-live-demo-otp.apk)

## Emulator Cleanup and Code Health

- Partner suite: 22 suites passed, 111 tests passed.
- Customer suite: 39 suites passed, 124 tests passed.
- Partner TypeScript check: passed.
- Customer TypeScript check: passed.
- Customer ESLint: passed.
- Fixed the customer Jest setup for shared vector-icon and safe-area mocks.
- Fixed invalid Jest timeout syntax in a customer test.
- Updated stale partner tests to match the currently available Service Partner role.
- Fixed partner StatusScreen tests to provide the RegistrationProvider.
- Increased live API auth timeouts and added a primary-endpoint retry to reduce cold-start network failures.
- Captured both emulator screens after successful bundle loading.
- The customer “Open debugger” banner is specific to the emulator debug build and is not expected in the release APK.

## Partner Registration and Dashboard Behavior Audit

- Partner profile completion opens once when registration is incomplete or under review.
- The completion popup has Personal, Professional, Expertise, Service Area, Documents & Payout tabs.
- An under-review application is shown as “Application under review” and cannot be edited until administrator review.
- After approval and before final profile completion, the dashboard shows a remaining-section reminder.
- New open jobs are checked every 5 seconds while authenticated and the app is active.
- Each unseen open-job popup appears for 10 seconds with Accept/Dismiss actions.
- Seen job IDs are stored locally so repeated popups do not continuously appear for the same job.
- Today’s completed and missed job counts come from the backend dashboard service and alternate in the dashboard ticker every 3.5 seconds.
- Partner mobile-only registration now has a source-level mobile-only backend fix and passed the full local API sequence: start, OTP, personal, professional, service area, submit.

## Customer AMC and Catalog Audit

- The catalog endpoint was allowing approved-company-only checks to block onboarding/catalog options.
- Catalog now requires authentication but no longer incorrectly requires company approval for reading catalog options.
- The `ImageBackground` React Native deprecation was replaced by `Image` with `StyleSheet.absoluteFillObject`.
- AMC request creation now uses the customer row ID rather than the auth user ID in the current source fix.
- The generic AMC “service did not confirm” message appears only when the API response shape is missing `confirmation.referenceId/status=submitted`.
- Live AMC submission requires the redeployed backend and a fully approved company/workspace.

## Partner Resume and Profile Tab Fix

- Registration progress is saved after every section and restored to the exact saved section after app restart.
- Submitted applications reopen in the Under Review status screen after app restart instead of landing on the dashboard.
- Approval polling stays in the status screen until the application becomes approved.
- The dashboard completion popup no longer shows for applications that are already under review.
- Partner profile edit controls now live inside their matching cards:
  - Personal & Contact
  - Business & Service
  - Service Areas
  - Bank & Payout
  - Documents & Certifications
  - Expertise
- The separate profile menu Edit personal details entry was removed.
- Personal, business, bank, area, document, and expertise editing are organized in their own profile sections.

## Final APK Release

- Partner and Customer final APKs use live Render API and development OTP support.
- Both APKs are v0.7 and 32-bit ARM compatible.
- Only two final APK files are kept in `apk_v0.7`.

### Final APK Files

- [EnergyHub-Partner-v0.7-32bit-live-devotp.apk](E:/gravityhub/apk_v0.7/EnergyHub-Partner-v0.7-32bit-live-devotp.apk)
- [EnergyHub-Customer-v0.7-32bit-live-devotp.apk](E:/gravityhub/apk_v0.7/EnergyHub-Customer-v0.7-32bit-live-devotp.apk)
