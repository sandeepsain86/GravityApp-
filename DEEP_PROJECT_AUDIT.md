# Deep Project Audit

Audit date: 2026-12-12

Scope: Service Admin React Native app, Energy Hub React Native app, Angular Superadmin UI, shared backend, Android configuration, tests, dependencies, and project documentation.

Status: Inspection-only. No application files or dependencies were modified.

## Executive Summary

The project is a multi-client electrical-services platform with:

- Customer/Service Admin React Native app in `service_admin_app/`
- Partner/operations React Native app in `energy_hub_app/`
- Angular administration UI in `superadmin/`
- Shared Node.js/Express backend in `backend/`
- PostgreSQL/MySQL-compatible database adapters and a unified startup path

Verified positive points:

- The Service Admin app has 14 passing Jest suites and 40 passing tests.
- Service Admin and Energy Hub both pass TypeScript checks.
- The Angular Superadmin production build completes successfully.
- The backend has broad unit and integration coverage.
- The shared backend has one startup server and multiple route namespaces.
- Authentication, refresh tokens, role gates, onboarding, job workflows, and theme providers exist in the relevant applications.

Verified problems:

- Energy Hub Jest currently has 7 failing suites and 56 passing tests out of 63 tests.
- Backend suite currently has at least one provider workflow failure: `approved expertise omits unselected skills within the same category`; the run reported 134 passed and 1 failed.
- Superadmin Jest/Vitest worker terminated with `SIGTERM` while running `jobs-page.spec.ts`.
- The project has two React Native applications with overlapping domains and slightly divergent dependency/API architectures.
- Demo mode handling is inconsistent across the mobile apps.
- Several settings/configuration routes are intentionally local or incomplete.
- A large amount of UI logic remains inside screen files instead of domain/reusable components.
- There are dormant or legacy files, especially in Service Admin Marketplace and an old monolithic marketplace implementation.
- Superadmin build has initial bundle and several component-style budget warnings.
- Android, tablet, keyboard, physical-device, and accessibility behavior still require real-device verification.

## 1. Project Structure

### Root layout

| Area | Purpose |
|---|---|
| `service_admin_app/` | Customer-facing React Native 0.87 app |
| `energy_hub_app/` | Partner-facing React Native 0.88 app |
| `backend/` | Shared Express API and database migration/workflow logic |
| `superadmin/` | Angular 22 web administration console |
| `bundle_full.js`, `bundle_test.js` | Large generated or bundled files; purpose should be documented |

### Service Admin structure

- Screens: `src/screens/`
- Shared UI: `src/components/`
- Navigation: `src/navigation/`
- API: `src/api/`
- Context/hooks: `src/context/`, `src/hooks/`
- Flows: `src/flows/`
- Theme/preferences: `src/theme/`, `src/storage/`
- Utilities: `src/utils/`

Assessment: the structure is generally understandable and feature-oriented. The largest weakness is that business orchestration is spread across `screens/`, `flows/`, and API helpers rather than a consistent application/domain layer.

### Energy Hub structure

- Screens: `src/screens/`
- Providers: `src/providers/`
- Navigation: `src/navigation/`
- API/services: `src/services/`
- Shared components: `src/components/`
- Registration utilities: `src/utils/`

Assessment: the app is newer and more TypeScript-oriented, but screen files are large and provider/navigation logic carries substantial orchestration.

### Superadmin structure

- Angular feature pages live under `src/app/features/admin/pages/`
- Shared API/auth/theme services live under `src/app/core/`
- Lazy-loaded routes are used for most admin pages

Assessment: structure is appropriate for an Angular feature module architecture, but settings and module pages contain local-only state that is not connected to backend persistence.

### Backend structure

- Unified entry point: `backend/src/server.js`
- Provider API: `backend/src/apps/energy_provider/`, `backend/src/routes/energy_provider/`
- Service Admin API: `backend/src/apps/energy_service/`, `backend/src/routes/energy_service/`
- Shared superadmin: `backend/src/apps/superadmin/`
- Shared database setup: `backend/src/config/`, `backend/src/db/`
- Data migrations: `backend/database/`

