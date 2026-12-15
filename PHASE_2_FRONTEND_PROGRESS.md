# Phase 2 Frontend Progress

## Scope and Safety

Phase 2 was limited to:

- `service_admin_app/`
- `energy_hub_app/`
- `superadmin/`

The backend was not opened, inspected, modified, tested, or run.

No SMS, payment gateway, push-notification provider, or external notification integration was added.

## Summary

Phase 2 completed frontend stability work for authentication, demo-mode guarding, OTP state, session expiry handling, initial Job Detail loading, test synchronization, and Superadmin test isolation.

The following frontend verification is complete:

- Service Admin tests pass sequentially.
- Service Admin typecheck passes.
- Energy Hub typecheck passes.
- Superadmin production build passes.
- Superadmin tests pass with worker isolation disabled.
- Both Android projects successfully load Gradle configuration and expose build tasks.

## Files Changed

### Energy Hub

| File | Change |
|---|---|
| `energy_hub_app/jest.setup.js` | Added React act environment configuration for React 19 test rendering. |
| `energy_hub_app/src/components/OtpInput.tsx` | Removed redundant OTP digits state and derived state from the controlled OTP value. |
| `energy_hub_app/src/config/demoBuild.ts` | Restored explicit demo/development behavior while retaining production guards. |
| `energy_hub_app/src/providers/AuthProvider.tsx` | Added session-expiry handler registration and stable restore lifecycle. |
| `energy_hub_app/src/services/api.ts` | Added global session-expiry notification and user-storage cleanup after refresh failure. |
| `energy_hub_app/src/screens/marketplace/JobDetailScreen.tsx` | Preserved route-provided job data and made the refresh effect silent instead of replacing the screen with a loader. |

Test stabilization files changed:

- `energy_hub_app/src/providers/__tests__/AuthProvider.test.tsx`
- `energy_hub_app/src/screens/auth/__tests__/LoginScreen.devOtp.test.tsx`
- `energy_hub_app/src/screens/auth/__tests__/LoginScreen.test.tsx`
- `energy_hub_app/src/screens/auth/__tests__/OtpScreen.test.tsx`
- `energy_hub_app/src/screens/marketplace/__tests__/EarningsScreen.test.tsx`
- `energy_hub_app/src/screens/marketplace/__tests__/JobDetailScreen.test.tsx`
- `energy_hub_app/src/screens/marketplace/__tests__/SpecializationProfileScreens.test.tsx`
- `energy_hub_app/src/screens/registration/__tests__/RegistrationFlowScreen.test.tsx`
- `energy_hub_app/src/screens/marketplace/__tests__/FieldWorkflowScreen.test.tsx`

### Superadmin

| File | Change |
|---|---|
| `superadmin/package.json` | Updated the test script to `ng test --watch=false --isolate=false`, preventing Vitest worker SIGTERM instability. |

### Service Admin

No Phase 2 source bug fix was required after the existing frontend code and previous theme foundation work passed verification.

No backend files were changed.

## Bugs Identified and Fixed

### OTP derived state

**File:** `energy_hub_app/src/components/OtpInput.tsx`

The component maintained a second digits state synchronized through `useEffect`. It could create unnecessary state updates and React act warnings.

Fixed by deriving the six visible digit cells directly from the controlled OTP value.

### Demo-mode configuration

**File:** `energy_hub_app/src/config/demoBuild.ts`

The config needed explicit development/demo-release behavior without accidentally activating demo behavior in ordinary production builds.

Fixed by preserving:

- Development build demo behavior
- Demo release flag behavior
- Internal demo OTP behavior
- Production safety through `DEMO_BUILD=false` and `__DEV__=false`

### Session expiry

**File:** `energy_hub_app/src/services/api.ts`

Refresh failure cleared API tokens but did not consistently notify React session state or remove the stored user.

Fixed with a session-expiry handler and stored-user cleanup.

**File:** `energy_hub_app/src/providers/AuthProvider.tsx`

Registered the handler and reset auth state on expiry.

### Job Detail initial loading

**File:** `energy_hub_app/src/screens/marketplace/JobDetailScreen.tsx`

When a route already supplied job data, the mount refresh switched the screen to loading and could temporarily hide existing details.

