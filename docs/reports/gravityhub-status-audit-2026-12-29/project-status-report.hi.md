---
title: "GravityHub — वर्तमान Project Status एवं Launch Readiness Audit"
date: 2026-12-29
version: 1.0
audience: Project Owner, Engineering, Operations
language: Hindi (technical identifiers in English)
---

# GravityHub
## वर्तमान Project Status एवं Launch Readiness Audit

**Audit cut-off:** 29 दिसंबर 2026  
**Repository snapshot:** branch `rohit47`, commit `2976617` (28 दिसंबर 2026)  
**निर्णय:** **Feature-rich, testable pre-launch product; अभी production launch के लिए पर्याप्त प्रमाण नहीं।**  
**यह report:** repository source, manifests, tests, build logs और मौजूदा project notes के वर्तमान निरीक्षण पर आधारित है। पुराने audit notes को current status नहीं माना गया; जहाँ नई पुष्टि नहीं हुई, वहाँ उन्हें केवल संदर्भ माना गया है।

![GravityHub system map](architecture-map.png)

---

## 1. Executive Summary

GravityHub में तीन clients और एक साझा backend का substantial implementation मौजूद है: **Service Admin/Customer mobile app**, **Energy Hub/Partner mobile app**, **Angular Superadmin web console**, और **Node.js/Express backend**। Backend में PostgreSQL-oriented migrations, authentication, company/partner onboarding, service/job workflows, admin permissions, private uploads, payment-link/webhook handling, partner payout flows और audit records के लिए काफी code तथा tests हैं। दोनों Android apps के release APK artifacts और Superadmin production build भी मौजूद हैं।

मौजूदा स्थिति को **internal demo / tightly controlled pilot candidate** कहना उचित है—**production-ready** कहना अभी प्रमाण से आगे होगा। इस audit में backend के provider test group के 59 unit tests और Superadmin backend के 79 tests पास हुए, लेकिन provider smoke checks में job eligibility/acceptance से जुड़े तीन failures के बाद `npm test` रुक गया; backend Service test group इसलिए नहीं चला। Partner app में 3 failures/111 tests और Superadmin UI में 2 failures/83 tests मिले। Customer app के 124 tests, typecheck और lint पास हुए; Superadmin production build पास हुआ, पर CSS budget warnings हैं।

Launch रोकने वाले सबसे ठोस कारण हैं: **मुख्य partner job-discovery/acceptance smoke failure**, **production Android signing और केवल 32-bit ARM packaging**, **demo OTP/configuration का release-build separation प्रमाणित न होना**, **production PostgreSQL, SMS, payment webhooks, backups और privacy controls का स्वतंत्र live/staging verification न होना**, और **Superadmin में कुछ स्पष्ट रूप से unconnected/local-only modules**। पहले एक सीमित, observable launch scope तय करें; फिर tests और staging evidence के आधार पर विस्तार करें।

### एक नज़र में

| क्षेत्र | वर्तमान निष्कर्ष |
|---|---|
| Product breadth | अच्छा: customer, partner और admin workflows का बड़ा भाग source में है |
| Code/test signal | मिश्रित: customer अच्छा; partner/backend smoke/admin UI में reproducible gaps |
| Android delivery | APK artifacts और सफल build logs मौजूद; production signing नहीं, ABI केवल `armeabi-v7a` |
| Backend/data | बड़ा PostgreSQL-backed implementation; वर्तमान production schema/backup state सत्यापित नहीं |
| Payments/SMS | integrations का code मौजूद; real credentials, provider delivery और end-to-end settlement सत्यापित नहीं |
| Security/privacy | secure storage, server permission checks, OTP controls जैसी अच्छी foundations; demo release, data governance और operational review बाकी |
| Overall readiness | **Launch blocker मौजूद; commercial/public production launch के लिए अभी No-Go** |

---

## 2. Scope, तरीका और प्रमाण की सीमाएँ

### क्या जाँचा गया

- Repository root, git state, `README.md`, `PROJECT_CONTEXT.md`, `TODAY_UPDATES_2026-12-28.md`, `DEEP_PROJECT_AUDIT.md`, `.github/copilot-instructions.md`, security guidance तथा backend README।
- चारों projects के `package.json`, प्रमुख source trees, Android Gradle configuration, API clients, auth/storage और Superadmin pages।
- उपलब्ध build/emulator logs, APK paths, migration filenames, deployment/config files और Superadmin के “not connected” संकेत।
- इस audit session में चलाए गए test/typecheck/lint/build commands; नीचे परिणाम अलग-अलग दिए हैं।
- Editor/problem diagnostics में कोई समस्या रिपोर्ट नहीं हुई; यह full compiler/test run का विकल्प नहीं है।