Assessment: a shared server is sensible, but route namespaces, legacy console implementations, and provider/service code coexist and need stronger module boundaries.

## 2. Existing Modules

### Service Admin modules

| Module | Implementation |
|---|---|
| Authentication | Welcome, Login, Register, OTP |
| Onboarding | Company, Profile, Sites |
| Dashboard | Operations, metrics, jobs, recommendations |
| Emergency | Emergency request and confirmation |
| Quick Service | Category, fields, site, review, completion |
| Jobs | History, detail, tracking |
| AMC | List, contracts, request, reschedule, confirmation |
| Repair | Device, make, fault, details, scope, logistics, tracking |
| Projects | Category, type, details, review, completion |
| Marketplace | Home, category, product, cart, checkout, order, tracking |
| Support | AI/help support, expert scheduling |
| Notifications | Notification list and read state |
| Compliance | Certificates/compliance records |
| Security/Sessions/API keys | Account controls |
| Appearance | Theme selection |

### Energy Hub modules

| Module | Implementation |
|---|---|
| Authentication | Get started, login, OTP, role select, registration |
| Registration | Personal, professional, documents, bank, service area |
| Dashboard | Role-specific dashboard |
| Job marketplace | Open jobs, active jobs, detail, accept/decline |
| Field workflow | Check-in, location, diagnosis, parts, estimate, photos, completion |
| Delivery | Open deliveries, arrival, completion |
| Workshop | Repair/panel requests and queues |
| Supplier marketplace | Catalog, product management, inventory |
| Earnings | Summary, disputes |
| Schedule | Day plans and milestone payments |
| Communications | Masked call, messages, block/report |
| Profile | Partner profile, referral, specializations |
| Notifications | Notification list |

### Superadmin modules

Dashboard, analytics, profile, notifications, live monitor, jobs, repair, projects, inventory, partner verification, disputes, directory, companies, AMC, finance, invoices, customer-panel control, users/roles, activity, and settings.

### Backend modules

- `energy_provider` at `/api/v1`
- `energy_service` at `/api`
- Website contact API at `/api/website`
- Legacy superadmin routes at `/api/superadmin`
- Superadmin console at `/api/superadmin/console`
- Shared health and customer configuration endpoints

## 3. Screen Inventory

### Service Admin screen inventory

**Verified high-level reachability**

- `Welcome`, `Login`, `Register`, `OTPVerification`
- `CompanyDetails`, `Sites`, `Profile`, `OnboardingComplete`
- `Dashboard`
- `Emergency`, `EmergencyConfirmation`, `EmergencyTracking`
- `QuickServices` nested workflow
- `Jobs` nested workflow
- `AMC` nested workflow
- `Projects` nested workflow
- `Marketplace` nested workflow
- `RepairCenter` nested workflow
- `Notifications`, `Compliance`, `Field`
- `Expert`, `HelpSupport`
- `Company`, `SitesList`, `ProfileSettings`
- `Security`, `APIKeys`, `Sessions`, `Appearance`, `License`

Potential issue: `MarketplaceScreen.js` is exported but is not registered or referenced by the current `MarketplaceNavigator`; the app uses split marketplace screens instead.

Priority: Medium

**Why it matters:** dead or duplicate implementation increases maintenance cost and can hide unfinished behavior.

**Recommended solution:** remove or clearly archive it only after confirming it is not used externally; keep the split navigator as canonical.

### Energy Hub route inventory

Splash, Get Started, Login, OTP, Role Select, Register, Personal Info, Status, Home, Jobs, Job Detail, Masked Call, Messages, Delivery, Incoming Hardware, Workshop Job Detail, Supplier Catalog, Product Form, Earnings, Schedule, Admin Schedule, Partner Profile, Referrals, Notifications, Help Support, Specializations, Job Completed, and Workshop.

Potential issue: registration, status, and authenticated screens are rendered conditionally as flat stack route groups rather than an explicit state machine. Transitions depend on effects and route-reset logic.

Priority: High

**Why it matters:** role changes, preview roles, post-login routes, registration state, and stale navigation state can race.

**Recommended solution:** centralize authentication/role/registration state in a finite navigation state machine or a typed route resolver.

