# GravityHub — Project Completion और Current Fix Report

**तारीख:** 29 दिसंबर 2026  
**Audience:** Project Owner, Developer, Operations  
**भाषा:** सरल Hindi, technical names English में  

> यह report code inspection, available tests, build logs और आज किए गए fixes पर आधारित है।  
> Physical phone/device, live production database, live SMS/payment provider और real user acceptance का final proof अभी नहीं हुआ है।

---

## 1. सारांश

GravityHub एक बड़ा product है। Repository में customer/service-admin mobile app, partner mobile app, Angular Superadmin, shared Node.js backend और PostgreSQL migration structure मौजूद है। Main workflows का source implementation मौजूद है:

- Customer registration/login और company/site onboarding
- Quick Service request, partner matching, assignment और live tracking
- Partner registration, approval, dashboard, job acceptance और field workflow
- Partner job completion और customer rating
- Repair, AMC, project, marketplace, support और admin operations
- Backend auth, permissions, audit, uploads, payment/webhook और payout code

लेकिन “code में feature है” और “production में पूरी तरह काम करता है” एक ही बात नहीं हैं। Current project को **controlled pilot / internal demo candidate** कहना सही है। Public production launch से पहले live staging, real device, real SMS/payment और production database verification जरूरी है।

---

## 2. आज किए गए मुख्य fixes

### 2.1 Partner job complete होने के बाद customer rating popup

Customer app में pending rating lookup पहले से था। आज popup behavior को मजबूती से बदला गया:

- Popup को Cancel से dismiss नहीं किया जा सकता।
- Android back/backdrop से popup बंद नहीं होगा।
- पहले star select करना जरूरी है।
- Star select होने तक Submit rating button नहीं दिखेगा।
- Submit rating करते ही popup बंद होगा।
- Submit successful होने पर rating server में save होगा।
- Partner job completed और customer request completed होने पर pending rating API से popup आएगा।

यह behavior `CompletionRatingPopup.js` और `PendingServiceRatingPrompt.js` में है।

**Verified:** targeted customer tests 11/11 pass, customer typecheck pass.

### 2.2 Old mobile / low-end GPS fallback

Old 2 GB RAM/32-bit phone पर GPS coordinate capture fail हो सकता है। आज:

- Android `ACCESS_COARSE_LOCATION` permission add हुई।
- Fine location denied होने पर coarse permission fallback है।
- High accuracy GPS fail होने पर low accuracy GPS fallback है।
- GPS unavailable/timed out होने पर user को landmark या manual coordinate का रास्ता मिलता है।
- Overall GPS timeout 40 seconds है।

यह `gps.js` और AndroidManifest में है।

**Verified:** GPS test pass. Real old phone/device test अभी नहीं हुआ।

### 2.3 Site location: GPS या Landmark

पहले site create/update और Quick Service booking के लिए coordinate required थे। अब:

- Site form में “Nearby landmark” field है।
- GPS coordinate नहीं मिले तो landmark से site save हो सकता है।
- Coordinates नहीं हैं लेकिन landmark है तो Quick Service request submit हो सकता है।
- Backend create site schema coordinates optional कर दिया गया।
- Backend migration `056_site_landmark.sql` landmark column add करती है।
- Service request job में address + landmark partner को भेजा जाता है।
- Partner acceptance में valid coordinate नहीं होने पर proximity blocking नहीं होगा।
- Partner assigned होने के बाद exact address/landmark detail उपलब्ध होगा।

यह `SiteForm.js`, `validators.js`, site validator/model/service, service request service और job acceptance service में है।

**Important:** Coordinate absent होने पर partner matching exact GPS distance-based नहीं होगा। Partner को address + landmark से navigate करना होगा। Exact GPS-based travel estimate भी incomplete रह सकता है। यह intentional fallback है, लेकिन real staging में verify करना जरूरी है।

**Verified:** targeted customer tests 11/11 pass, backend service/acceptance tests 3/3 pass, customer typecheck pass.

---

## 3. Current project status

| Area | Current status | Practical meaning |
|---|---|---|
| Customer mobile app | Strong implementation, current full suite earlier 124/124 pass | Main customer flows mostly testable |
| Partner mobile app | Typecheck pass, earlier 108/111 tests pass | 3 profile/specialization test failures remain |
| Backend | Large implementation, earlier 79 + 59 unit tests pass | Provider smoke 3 failures remain; full service group not green |
| Superadmin | Angular build pass, earlier 81/83 tests pass | 2 test contract failures remain |
| Android APK | Release build logs/APKs exist | Debug signing + 32-bit-only ABI production risk |
| Live production | Not verified | Real database, SMS, payment, webhook, backup, device install not proven |

---

## 4. अभी बाकी काम

### P0 — Launch रोकने वाली समस्याएँ

1. **Partner marketplace smoke failure**
   - Open job visibility, eligibility और first eligible partner acceptance के 3 checks fail हुए।
   - यह core partner loop है।
   - Fix: failing case को fixture mismatch vs real service bug में अलग करें। फिर exact source fix करें।
   - Acceptance: open job visible, correct partner eligible, first partner accepts, second partner conflict получает.

2. **Live database migration/state**
   - Migration 055 तक source में हैं; नया landmark migration 056 है।
   - Live/staging PostgreSQL पर migration state नहीं देखा गया।
   - Fix: staging database backup, migration apply, rollback/restore and schema check.
   - Acceptance: 001–056 applied; sites.landmark exists; existing sites unaffected.