### क्या नहीं किया गया

- कोई production database, Render service, SMS provider, Razorpay account/webhook, production server या user account पर request नहीं की गई।
- कोई data migration, live payment, payout, OTP delivery, device install, physical-device test या iOS build नहीं चलाया गया।
- `.env`/demo environment के secret values को report में नहीं पढ़ा/दिखाया गया। Tracked mobile `.env.demo` files का **केवल tracked होना** देखा गया है; उनमें secrets हैं या नहीं, इसका value-level audit इस report में शामिल नहीं है।
- Security penetration test, dependency vulnerability scan, privacy-law review, database backup restore या load/concurrency test नहीं हुआ।

**अर्थ:** code में route/feature होना operational proof नहीं है। “Implemented” का मतलब source implementation मिला; “Verified” केवल यहाँ चलाए गए command या स्पष्ट source/config evidence के लिए है; “Unverified” का मतलब staging/production प्रमाण नहीं मिला।

---

## 3. क्या पहले से Implemented है

### 3.1 Shared Backend

`backend/src/server.js` एक shared Express entry point है। README और server mount points के अनुसार modules अलग API prefixes इस्तेमाल करते हैं:

| Module | API prefix | मुख्य उपयोग |
|---|---|---|
| Energy Hub / Partner | `/api/v1` | Partner mobile app |
| Service Admin / Customer | `/api` | Customer mobile app |
| Website | `/api/website` | Website/contact |
| Legacy Superadmin | `/api/superadmin` | Admin endpoints |
| Superadmin console API | `/api/superadmin/console` | Angular console |

Backend में PostgreSQL configuration/migration flow, partner और customer service modules, rate limiting, request IDs, CORS, error handlers तथा private/public upload directories का separation मौजूद है। `backend/database/energy_service/migrations/` में migration `055_precheckin_cancellation_recovery.sql` तक फाइलें हैं। Server startup migration runner invoke करता है; इस audit में deployed database पर migration state नहीं पढ़ी गई।

Source/documentation में निम्न workflows के implementation संकेत और संबंधित service/API/tests मिले:

- OTP/login, session/refresh, partner role selection और staged registration; server-side validation एवं role/permission checks।
- Customer service request से partner job linkage, job status/milestone progression, acceptance/assignment, location/travel estimate और cancellation flows।
- Customer/partner chat, block/report, service ratings, notifications तथा private customer attachments।
- Superadmin roles/page permissions, audit log, partner verification, disputes, inventory, company directory, job/project/repair operations और finance/payout endpoints।
- Razorpay payment links और signed webhook handlers के साथ service/marketplace payment state; RazorpayX manual payout workflow का code।

यह सूची **code presence** और repository documentation का सार है। प्रत्येक flow को real PostgreSQL, external provider और mobile client के साथ end-to-end certify नहीं किया गया।

### 3.2 Energy Hub / Partner mobile app

`energy_hub_app/` React Native CLI + TypeScript app है। `RootNavigator.tsx`, `AuthProvider.tsx`, `RegistrationProvider.tsx`, `services/api.ts` और `screens/` में auth, role selection, staged partner registration, approval/status, dashboard, job marketplace, job detail/field workflow, supplier/marketplace, earnings, schedule, profile और support flows हैं।

`services/secureStorage.ts` में `react-native-keychain` का उपयोग है; API client access/refresh lifecycle और session-expiry handling लागू करता है। `api.ts` non-development API URL पर HTTPS requirement enforce करता है। Foreground location, job status aur OTP sign-off workflows के लिए source/test coverage मौजूद है।

### 3.3 Service Admin / Customer mobile app

`service_admin_app/` React Native CLI app है, मुख्यतः JavaScript के साथ TypeScript checks। Navigation, `src/api/`, `src/flows/`, auth context, secure storage, theme और screens में customer registration/login, company/sites/profile onboarding, dashboard, emergency, Quick Service, jobs/tracking, AMC, repair/project, marketplace/cart/orders, support, notifications और account/security areas हैं।