## 4. Duplicate File Report

### Verified canonical/duplicate cases

| Files | Finding | Priority |
|---|---|---|
| `service_admin_app/src/screens/app/Marketplace/MarketplaceScreen.js` and `src/screens/app/Marketplace/*Screen.js` | `MarketplaceScreen.js` is a dormant monolithic implementation; split screens are registered by `MarketplaceNavigator.js`. | Medium |
| `service_admin_app/src/components/AuthCanvas.js` and the Login/OTP/Register custom cards | AuthCanvas is intentionally used for Welcome and provides shared switch UI; auth form cards duplicate visual code and should share themed primitives. | Low |
| `service_admin_app/src/screens/app/Jobs/JobsScreen.js` and `src/screens/app/Dashboard/DashboardScreen.js` job filtering | Jobs filtering/status business logic is repeated with small differences. | Medium |
| `service_admin_app/src/theme/tokens.js` and `src/components/` hardcoded values | Centralization exists, but hardcoded values still remain in older components/screens. | High |
| `energy_hub_app/src/components/theme.ts` and screen-local styles | Theme centralization exists, but many StyleSheet definitions are regenerated or contain direct color values. | High |
| `backend/src/apps/energy_service/app.js` and `backend/src/server.js` | Both define Express service-app startup behavior. Unified server is canonical, while standalone app is used primarily for test/separation. | Medium |
| `backend/src/apps/energy_provider/index.js` and unified `backend/src/server.js` | Provider app has standalone startup and unified startup. This is intentional but can drift. | Medium |
| `backend/src/apps/superadmin/console/` and `backend/src/apps/superadmin/console-api/` | Two superadmin implementations coexist: legacy/common console and newer structured console API. | High |
| `backend/src/routes/superadmin/` and `backend/src/apps/superadmin/console-api/` | Legacy `/api/superadmin` routes and new `/api/superadmin/console` APIs overlap conceptually. | High |
| `backend/src/db/energy_provider/` and `backend/src/config/energy_service/db.js` | Separate database adapters by module are necessary temporarily, but they require one authoritative schema/integration policy. | High |

### Genuinely separate concepts

- Two React Native apps are intentionally separate clients, not duplicates.
- Customer, Partner, and Superadmin authentication are intentionally role-specific.
- Split Service Admin marketplace screen files are intentionally separate flows.
- Provider and Service Admin backend route groups are intentionally separate API namespaces.

## 5. Dependency and Library Report

### Service Admin

Key packages:

- React 19.2.3
- React Native 0.87.1
- React Navigation 6
- Keychain, Config, Safe Area, Screens
- Document picker, photo picker/cropper, image resizer
- Geolocation, FS, WebView
- Jest 30.5.2
- TypeScript 6.0.3

Risks:

- React Native 0.87 and TypeScript 6 are very recent; compatibility should be locked and regression-tested.
- React 19.2.3 should be verified against the exact React Native 0.87 peer requirements.
- `react-native-image-crop-picker` and `@bam.tech/react-native-image-resizer` overlap somewhat with `react-native-fs` and document-photo utilities.
- No Reanimated dependency is currently present, so premium animation features would require an explicitly compatible Reanimated package later.
- `eslint` remained running in a broad repository scan and required stopping; no output means there may be expensive lint traversal or hanging process behavior.

Recommendation: keep only one image crop/resize/document strategy after usage is mapped. Do not add Reanimated or animation libraries until a package compatibility Phase is complete.

### Energy Hub

Key packages:

- React 19.3.0
- React Native 0.88.1
- React Navigation 7
- Axios
- AsyncStorage
- Keychain
- Image picker
- Geolocation
- Web
- Testing Library

Risks:

- React Navigation 7 is newer than Service Admin's React Navigation 6; architecture patterns differ.
- React Native 0.88 and React 19.3.0 may have compatibility/runtime differences with the older Service Admin app.
- Both `react-native-keychain` and `@react-native-async-storage/async-storage` store different types of secrets/preferences. This is acceptable only if ownership is documented.
- `react-native-web` is installed even though Android is the primary target. It is not inherently a problem but it must be audited for build size and web support.
- Axios is active in Energy Hub; native fetch is used in Service Admin. Two HTTP patterns are acceptable during migration but not ideal long-term.