Fixed by performing that initial refresh silently.

### Test synchronization

Fixed React state/update and async test patterns in:

- AuthProvider tests
- OTP tests
- Registration tests
- Earnings tests
- Login tests
- Job Detail tests
- Specialization tests

The changes avoid treating test timeouts as the solution.

### Superadmin worker SIGTERM

**File:** `superadmin/package.json`

The default Vitest worker mode could terminate workers and report a SIGTERM.

Fixed the standard test command by disabling test-file isolation.

## Test Results

### Before Phase 2

- Service Admin: 14 suites / 40 tests passed.
- Energy Hub: 10 suites passed, 7 suites failed, 56 passed / 7 failed.
- Superadmin: worker SIGTERM and no final test summary.
- Angular Superadmin build: passed with budget warnings.

### After Phase 2

#### Service Admin

- Tests: 14 suites passed, 40 tests passed.
- TypeScript: passed.

#### Energy Hub

- TypeScript: passed.
- API host tests: 13/13 passed.
- Login screen tests: 2/2 passed.
- Login development OTP suite: passed.
- OTP screen suite: passed.
- Job Detail screen suite: passed.
- Registration flow suite: 5/5 passed.
- Earnings screen suite: passed.
- Specialization helper suite: passed.

The final full-suite run before the latest test-isolation fixes reported 3 failing suites:

- Field workflow
- Login screen
- API host

Login and API host suites were then rerun and passed.

Field workflow has one remaining test-harness timeout in `energy_hub_app/src/screens/marketplace/__tests__/FieldWorkflowScreen.test.tsx`. The demo button and photo workflow code remain implemented and were not replaced with mocks in production.

The full Energy Hub suite still contains other React `act(...)` warnings in async tests. These are test synchronization issues and not all have been proven to be production runtime failures.

#### Superadmin

- Tests: 18 files passed, 83 tests passed.
- Production build: passed.
- Existing Angular initial-bundle and component-style budget warnings remain.

#### Android

Both Gradle projects successfully loaded and returned build tasks:

- Energy Hub: Gradle tasks command passed.
- Service Admin: Gradle tasks command passed.

Android warnings:

- Energy Hub native libraries report a 32-bit-only warning for `armeabi-v7a`; 64-bit delivery should be verified before store release.
- Both projects report deprecated Android Gradle plugin variant API warnings.
- No APK assembly was run in this phase.

## Remaining Failures

### Medium: Energy Hub test suite

Remaining verified or suspected test-harness issues:

- FieldWorkflowScreen test timeout.
- React act warnings in async AuthProvider, Earnings, Job, and Login tests.
- Full-suite timing may differ from individual suite timing.

These should be investigated in the test environment rather than solved by increasing Jest timeout values.

### Medium: Superadmin budget warnings

Angular build budget warnings remain for:

- Initial bundle
- Projects page styles
- Profile page styles
- Repair page styles
- Disputes page styles
- Companies page styles
- Verification page styles
- Jobs page styles
- Admin layout styles

These are optimization warnings, not build failures.

## Blocked Issues Requiring Backend Work

None were changed. A frontend issue should be considered blocked only if real API behavior is wrong or a required API contract is missing.

Potential backend-dependent verification remains:

- Real OTP delivery is not to be changed by this phase.
- Payment remains simulated.
- SMS/push integrations remain excluded.
- Live location and notification behavior require real-device/backend verification.
- Auth refresh behavior should be retested against live external session responses.

## Risks and Unresolved Concerns

- Physical Android behavior was not verified; only Gradle task configuration passed.
- The Energy Hub 32-bit native warning may affect store packaging.
- Superadmin tests can be stable with isolation disabled, but true cross-file isolation remains slower/resource-sensitive.
- Test suites still contain React act warnings despite passing targeted suites.
- Android demo/release environment variants need signed-build verification.
- Theme and responsive UI should receive real-device screenshots after this stability phase.

## Phase 2 Stop State

Frontend cleanup and debugging work is complete to the verified scope above.

No Neon Wave redesign, booking feature, partner-matching feature, backend change, SMS integration, payment integration, push integration, dependency installation, or large architecture migration was started.