`src/storage/secureStorage.js` Keychain-backed access/refresh token storage करता है। `src/api/client.js` / `resources.js` API access centralize करते हैं। Marketplace, job/payment/OTP और profile/onboarding के tests उपलब्ध हैं। Root README में Android APK build instructions और physical device API URL config दी गई है।

### 3.4 Superadmin web console

`superadmin/` Angular 22 console है। `src/app/app.routes.ts` lazy-loaded operational pages, auth guards और page permission guards जोड़ता है। Backend के `console-api` में authentication, session, user access matrix, audit, directory, verification, disputes, inventory, operations और payout services हैं। Console test/build commands उपलब्ध हैं।

### 3.5 Deployment एवं artifacts जो repository में दिखे

- `backend/README.md` production के लिए PostgreSQL TLS, secret configuration, SMS/SMTP settings, persistent public/private upload mounts और trusted proxy configuration बताता है।
- दोनों Android apps में `minSdkVersion 24`, `targetSdkVersion 36`, release build configuration तथा APK artifacts मौजूद हैं।
- `apk_v0.7/` में version 0.7 customer/partner APKs हैं; Energy Hub build output में 29 दिसंबर का release APK भी मौजूद है।
- स्थानीय build logs में `BUILD SUCCESSFUL` दर्ज है; ये logs historical evidence हैं, वर्तमान production deploy या clean reproducible build का विकल्प नहीं।

---

## 4. वर्तमान जाँच के परिणाम

### 4.1 Test, typecheck, lint और build

| Project / command | इस audit में मिला परिणाम | निष्कर्ष |
|---|---|---|
| Backend `npm test` | Superadmin backend test group: **79/79 pass**; Provider unit test group: **59/59 pass**; उसके बाद `src/scripts/energy_provider/smoke.js` में **3 checks fail** और `ApiError 403` से run crash हुआ। | पूरे command का exit failure। Provider open-job visibility/acceptance पर तत्काल जाँच जरूरी। |
| Backend Service test group | `npm test` provider smoke failure पर रुक गया; `test:service` इस run में **नहीं चला**। | Customer/backend service tests का current result अज्ञात है। |
| Energy Hub `npm test -- --runInBand` | **22 suites में 21 pass/1 fail; 111 tests में 108 pass/3 fail**। Failures `SpecializationProfileScreens.test.tsx` में profile editing और service-area UI expectations पर हैं। | Test suite green नहीं। यह स्पष्ट नहीं कि तीनों product defect हैं या stale test fixture/UX expectation; source flow से reconcile करना होगा। |
| Energy Hub `npm run typecheck` | Pass | TypeScript check verified pass। |
| Service Admin `npm test` | **39 suites, 124 tests pass** | इस run में full customer test suite pass। |
| Service Admin `npm run typecheck` | Pass | Verified pass। |
| Service Admin `npm run lint` | Pass | Verified pass। |
| Superadmin `npm test` | **18 files में 16 pass/2 fail; 83 tests में 81 pass/2 fail**। `dashboard-page.spec.ts` mock में `expiringAmcs()` अनुपस्थित; `livemonitor-page.spec.ts` पुरानी `getOperations('jobs')` अपेक्षा करता है, जबकि implementation `{page:1,pageSize:50}` भी देता है। | दोनों test failures कम-से-कम test/implementation contract drift दिखाते हैं; पहले verify करके tests या production behavior ठीक करें। |
| Superadmin `npm run build` | Pass; Angular initial output 552.86 kB। छह page/layout stylesheet budget warnings। | Deployable build बना, लेकिन warning debt है; runtime/API readiness सिद्ध नहीं। |
| Android build logs/artifacts | `eh_build.log`, `energy_hub_app_build.log`, `sa_build.log` में Android release `assembleRelease` सफल; APK files भी हैं। | Log में build success है; इस audit ने clean environment से दोनों APK फिर नहीं बनाए। Signing/ABI production-blocking हैं। |

**Backend failure का concrete evidence:** `backend/src/scripts/energy_provider/smoke.cases.accept.js`/`smoke.js` के observed output में “approved expertise omits unselected skills within the same category”, “open job is listed for the marketplace” और “service job is open to the first eligible partner who accepts” fail हुए। फिर `jobCoreService.getJobDetail` ने `This job is not available for your role and approved expertise` के साथ 403 दिया। पहले failing case से fixture/eligibility mismatch या real filter bug—दोनों संभावनाएँ खुली हैं; source-level correction से पहले root cause तय होना चाहिए।