Recommendation: retain Axios here if it remains the only HTTP client. Do not add a second state-management library yet.

### Superadmin

Key packages:

- Angular 22.2
- Chart.js
- RxJS
- Vitest
- jsdom

Risks:

- `npm ls` reports extraneous `@napi-rs/canvas` and `pdfjs-dist` packages in `superadmin/node_modules`. These are not declared in `package.json`.
- Angular packages are internally aligned at 22.2.x, but exact lockfile/CI audit is needed.
- Chart.js is appropriate if used; no major replacement is needed.

### Backend

Key packages:

- Express 4 and aliased Express 5 package
- Helmet
- CORS
- rate-limit
- PostgreSQL and MySQL adapters
- JWT/Argon2/Bcrypt
- Zod
- PDFKit
- Nodemailer

Risks:

- `express5` is declared but no source import was found. It appears unused.
- MySQL2 is present and implemented by provider database adapter, so it is not definitely unused.
- `bcryptjs` and `argon2` are both present; only one password implementation should be the canonical implementation.
- `fs-extra` usage should be confirmed.
- Production payment/SMS dependencies require secret configuration and physical-provider testing.

## 6. Architecture Assessment

### Component architecture

Good:

- Reusable UI components exist in both React Native apps.
- React Native apps use typed navigation in Energy Hub.
- Contexts/providers are used for auth and theme.
- Angular uses standalone/lazy-loaded feature components.

Weaknesses:

- Screens own data loading, navigation, validation, and presentation.
- Theme behavior is partially centralized but many direct colors remain.
- State mutation is scattered through `useState` in individual screens.
- No app-level error boundary was verified.
- Offline behavior differs among the three clients.
- API error normalization is inconsistent between Axios and fetch clients.

Priority: High

### Proposed clean structure

Keep existing architectural families, but add explicit layers:

```text
src/
  app/
  features/
  domain/
  data/
  state/
  navigation/
  design-system/
  services/
  config/
  test/
```

Do not begin this migration until screen dependencies and route contracts are mapped. It should be incremental.

## 7. API and Backend Pipeline Assessment

### Shared backend

The shared server:

- Initializes database infrastructure
- Runs migrations
- Initializes superadmin
- Starts cleanup/background timers
- Adds unified middleware
- Mounts four API namespaces
- Adds not-found and error handlers

Risk: startup performs several database and password warm-up operations before listening. Failure output is sanitized, but health and partial-start behavior should be tested.

Priority: High

### Service Admin API

- Native `fetch`
- 20-second default timeout
- 120-second attachment timeout
- Configurable fallback URLs
- Refresh-token session recovery
- Optional demo mock fallback

Verified risk: the mock fallback is now restricted to demo mode in the recent implementation, but demo mode consistency must remain audited in future builds.

### Energy Hub API

- Axios with 30-second timeout
- Authorization interceptor
- 401 refresh logic
- Secure storage token persistence

Potential risk: refresh failure calls `clearToken()` but may not globally reset React navigation/auth state. This depends on each caller/provider handling the rejected request.

Priority: High

### Backend fallback behavior

Mock fallback should not replace real modules in production.

Verified:

- Service Admin offline fallback only works for mock-mapped paths and is demo-gated.
- Energy Hub demo mode currently uses `__DEV__ || global.__DEMO_BUILD__`; `DEMO_BUILD` is not the only gate in `DEMO_MODE_ENABLED`.
- Backend rejects demo headers unless `DEMO_MODE_ENABLED=true`.

Priority: Critical

**Recommended solution:** use one explicit demo-mode flag contract across both mobile apps and backend, and block demo mode in production builds regardless of `__DEV__` or global flags.

## 8. Navigation Flow Assessment

### Service Admin

`AppNavigator` owns the root stack and bottom dock.

Verified risks:

- Dock content receives a fixed `74 + inset.bottom` content offset.
- The active-route calculation maps unknown nested routes to Dashboard.
- Multiple nested stacks preserve independent navigation histories.
- The bottom dock remains active while deep screens run.