3. **Production Android signing**
   - Both apps release signing debug.keystore/debug credentials पर है।
   - Public Play Store/app distribution के लिए production keystore और signing protection जरूरी है।
   - Acceptance: production keystore backup, key SHA-256 recorded, release signed, update/install test pass.

4. **Live OTP/SMS**
   - Demo OTP code source में है।
   - Production backend dev OTP disable होना और real SMS delivery होना prove करना जरूरी है।
   - Acceptance: production/staging real OTP arrives, wrong OTP rejected, resend/rate limit works.

5. **Real device install/update**
   - Current Partner APK valid/signature verified, but physical phone install test नहीं हुआ।
   - Android version/phone model और old app conflict exact cause device पर देखना जरूरी है।
   - Acceptance: fresh install, update install, uninstall/reinstall, Android 7+ old 32-bit phone test.

### P1 — High priority

1. **Partner test failures**
   - Earlier 3 failures SpecializationProfileScreens में थे।
   - Fix: test fixture और current allowed profile edit behavior reconcile करें।

2. **Superadmin test contract drift**
   - Dashboard mock missing `expiringAmcs()`.
   - Live monitor test old `getOperations('jobs')` expectation रखता है।
   - Fix: implementation vs test contract reconcile करें.

3. **Payment/webhook/payout**
   - Code मौजूद है, live provider proof नहीं।
   - Fix: staging Razorpay create/payment/webhook/payout with test credentials.
   - Acceptance: signature valid, duplicate webhook safe, failed webhook visible, payout status correct.

4. **Backup/restore**
   - Production backup and restore not verified.
   - Acceptance: backup, restore in separate database, row counts and critical tables match.

5. **Security/privacy**
   - Secret scan, dependency scan, authorization matrix, data retention/delete flow और privacy policy review बाकी।

### P2 — Quality improvement

- 64-bit ARM APK packaging for modern phones
- 32-bit-only + 64-bit universal package decision
- Angular stylesheet budget warnings cleanup
- Dashboard and live monitor UI test cleanup
- Documentation update to current source and current fix status
- Load/concurrency test for concurrent job acceptance
- Real phone GPS test at outdoor/indoor/low network
- Landmark-only job navigation field test

---

## 5. “Project पूरा कैसे होगा?”

### Phase 1 — Core loop green (1–2 weeks)

1. Provider smoke failure isolate/fix.
2. Partner open job -> accept -> check-in -> complete -> customer rating popup full vertical test.
3. Landmark-only site create -> Quick Service request -> partner accept -> exact address/landmark visible test.
4. Old phone GPS: fine/coarse permission, low accuracy fallback and manual/landmark fallback test.
5. Full backend test groups independently run.

### Phase 2 — Controlled staging (1–2 weeks)

1. PostgreSQL staging database, migrations 001–056.
2. Real SMS OTP staging.
3. Razorpay test payment/webhook.
4. Backup/restore.
5. Android fresh/update install on 32-bit old phone and modern 64-bit phone.
6. Superadmin approval/permission and audit flow.

### Phase 3 — Limited pilot

1. 5–10 real users/partners.
2. 1–2 companies/sites.
3. Daily logs, crash reports, support issues.
4. Payment/payout and cancellation dispute review.
5. Pilot exit criteria: 7 days stable, no P0/P1 open, backups restore tested.

### Phase 4 — Public production

1. Production keystore and Play Store release.
2. Real SMS/payment credentials.
3. Monitoring, alerting, backup schedule.
4. Privacy/security review.
5. Support and incident response.
6. Public rollout in phases.

---

## 6. Current decision

**Current decision:** Controlled pilot candidate, not public production ready.

**Why:** Main product breadth और test evidence अच्छा है, लेकिन core partner smoke failure, production signing, live database/provider proof, real old-phone install और real-device GPS/landmark flow अभी complete नहीं हैं।

**Next practical step:** P0 items को एक-एक close करें। पहले partner marketplace smoke + staging migration + real old-phone install/GPS/landmark test. इन तीनों के green होने के बाद limited pilot शुरू किया जा सकता है।

---

## 7. Evidence / source paths

- Rating popup: `service_admin_app/src/components/CompletionRatingPopup.js`
- Pending rating: `service_admin_app/src/components/PendingServiceRatingPrompt.js`
- GPS: `service_admin_app/src/location/gps.js`
- Android permission: `service_admin_app/android/app/src/main/AndroidManifest.xml`
- Site form: `service_admin_app/src/components/forms/SiteForm.js`
- Site validation: `service_admin_app/src/utils/validators.js`
- Quick Service location gate: `service_admin_app/src/screens/app/QuickService/ServiceReviewScreen.js`
- Backend site validator: `backend/src/validators/energy_service/site.validator.js`
- Backend site model/service: `backend/src/models/energy_service/site.model.js`, `backend/src/services/energy_service/site.service.js`
- Landmark migration: `backend/database/energy_service/migrations/056_site_landmark.sql`
- Service request fallback: `backend/src/services/energy_service/customer/service.service.js`
- Partner acceptance fallback: `backend/src/services/energy_provider/jobAcceptService.js`
- Existing current audit: `docs/reports/gravityhub-status-audit-2026-12-29/project-status-report.hi.md`