### 4.2 Build और artifact सुरक्षा

- `energy_hub_app/android/app/build.gradle` और `service_admin_app/android/app/build.gradle` दोनों में `release` signing config `debug.keystore`/debug credentials से जुड़ी है। यह internal QA build हो सकता है, **store-ready signing नहीं**।
- दोनों apps के `defaultConfig.ndk.abiFilters` में केवल `armeabi-v7a` है। यह 32-bit-only package है; 64-bit ARM delivery अभी इस configuration में शामिल नहीं।
- दोनों app configs में explicit `demo` build type है। Partner app `src/config/demoBuild.ts` में fixed `DEMO_OTP = '123456'` रखता है और OTP screen demo mode में इसे दिखा सकता है। Customer app भी dev/demo mode में fixed fallback OTP दिखाता है (`OTPVerificationScreen.js`)।
- Backend `src/config/energy_service/env.js` production में `ENABLE_DEV_OTP` चालू करने से मना करता है; इसलिए source में fallback दिखना अपने-आप में successful production auth bypass का प्रमाण **नहीं** है। फिर भी store build से dev code/label/header/config हटने और backend production OTP delivery का end-to-end प्रमाण जरूरी है।
- `energy_hub_app/.env.demo` तथा `service_admin_app/.env.demo` tracked files हैं। इस audit में उनके values नहीं दिखाए गए; release से पहले automated secret scan और explicit allowlist जरूरी है।

---

## 5. क्षेत्र-वार स्थिति एवं समस्याएँ

### 5.1 Backend, jobs और data

**मजबूत पक्ष:** modular service/controller/model layout, separate app API prefixes, migrations, auth/rate limits, permission gates, audit history, webhook signature handling और demo/live payment separation जैसे foundations मौजूद हैं। Backend के unit groups वर्तमान run में 79 + 59 pass हुए।

**मुख्य जोखिम:** provider smoke का job eligibility/acceptance path अभी fail है। यही partner-marketplace का core loop है; green unit tests इसे replace नहीं करते। `npm test` का orchestration इस failure पर service test group तक नहीं पहुँचता, इसलिए customer/service backend regression का current signal नहीं है। SQLite-based smoke output PostgreSQL production concurrency का proof नहीं।

**बचे हुए काम:** failure को isolate करके service-vs-fixture निष्कर्ष लिखें; full backend groups को independently चलाएँ; PostgreSQL staging पर migrations 001–055 state, competing job acceptance, cancellation/expiry और rollback/recovery behavior verify करें। Startup migration behavior के लिए backup/restore और deployment ordering भी तय करें।

### 5.2 Partner mobile app

**मजबूत पक्ष:** onboarding, admin review state, partner dashboard, job details, field completion और Keychain storage के code/tests मौजूद हैं; current TypeScript check पास है।

**मुख्य जोखिम:** 3 failing tests, और backend job smoke failure के कारण partner feed/acceptance का vertical slice अभी green नहीं। Profile test failures को “सिर्फ test issue” कहना जल्दबाज़ी होगी; registration status और actual allowed edit behavior के साथ fixture की तुलना करें।

**बचे हुए काम:** failing test scenario device/emulator पर चलाएँ; server eligibility से list→detail→accept→check-in→quote/photos→payment/sign-off तक contract test करें; permission denial, location accuracy, app background/resume, offline/retry और Android 32/64-bit devices cover करें। iOS support configured है, लेकिन iOS build/test इस audit में नहीं हुआ।

### 5.3 Customer / Service Admin mobile app

**मजबूत पक्ष:** 124/124 tests, typecheck और ESLint इस audit में pass हुए। Auth, sites, booking, tracking, customer payment/confirmation, marketplace और account screens का व्यापक codebase है।

**मुख्य जोखिम:** app-level tests real backend contract, SMS receipt, Razorpay payment capture, external webhook delivery या physical GPS permissions का प्रमाण नहीं। Customer test suite pass होना backend service test group pass होने के बराबर नहीं है।

**बचे हुए काम:** backend service test group, staging API और real device flows पर customer registration/site-pin/booking/cancel/review/payment paths सत्यापित करें। Error/retry/poor-network behavior, accessibility और privacy disclosures भी pilot से पहले जाँचें।

### 5.4 Superadmin console