Priority: Medium

### Energy Hub

The root navigator switches route groups based on loading/auth/role.

Verified risks:

- Navigation reset is driven by `currentRoute?.name`, role, auth, and `postLoginRoute`.
- Admin and partner route groups are mutually exclusive.
- Preview role can affect UI while the actual authenticated user remains a different role.
- `useEffect` dependencies include mutable route state and could repeat reset behavior.

Priority: High

### Superadmin

Angular routing is feature-oriented and guards dashboard and operations pages by permissions.

Potential risk: redirect-only routes such as partner-app/activity/settings rely on redirect behavior or missing backend-backed persistence.

Priority: Medium

## 9. UI/UX Assessment

### Verified UI issues

- Hardcoded colors remain outside central theme tokens in the Login/OTP/Register, Splash, and older onboarding/component files.
- Theme architecture is more complete in recent Service Admin work, but not every component is fully theme-adaptive.
- Dashboard 320/360 header behavior requires actual-device validation.
- Tablet grids exist only in a few selected screens.
- Fixed 220px live-map height and fixed-size icons/cards reduce flexibility on small screens.
- Bottom dock can compete with nested-screen footers.
- Keyboard behavior uses custom measurement and must be verified on Android devices.
- Safe-area handling differs across apps and components.

### Missing UI states

Potential missing or weak states include:

- Skeleton coverage is inconsistent.
- Error banners are not standardized across every module.
- Empty-state data differs across modules.
- Retry semantics differ among API calls.
- Unsaved-navigation confirmation is not clearly standardized.
- Offline mode has inconsistent UI.

## 10. Error and Debugging Report

### TypeScript

- Service Admin: passed
- Energy Hub: passed
- Superadmin: production build passed

### Tests

- Service Admin: 14 suites, 40 tests passed
- Energy Hub: 10 suites passed, 7 failed; 56 passed, 7 failed
- Backend: provider/superadmin stage reported 134 passed, 1 failed
- Superadmin: worker SIGTERM, no final test summary

### Energy Hub failing tests

At least these suites exceed the 5-second test timeout:

- `src/screens/marketplace/__tests__/JobDetailScreen.test.tsx`
- `src/screens/marketplace/__tests__/SpecializationProfileScreens.test.tsx`
- `src/screens/registration/__tests__/RegistrationFlowScreen.test.tsx`
- `src/screens/auth/__tests__/OtpScreen.test.tsx`
- `src/screens/auth/__tests__/LoginScreen.devOtp.test.tsx`
- `src/screens/marketplace/__tests__/EarningsScreen.test.tsx`
- `src/providers/__tests__/AuthProvider.test.tsx`

The OTP test also reports state updates outside `act(...)`, indicating test synchronization problems.

Priority: High

### Backend failing test

- `approved expertise omits unselected skills within the same category`

Priority: High

### ESLint

The earlier broad `eslint .` process did not finish during this audit. It is likely affected by scanning a large native/generated dependency/workspace surface, not just source. The dedicated targeted lint run may also be slowed by local process and parser behavior.

Priority: Medium

**Recommended solution:** add scoped lint scripts, ignore native/build/test-output directories correctly, and establish one CI lint command.

### Android risks

- Both apps mix RN CLI native projects and Expo metadata.
- `app.json` exists in Service Admin; it should not be assumed to control a React Native CLI build without Expo tooling.
- Physical-device loopback handling differs across apps.
- Release signing is documented as debug signing for local builds.
- Android 7/API 24 may conflict with newer React Native/native dependencies.
- Native module autolinking and Gradle configuration require clean-build verification.

Priority: Critical

### Build/security risks

- `.env` and demo/release environment files exist in the repository workspace. Confirm secrets are not committed.
- Backend uses local plus shared secrets, including JWT, SMS, payment, and SMTP values.
- Superadmin initial credentials are environment-driven.
- Private uploads are separated conceptually, but static route exposure must remain audited.

Priority: Critical

## 11. Testing Report

### Coverage exists

- Service Admin: flow and screen unit tests
- Energy Hub: navigation, provider, auth, registration, marketplace, and utility tests
- Backend: extensive unit/integration tests
- Superadmin: Angular specs for routing/pages/services