**मजबूत पक्ष:** role/page guards, backend permission checks, admin audit, verification/inventory/disputes/payout services और Angular production build मौजूद हैं। Build 552.86 kB initial bundle पर पूरा हुआ।

**Concrete gaps:** current UI में:

- `pages/invoices/invoices-page.html` invoice data table/API disconnected होने पर स्पष्ट alert दिखाता है।
- `pages/amc/amc-page.html` AMC contract source disconnected होने पर alert दिखाता है।
- `pages/disputes/disputes-page.html` dispute data source disconnected होने की स्थिति संभालता है—backend services मौजूद होने से deployed data feed सिद्ध नहीं होता।
- `pages/settings/settings-page.ts` में settings local signal हैं और `save()` में backend persistence TODO है।
- Projects screen BOM/child-job/AMC handover links को unconnected बताती है; Repair screen repair-linked invoice/payment state को unconnected बताती है।

इन screens को demo-only, operationally connected, या out-of-scope में से एक घोषित करें। अभी UI की मौजूदगी को पूरा admin capability न गिनें। Superadmin के दो failing tests को पहले fixture/API contract के साथ resolve करें। छह stylesheet budget warnings (jobs, admin layout, repair, projects, disputes, companies) launch blocker नहीं, पर polish debt हैं।

### 5.5 Payments, SMS और operational settlement

**Source में मौजूद:** Razorpay Payment Link creation/webhooks, marketplace/service payment status, demo payments और manual RazorpayX payout services/permissions का code तथा tests हैं। Backend README signed/amount-matched webhook flows, secrets और payout limitations बताता है।

**सत्यापित नहीं:** live account credentials, production callback URLs, webhook signatures/deduplication provider से, reconciliation, refund, supplier settlement/split payout, वास्तविक payout, chargeback/dispute provider action और app-side real-payment journey। Backend README के अनुसार disputes का फैसला refund/transfer नहीं करता; supplier automatic split payout और refunds लागू नहीं हैं। SMS provider के production credentials/delivery भी जाँचे नहीं गए। Service onboarding/OTP और money movement को production launch का dependency मानें।

**व्यवसायिक निर्णय:** pilot में कौन-से workflows paid होंगे, कौन-से quote/cash/manual process से चलेंगे और कौन-से feature hide होंगे—इसे written policy में तय करें। केवल sandbox/mock/demo path से real settlement का दावा न करें।

### 5.6 Deployment, support और release engineering

- Repository inspection में `.github/workflows/`, Docker/Compose, Render/Fly/Kubernetes manifests, IaC या CI pipeline नहीं मिला। `.github/` में local instructions/prompts हैं, CI workflow नहीं।
- Local development README है; backend README में production configuration guidance है। पर live infra configuration, health/alert dashboards, deployment approvals, rollback procedure, secrets rotation, DB backup retention/restore test और on-call runbook का evidence नहीं मिला।
- `backend/.env.example` production SSL, secrets, SMTP/SMS, persistent uploads और `TRUST_PROXY` का मार्गदर्शन देता है। Code में ऐसा config होना production environment के सही configured होने का प्रमाण नहीं।
- Root README स्थानीय setup और manual build commands देता है। App Store/Google Play signing credentials, AAB/64-bit output, release notes, artifact provenance/SBOM और staged rollout का evidence नहीं मिला।

### 5.7 Security, privacy और user trust

**सकारात्मक controls:** server-side permission/auth modules, rate-limit config, short-lived access-token settings, OTP limits/expiry, Keychain usage, backend secret placeholders, DB TLS guidance, private/public upload separation, signed webhooks और Superadmin audit controls मौजूद हैं।

**Launch से पहले address करें:**

1. **Demo/release boundary:** fixed OTP fallback और `DEMO_BUILD` behavior को release variant में assertively disable करें। Backend production rejection अच्छा guard है, लेकिन package inspection एवं production API auth test आवश्यक है।
2. **Secret hygiene:** tracked `.env.demo` files को secret scanner से जाँचें; demo env में वास्तविक credentials न रखें; signing/API/payment secrets deployment secret manager में रखें।
3. **Data protection:** app/backend में phone/email, business/site details, GPS, KYC/document images, bank/payout identifiers और chat जैसे sensitive data flows हैं। Private upload directory और access checks का threat/retention review करें; storage encryption, backup access, deletion/export policy और retention owner लिखित रूप में तय हों।
4. **Privacy/legal:** repository में customer `LicenseScreen.js` में basic usage guidance है, लेकिन launch के लिए complete privacy notice, consent (विशेषकर location/photos), data retention, support contact, terms/refund/cancellation policy और grievance process का verified evidence नहीं मिला।
5. **Operational security:** admin bootstrap credentials, user access restriction, session revoke, reverse proxy client-IP handling, alerting तथा incident response वास्तविक deployment पर prove करें।

यह audit security penetration test नहीं है। उपर्युक्त बिंदु risk review और verification आवश्यकता हैं—किसी exploit या verified breach का दावा नहीं।

### 5.8 Documentation और maintainability

- Root `README.md` setup, local run, test commands और Android release commands देता है; `backend/README.md` में कई current operational caveats हैं।
- `PROJECT_CONTEXT.md` स्वयं कहता है कि उसमें कई claims unverified हैं; इसका status और दिसंबर 15 का audit वर्तमान source का विकल्प नहीं।
- `TODAY_UPDATES_2026-12-28.md` में recent change/test claims हैं; उनमें से कुछ इस audit run से मेल खाते हैं, लेकिन backend smoke, Superadmin और partner tests के current results अब red हैं।
- Package manifests modular हैं, पर app stacks/dependency versions में drift है (Customer React Native 0.87/Navigation 6, Partner React Native 0.88/Navigation 7, Superadmin Angular 22)। यह स्वतः bug नहीं, पर upgrades/testing अलग-अलग track करने होंगे।
- `bundle_full.js` और `bundle_test.js` जैसे root artifacts का purpose/ownership README में नहीं बताया गया।

---

## 6. Prioritized Completion Plan

### P0 — Pilot/production exposure से पहले (Go/No-Go gates)

| ID | कार्य | Owner / dependency | Acceptance criteria |
|---|---|---|---|
| P0.1 | **Partner job discovery/acceptance failure का root cause**: eligibility/expertise filter, smoke fixture, API response और 403 trace करें। | Backend + Partner; पहले test data/roles और current contract तय हों। | failing smoke cases corrected या confirmed intentional behavior के अनुरूप; first eligible partner list/detail/accept कर सके; concurrent accept में केवल एक winner; `npm run test:provider` पूरा green। |
| P0.2 | **Release identity एवं demo isolation**: production signing key, secure storage/rotation, release-only config; `armeabi-v7a` के साथ `arm64-v8a` output/AAB तैयार करें; demo OTP, demo header, debug server/config release artifact में अनुपस्थित हों। | Android/mobile + release owner; backend OTP/SMS target तय होना आवश्यक। | fresh signed release build; signing certificate fingerprint recorded; 32/64-bit support validated; package inspection confirms demo controls off; production OTP issuance/verification passes with server OTP only; test/demo build clearly watermarked/separated. |
| P0.3 | **Staging environment + data safety baseline**: production-like PostgreSQL, TLS, migrations, persistent private/public storage, secret manager, CORS/proxy, health checks, backup & restore। | Backend/DevOps; hosting, DB और domain access चाहिए। | clean deploy और upgrade migrations 001–055; `schema_migrations` audited; restore rehearsal meets owner-approved RPO/RTO; private upload unauthenticated URL से उपलब्ध न हो; restart पर data survive; secrets source/artifacts/logs में न हों। |
| P0.4 | **Critical vertical E2E**: Customer register → site with pinned location → request → Partner list/accept → workflow → quote/payment policy → customer confirmation → completion/review → Superadmin visibility। | Backend + दोनों mobile + admin QA; P0.1/P0.3 पहले। | staging database पर repeatable automated/manual test evidence; status/history/amount/identity consistent; negative authorization, cancellation, timeout, retry, duplicate webhook cases pass; no orphan linked job/request. |
| P0.5 | **Provider contract proof**: production SMS, payment provider/webhooks और pilot money path चुनें; यदि integrations चालू नहीं, तो paid screens/claims disable और manual fallback approved करें। | Owner + Finance/Ops + Backend; Razorpay/SMS accounts। | signed provider webhook verified in staging; duplicate/out-of-order/amount mismatch rejected; reconciliation procedure and refund/escalation contact documented; real secret-free test evidence. |

**P0 Exit Rule:** P0.1–P0.4 का evidence बिना customer-facing open launch नहीं। P0.5 के बिना कोई live payment/payout/promised SMS feature launch नहीं।

### P1 — Controlled pilot launch से पहले/पायलट के दौरान