### Major coverage gaps

- Physical-device navigation and responsive layouts
- Web and tablet layouts
- Android release APK clean build
- Native module integration
- Refresh-token race conditions
- Session expiration and logout-all behavior
- API fallback and network-loss behavior
- Payment webhook completion
- Live-location cleanup and stale-location behavior
- Concurrency and duplicate job acceptance
- Theme persistence and app restart behavior
- Accessibility audits
- E2E navigation through complete workflows

## 12. Missing Screens and Features

No major customer navigation route appears obviously missing in the registered Service Admin stacks.

Suspected incomplete areas:

| Area | File evidence | Priority |
|---|---|---|
| Superadmin settings persistence | `superadmin/src/app/features/admin/pages/settings/settings-page.ts` contains only local state and a TODO. | High |
| Partner app activity module | Superadmin route redirects partner-app/module activity rather than a dedicated implementation. | Medium |
| Superadmin legacy/new API split | Both legacy and console API implementations coexist. | High |
| Service Admin marketplace legacy implementation | Dormant monolithic `MarketplaceScreen.js`. | Medium |
| Offline data strategy | Limited fallback and cache behavior; no comprehensive offline queue. | High |
| Error boundaries | No React Error Boundary was verified in either mobile app. | High |
| Push notification infrastructure | Notification APIs/screens exist, but native push registration was not verified. | High |
| Production signing | README identifies debug signing for local release APKs. | Critical |

## 13. Technical Risks

| Priority | Risk |
|---|---|
| Critical | React Native/Android compatibility at React Native 0.87/0.88 and native modules |
| Critical | Production signing and secret management |
| Critical | Demo mode can accidentally diverge across mobile and backend |
| High | Energy Hub test suite has widespread timeout failures |
| High | Backend expertise workflow test fails |
| High | Duplicate/legacy superadmin implementations |
| High | Two database adapters and one unified database need ownership clarity |
| High | Refresh session and role-navigation races |
| High | Superadmin settings have no backend persistence |
| High | No verified React error boundaries |
| Medium | Bundle/style budget warnings |
| Medium | Hardcoded UI colors |
| Medium | Broad ESLint behavior |
| Low | Extra extraneous Superadmin node modules |

## 14. Recommended Improvements

1. Establish a single release/demo configuration contract.
2. Add app-level error boundaries and standardized API error objects.
3. Separate mobile auth session state from navigation state.
4. Use one password implementation and document database/adapter ownership.
5. Migrate Service Admin and Energy Hub to one HTTP client pattern.
6. Consolidate legacy Superadmin routes and console implementations.
7. Centralize all theme tokens and remove remaining direct colors.
8. Fix the Energy Hub 5-second test timeouts and `act(...)` warnings.
9. Fix or isolate the backend expertise-filter failure.
10. Add scoped lint and test scripts.
11. Add CI clean Android builds for both mobile apps.
12. Add E2E tests for onboarding, OTP, job acceptance, payment, and role switching.
13. Add tablet and 320/360 width responsive tests.
14. Add native push notification architecture only after current flows are stable.
15. Add production release signing and secret rotation documentation.

## 15. Prioritized Development Roadmap

### Phase A: correctness and stability

- Fix backend expertise test failure.
- Stabilize Energy Hub test suite and act warnings.
- Superadmin worker/test stability.
- Explicit demo-mode guards.
- Session refresh/logout race fixes.
- Android clean build verification.

### Phase B: architecture hardening

- Consolidate Superadmin APIs.
- Define database/adapter ownership.
- Standardize API/error/loading patterns.
- Add error boundaries.
- Separate domain logic from React screen components.

### Phase C: foundation UX

- Complete theme token migration.
- Standardize empty/loading/error states.
- Responsive layouts for phones/tablets.
- Safe-area and keyboard testing.
- Accessibility pass.

### Phase D: future features

- Premium dark/light themes
- Glassmorphism and bento layouts
- Reanimated
- Partner matching
- Live location
- Notifications
- Payment integration
- Future service booking

These features are not ready until the correctness and architecture phases are complete.