| ID | कार्य | Acceptance criteria |
|---|---|---|
| P1.1 | Partner app के 3 failing tests और Superadmin के 2 failing tests reconcile करें—production defect बनाम stale fixture स्पष्ट लिखें। | दोनों suites green; tests current permission/edit/operation API contract को assert करें; पूरे runs deterministic हों। |
| P1.2 | Backend `test:service` और database integration अलग से चलाएँ; test orchestration ऐसा हो कि एक smoke failure बाकी reports छिपाए नहीं। | Service suite pass/fail report उपलब्ध; full backend pipeline सभी groups चलाए; failures स्पष्ट exit code से दिखें। |
| P1.3 | Angular API/source gaps का scope तय करें: invoices, AMC, disputes data, settings persistence, project BOM/child jobs, repair invoices। | हर module या तो staging पर persisted/API-connected + tested हो, या pilot scope से हटाकर UI में साफ़ disabled/labelled हो। |
| P1.4 | CI gates लागू करें: backend group tests, mobile tests/typecheck/lint, Angular tests/build, secret scan और artifact validation। | Pull request pipeline repeatable; known failing check bypass न हो; protected release branch/approvals। |
| P1.5 | Privacy/security readiness: data inventory, location/photo consent, document access review, retention/delete policy, privacy notice/terms/support/grievance, admin least privilege। | Owner/legal sign-off; data deletion/export path एवं access audit; sensitive file/PII logging check; incident contacts और breach response procedure। |
| P1.6 | Device and access testing: low-end 32-bit/64-bit Android, permissions, background/foreground GPS, flaky network, session expiry, accessibility, tablet/layout; iOS claim रखना हो तो iOS build भी। | device matrix, screenshots/video or test records; crash-free critical path; denied GPS/SMS/network से safe recovery; accessible labels/focus verified। |
| P1.7 | Payment/operations runbooks: settlement, payout, dispute, refund limitations, failed webhook, partner support और daily reconciliation। | Finance/Operations owner-approved runbook; manual fallback; no unreviewed payment/payout transition. |

### P2 — Post-pilot quality एवं scale

- Superadmin styling budget, initial bundle, mobile module boundaries और shared API contract/versioning improve करें।
- API schema/contract documentation, status transition tables, data ownership, architecture decisions और new-developer onboarding guide publish करें।
- Load/concurrency, dependency lifecycle, observability/alerts, DB query/index review, backup automation और disaster recovery नियमित exercise करें।
- Accessibility, translations, analytics consent, app store rollout/rollback, crash reporting तथा customer support feedback loop को scale readiness में जोड़ें।

---

## 7. यथार्थवादी Timeline एवं Dependencies

यह effort estimate है, observed completion commitment नहीं। Assumption: product scope/owner decisions समय पर, staging access उपलब्ध, SMS/payment vendor accounts approved और कम-से-कम backend, mobile, admin और QA की parallel capacity उपलब्ध।

| चरण | अनुमान | प्रमुख dependency / exit |
|---|---:|---|
| 0. Scope + triage | 2–3 कार्यदिवस | Pilot में कौन-से flows/payment features supported हैं, निर्णय; P0.1 root-cause owner तय। |
| 1. Core reliability | 1–2 सप्ताह | Backend job discovery/acceptance fix, test suites green, partner/customer/admin smoke। |
| 2. Release + staging operations | 1–2 सप्ताह (कुछ parallel) | Signing key, 64-bit artifact, PostgreSQL staging, SMS/provider credentials, storage/backups। |
| 3. End-to-end/privacy/ops gate | 1–2 सप्ताह | Real device + webhook + DB restore + privacy/security review, P0 acceptance evidence। |
| **Controlled pilot** | **लगभग 3–5 सप्ताह** | छोटा, invited user set; सीमित geography/workflows; money path स्पष्ट और staffed support। |
| Broader commercial launch | **लगभग 6–10+ सप्ताह कुल** | P1 integrations/console gaps, legal sign-off, rollout monitoring और operational readiness। |

**Estimate uncertainty:** external vendor onboarding, payment approval, data-protection review या production DB migration issues timeline को आगे बढ़ा सकते हैं। यदि pilot में live payments/automated payout जरूरी हों, तो P0.5 और provider certification schedule को critical path मानें।

---

## 8. Go/No-Go Checklist

Launch से पहले owner को नीचे के सभी items के लिए evidence attach करना चाहिए:

- [ ] Backend provider smoke, Service tests और Superadmin tests pass; partner/customer suites भी pass।
- [ ] `list → detail → accept → complete` job loop PostgreSQL staging पर repeatable, atomic और audited।
- [ ] Production build में demo OTP/demo API/header/debug signing नहीं; production OTP server-side delivery verified।
- [ ] Customer और Partner Android artifacts production key से signed, 64-bit support verified, checksums/version recorded।
- [ ] Latest migrations production-like DB पर लागू; backup restore drill और upload persistence pass।
- [ ] Payment/webhook/payout/settlement scope, refund limitation और operational owner स्पष्ट।
- [ ] Superadmin में launch-critical data source connected; unsupported modules hidden/labelled।
- [ ] Privacy notice/terms/consent/retention, KYC/location/photo access policy और incident contact approved।
- [ ] CI release gate, deployment/rollback/monitoring/on-call और user support process तैयार।
- [ ] Physical-device test records और known-issues list owner-approved।

एक भी critical item unresolved हो तो recommendation **No-Go** है, या owner द्वारा formally documented reduced-scope pilot ही consider करें।

---

## 9. Evidence Index

### Core source/config

- Backend entry/config: `backend/src/server.js`, `backend/src/config/energy_service/env.js`, `backend/.env.example`
- Backend scripts/tests: `backend/package.json`, `backend/src/scripts/energy_provider/smoke.js`, `backend/src/scripts/energy_provider/smoke.cases.accept.js`
- DB migration set: `backend/database/energy_service/migrations/` (latest observed `055_precheckin_cancellation_recovery.sql`)
- Partner client: `energy_hub_app/src/navigation/RootNavigator.tsx`, `energy_hub_app/src/services/api.ts`, `energy_hub_app/src/config/demoBuild.ts`, `energy_hub_app/src/screens/auth/OtpScreen.tsx`
- Customer client: `service_admin_app/src/navigation/RootNavigator.js`, `service_admin_app/src/api/resources.js`, `service_admin_app/src/storage/secureStorage.js`, `service_admin_app/src/screens/auth/OTP/OTPVerificationScreen.js`
- Admin client/API: `superadmin/src/app/app.routes.ts`, `superadmin/src/app/features/admin/pages/`, `backend/src/apps/superadmin/console-api/`
- Android signing/ABI: `energy_hub_app/android/app/build.gradle`, `service_admin_app/android/app/build.gradle`
- API/deployment guidance: `README.md`, `backend/README.md`, `superadmin/proxy.conf.json`
- Disconnected admin examples: `superadmin/src/app/features/admin/pages/invoices/invoices-page.html`, `.../amc/amc-page.html`, `.../disputes/disputes-page.html`, `.../settings/settings-page.ts`, `.../projects/projects-page.html`, `.../repair/repair-page.html`

### Current/dated evidence files

- Build logs: `eh_build.log`, `energy_hub_app_build.log`, `sa_build.log`
- Current project notes, used as context not proof: `TODAY_UPDATES_2026-12-28.md`, `PROJECT_CONTEXT.md`, `DEEP_PROJECT_AUDIT.md`, `PHASE_2_FRONTEND_PROGRESS.md`
- APKs: `apk_v0.7/`; local Android outputs under each app’s `android/app/build/outputs/apk/`
- Git state at audit start: `2976617` (`rohit47`); working tree already contained untracked `apk_v0.7/EnergyHub-Partner-v0.7-armv7-live-devotp.apk`. यह user artifact untouched रखा गया; report के अलावा application source/config/existing documentation edit नहीं की गई।

---

## अंतिम निष्कर्ष

GravityHub में वास्तविक engineering investment और कई production-minded controls हैं; यह केवल static UI mock नहीं है। फिर भी **feature presence ≠ verified operation**। आज के reproducible results में partner job acceptance, Superadmin test drift, Android release signing/ABI और live operational evidence की कमी स्पष्ट है। Owner के लिए सही अगला कदम “और features जोड़ना” नहीं, बल्कि **scope freeze → core job loop green → production-grade build/config → staging integrations/data safety → measured pilot** है।

**वर्तमान निर्णय:** Public/commercial production launch के लिए **No-Go**। सीमित internal demo चल सकता है; supervised pilot तभी जब P0 gates पास हों और unsupported payment/admin modules स्पष्ट रूप से scope से बाहर हों।
