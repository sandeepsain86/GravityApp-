# PROJECT_CONTEXT.md — GravityHub / Energy Hub (Zypli)

> **AI assistant: is file ko sabse pehle poora padho, phir kaam shuru karo.**
> Yeh project ka central guide hai: project kya hai, flow kaisa hai, UI kaisa hai, kya verify hua, kya baaki hai, aage kya karna hai.
> Source of this version: project guide (checkout `e0a92ba`, `origin/dev`, 29 Nov 2026) + 2 Zypli HTML prototypes.
> **Is file ke bahut saare claims abhi code se verify NAHI hue.** Pehla kaam code audit hai (Section 10).

---

## 0. AI ke liye rules (zaroor follow karo)

### GOLDEN RULE
> **AI must never assume that a feature is complete just because its screen, API route, or database table exists.
> Trace the complete flow from frontend → API client → backend route → controller/service → database, and verify the actual
> response and status transitions before marking it complete.**

### Baaki rules
1. Kaam shuru karne se pehle poori file padho, khaas kar Section 9 (Status) aur Section 10 (Next Tasks).
2. Kaam ke baad file update karo: status level badlo (Section 9 legend), changelog (Section 12) mein date + kya kiya + files + evidence likho.
3. **Evidence ke bina level upar mat karo.** Evidence = command output, test result, API response, ya kaunsi file/line trace ki.
4. Mock/demo ko real mat likho. Mock ho to `PARTIAL` + `MOCK` likho.
5. Ek baar mein ek task: Section 10 ka sabse upar wala unfinished item (jab tak user kuch aur na bole).
6. Kaam ke baad typecheck/tests chalao (Section 11), fail ho to chhupao mat, changelog mein likho.
7. Secrets (`.env`, API keys, DB password, SMS/email keys) kabhi hard-code ya commit mat karo.
8. UI ke liye Section 6 ke design tokens use karo.
9. File aur code mein farak ho to **code sach hai**; file theek karo aur changelog mein likho.
10. Jo business rule `PROPOSED` hai (Section 4), use code audit se confirm karo ya user se pucho. Chupchap final mat maano.
11. User Hinglish (Roman script) mein baat karta hai — jawab simple Hinglish mein. Code/comments/commits English mein.

---

## 1. Project ek line mein

GravityHub (prototype/brand naam: **Zypli**) industrial plants aur businesses ko electrical/automation maintenance aur field-service providers se jodta hai.

- **Customer side** = kaam *mangwana* (emergency, repair, AMC, installation, parts).
- **Partner side** = kaam *deliver karna* (job accept, site visit, workshop repair, panel making, supply, delivery).
- **Backend** = data, jobs, accounts, business logic.
- **Superadmin console** = platform operators ke liye Angular web UI (Section 4.7).

---

## 2. Repository structure

| Folder | Kya hai | Tech |
|---|---|---|
| `service_admin_app/` | **Customer/company mobile app** (NOT superadmin) | React Native CLI, mostly JS |
| `energy_hub_app/` | **Partner/provider mobile app** | React Native CLI, TypeScript |
| `backend/` | Shared API server | Node.js, Express, PostgreSQL |
| `superadmin/frontend/` | Platform operator web console | Angular |

| Cheez | Service Admin app | Energy Hub app |
|---|---|---|
| Users | Factory/company maintenance, purchase, site staff | Service/repair partner, panel maker, supplier, delivery, admin branch |
| API base | `/api` | `/api/v1` |
| Prototype | `zypli-customer-panel-MARKETPLACE.html` | `zypli-partner-app-MARKETPLACE.html` |

### Backend modules
| Module | Prefix | Used by |
|---|---|---|
| Energy Hub / provider | `/api/v1` | Energy Hub app |
| Energy Service | `/api` | Service Admin app |
| Website | `/api/website` | Website/contact |
| Superadmin | `/api/superadmin` | Admin ops |
| Superadmin console | `/api/superadmin/console` | Angular console |

### Important files
- Backend: `backend/src/server.js`, `src/routes/`, `controllers/`, `services/`, `backend/database/energy_service/` (schema/migrations), `backend/tests/`
- Service Admin: `src/navigation/RootNavigator.js`, `src/api/resources.js`, `src/flows/`, `src/screens/`
- Energy Hub: `src/navigation/RootNavigator.tsx`, `src/services/api.ts`, `src/screens/`
- Docs: root `README.md`, `service_admin_app/README.md`, `backend/README.md`

### Feature trace method
screen → API helper/resource → URL + body → backend route → controller/service → DB schema/migration → test → actual response + status change.

---

## 3. End-to-end product flow (intended)

```
Customer registers → company/GST submit → SUPERADMIN approves  → account active
Partner registers  → profile/docs/KYC    → SUPERADMIN approves  → partner active
        │
Customer creates request (Emergency / Quick Service / AMC / Repair / Project / Marketplace order)
        ▼
     BACKEND creates job → matching → eligible partners see it
        ▼
Partner accepts → (on the way) → GPS check-in → work → complete
        ▼
Customer tracks status; Superadmin monitors jobs, payments, complaints
```

> Yeh intended flow hai. Live SMS, real users, deployed DB ke saath end-to-end verify nahi hua.

---

## 4. Business rules

Tags: **FROM-GUIDE** = project guide/prototype mein dikha. **PROPOSED** = guide mein defined nahi tha; sensible default hai, **code audit/user confirm ke baad hi final**.

### 4.1 Customer features (FROM-GUIDE / prototype)
- **Emergency:** severity/SLA select (e.g. *30 min — Critical*), site select, ID `EC-IND-0xxxx`.
- **Quick Services:** Electrician / PLC / VFD → work type → make → site → confirm → "finding partner" → "assigned".
- **Repair Center:** device (VFD, PLC, HMI, SCADA, Servo…) → brand → power → scope (`Repair Only` / `Repair + Install` / `Full Service`) → site → logistics → confirm. Power: `HP = kW/0.746`, `kW = HP×0.746`, round to 0.5. Field engineer ka repair suggestion accept karne par equipment details auto-fill.
- **AMC:** `new | renew | reschedule`; IDs `AMC-REQ/RNW/RSC-…`; site assessment sirf new ke liye; quote ~48 hours expectation.
- **New Work/Projects:** electrical, automation, cabling, plant, panels (MCC/VFD/control/DB/APFC), earthing, PLC, VFD, HMI, servo, cable, fiber, LAN, machine, full plant, relocation → docs → confirm.
- **AI Chat:** prototype mein keyword-based (F0001/overcurrent → VFD booking; plc/program → PLC booking).
- **Marketplace:** category, brand filter, product (price, stock, supplier), cart, site, checkout, order confirmed, My Orders, tracking. Prototype total = `Σ(price×qty) + ₹99`. **Payment MOCK.**

### 4.2 Partner features (FROM-GUIDE / prototype)
- **Roles:** Service partner, Repairing partner (workshop), Panel maker, Supplier, Admin branch, Delivery (flag).
- **Onboarding:** Personal → Professional → Documents → Service Area (+travel radius) → Review → Status.
- **Service job:** request card (countdown) → accept/decline → GPS check-in → workflow (5 steps, progress = done/5) → complete.
  - Check-in ke baad partner **busy**: job complete tak naye service/delivery notifications band.
  - **AI diagnosis** (prototype): findings+tags → 3 lines: root cause, kya site par abhi fix ho sakta hai (parameters/fuse/cable only, **component replacement nahi**), workshop repair chahiye ya nahi.
  - Complete par "recommend workshop repair" → customer ko repair suggestion.
- **Repair stages:** `Received → Diagnosing → Repairing → Ready → Dispatched` (+ workshop capacity).
- **Panel maker stages:** `Received Requirements → Design/Quote → Fabricating → QC → Dispatched` (+ capacity).
- **Delivery:** eligible = `isDeliveryPartner && verified && !busy`; ~42s timer, timeout par auto-assign kisi aur ko; flow: arrival → pickup photo → leg 2 → drop → complete.
- **Supplier:** catalog add/edit/delete, filter, inventory, earnings.
- **Masked call:** numbers hidden, call platform ke through.
- **Location:** Approved service partners online aur free hone par sirf app **foreground** mein matching GPS share karte hain; offline, busy, ya background hote hi updates rukte hain. Active checked-in jobs ka customer tracking alag flow hai.

### 4.3 Hard rules
- Permission/role enforcement **backend par**; UI hide security nahi.
- Service Admin `__offline: true` response real saved record nahi.
- `/api` aur `/api/v1` mix mat karo.
- Screens API client/resource ke through hi backend se baat karein.

### 4.4 Customer account approval flow — backend implemented; device E2E pending
New Service Admin companies are approved on creation, so a customer can request a service without waiting for Superadmin approval. Existing rejected/suspended company states are not rewritten. Company approval controls remain available for Superadmin review, and GSTIN review is manual; external GST verification is not integrated.

Energy Hub partner application/KYC approval remains separate and is still required before a partner can receive or accept service offers. Mobile registration and real-device flows remain unverified.

### 4.5 Job assignment logic — verified implementation snapshot
- Customer Quick Service creation ab `service_requests` aur `energy_provider.jobs` ko ek PostgreSQL transaction mein publish karta hai; dono records `QS-YYYY-NNNNNN` reference se linked hain.
- Energy Hub dispatch fresh foreground GPS (`<=2 min`, accuracy `<=200m`) se straight-line distance rank karta hai; approved expertise, service-area, partner travel-radius, and a 10 km maximum distance checks ke baad nearest available partner ko persistent 20-second offer deta hai. Decline/timeout/offline par queue next partner tak advance hoti hai; expiry worker restart ke baad bhi persisted offers process karta hai. Exact customer location sirf current unexpired offer recipient aur assigned partner ko milti hai; waiting partners ko nahi.
- Assignment, progress, completion aur customer cancellation request status/history ke saath sync hote hain. Customer ko Service Done screen par assigned-partner alert/polling milti hai; persisted in-app event bhi banta hai. OS push, road-network ETA, live PostgreSQL multi-instance race/load verification, and physical-device GPS behavior remain unverified.
- Foreground-only en-route GPS accepted job par distance estimate karta hai. Agreed indicative fees: ₹200 minimum visit + ₹12/km on arrival; en-route cancellation estimate is measured outbound distance plus an equal return distance at ₹12/km; before tracked travel the estimate is ₹0. A customer reviews/confirms the latest cancellation estimate, and the server rechecks it in the transaction. Missing/stale GPS is flagged incomplete; estimates are never automatically collected. These trip fees are not yet integrated into payment links; reasoned Superadmin trip-fee discounts are also not implemented. Existing completed-service Razorpay payment links, live credentials/webhooks and device payment journeys remain separate verification/integration work.
- Service request form requires a saved site with valid pinned coordinates; the customer can be directed to Manage Sites to add/update a missing pin. Partner acceptance leads through check-in, diagnosis, customer-approved estimate/parts, completion OTP and status synchronization. Accepted-job reassignment on partner cancellation is still undefined.
- Completed Quick Service jobs support one 1–5-star review from the requester or a company manager, with an optional comment capped at 1000 characters. Reviews are immutable, update the partner's average, and power the Superadmin ranked list/podium; migration 043 and the mobile flow have not yet been exercised against a configured staging database/device.

### 4.6 Job status lifecycle — actual fields and known limits
- Customer table `public.service_requests.status`: `draft → submitted → searching → assigned → scheduled → in_progress → completed`; `cancelled` aur `failed` bhi maujood hain.
- Partner table `energy_provider.jobs.status`: `open → accepted → in_progress → completed`; `cancelled`/`declined` side outcomes hain.
- Service job ka separate `jobs.stage`: `accepted → checked_in → diagnosed → parts_used → photos_done → completed`. Estimate ke baad partner `parts_used` tabhi record kar sakta hai jab customer quote approve kare; rejection ke baad revised quote bheja ja sakta hai.
- Linked customer request ko broad status/history updates milte hain (`assigned`, `in_progress`, `completed`, `cancelled`); har internal field stage customer status-history event nahi banta. Existing completed-service Razorpay Payment Links, signed/deduplicated payment webhooks, and payment-gated partner payout marking are implemented; live credentials/webhook delivery remain unverified. En-route/minimum-visit estimates are not included in those payment links and are not charged automatically. Refunds, no-partner timeout, and automatic reassignment are not implemented.

Repair, panel, aur delivery workflows ke alag stage/status models hain (Section 4.2); unhe is Quick Service flow ke complete hone ka proof na samjhein.

### 4.7 Superadmin responsibilities — PROPOSED (console code audit karna hai)
- Customer approvals (4.4)
- Partner/KYC approvals (documents, bank details, rejection reasons)
- Job monitoring + manual assignment/reassignment
- Partner suspension/reinstatement
- Customer & partner management
- Customer service-job collection via Razorpay Payment Links; partner payout backend is implemented separately (Section 9.4). Product-cart payment and supplier settlement remain unimplemented.
- Marketplace: supplier/product/order oversight
- Reports, complaints, disputes
- Audit log
- [ ] Audit: Angular console aur `/api/superadmin/console` mein inme se kya exist karta hai?

---

## 5. Prototype references (requirements source)

Dono HTML files **alag requirements references** hain. Inhe existing React Native apps se compare karna hai (Section 10, Task 1).

### 5.1 Customer prototype — `zypli-customer-panel-MARKETPLACE.html` (~89 screens) ↔ `service_admin_app/`
- **Onboarding:** splash, reg-phone, reg-otp, reg-company, reg-sites, reg-profile, add-site, customer-profile
- **Dashboard/tracking:** dashboard, track, delivery-track, jobs, job-view
- **Emergency:** bk-emergency, em-confirmed
- **Quick service/booking:** bk-cat, qs-electrician, qs-plc, qs-vfd, qs-finding, qs-assigned, bk-sub-{electrician,panel,cabling,audit,vfd,plc}, bk-plc-{make,worktype,error,programming,update,repair,detail}, bk-hmi-{make,detail}, bk-scada-{make,detail}, bk-vfd-detail, bk-detail, bk-site, bk-confirm, bk-done
- **Repair:** bk-repair-{device,scope,detail}, repair-suggestion
- **AMC:** amc, amc-detail, amc-new, amc-reschedule, amc-submitted
- **Compliance:** compliance
- **New work:** new-work, nw-{electrical,automation,cabling,plant,panel-mcc,panel-vfd,panel-control,panel-db,panel-apfc,earthing,plc,vfd,hmi,servo,cable,fiber,lan,machine,full-plant,relocation}, project-confirm, project-done
- **Support:** support, support-call, support-callback, support-submitted, ai-chat
- **Marketplace:** marketplace-{home,category,product,cart,checkout,order-confirmed}, my-orders, order-tracking

### 5.2 Partner prototype — `zypli-partner-app-MARKETPLACE.html` (~30 screens) ↔ `energy_hub_app/`
- **Auth/onboarding:** splash, login, login-otp, onboard-{personal,professional,documents,area,review,status}
- **Core:** dashboard, active, job-accepted, job-detail (+workflow), calling, job-success
- **Delivery:** delivery-job, delivery-success, incoming
- **Repair:** repairing-newjobs, repairing-workshop, repair-job-detail
- **Panel maker:** panelmaker-newrequests, panelmaker-queue, panelmaker-job-detail
- **Supplier:** supplier-catalog, supplier-product-form
- **Other:** schedule, earnings, profile, specializations

### 5.3 Prototype ↔ App comparison table (AI audit ke time bharega)
| Prototype screen / rule | App screen (file) | API call | Backend route | Level | Gap / note |
|---|---|---|---|---|---|
| _(audit mein bharo)_ | | | | | |

> Prototype ek design/requirement reference hai, final truth nahi. Jahan app prototype se alag hai, user se pucho ki kaun sahi hai.

### 5.4 Prototype audit findings (VERIFIED by reading the two HTML files, 29 Nov 2026)

> Scope: **sirf HTML prototypes**. Isse React Native apps ya backend ke bare mein kuch prove nahi hota. Levels: prototype = sirf `L1` (UI) ya local-only.
> Counts: customer 89 screens / ~903 `onclick`; partner 30 screens / ~189 `onclick`.

**Customer prototype (`zypli-customer-panel-MARKETPLACE.html`) — local-only / mock**
| Cheez | Evidence (HTML mein) | Production mein chahiye |
|---|---|---|
| OTP verify | "Verify & Continue" button seedha `goTo('reg-company')`; koi OTP check nahi | Real OTP verify (backend) |
| Quick-service booking | `setTimeout` chain (progress bar) → `goTo('qs-assigned')` ~4.3s baad; koi matching nahi | Backend job + real matching |
| Emergency request ID | `emSubmitRequest()`: `Math.random` se `EC-IND-0xxxx`, local confirm | Server-generated ID + saved request + SLA |
| AMC request ID | `amcSubmitRequest()`: `Math.random` se `AMC-REQ/RNW/RSC-2026-0xxxx` | Server-generated ID |
| Project ID | `submitProject()`: `'#PR-ZY-'+Math.random…` | Server-generated ID |
| Callback | Fixed `CB-2026-0847` hardcoded | Callback API |
| Marketplace | `mktProducts` hardcoded, `mktCart` local; `placeMktOrder()` sirf total (+₹99) + confirm screen | Catalog API, persistent cart, order record |
| Payment | Button label `(Mock)`; local success | Real gateway |
| Logout | Sirf toast + splash | Token/session revoke |
| External call | Site GPS capture `fetch` → `nominatim.openstreetmap.org` reverse geocode (browser se direct) | Backend/proxy ya app-side with usage policy check |

**Partner prototype (`zypli-partner-app-MARKETPLACE.html`) — local-only / mock**
| Cheez | Evidence | Production mein chahiye |
|---|---|---|
| Login/OTP | "Send OTP" → `goTo('login-otp')`; OTP check nahi | Real OTP |
| Job data | `jobData` hardcoded (e.g. `#EC-IND-0089`, Sharma Textiles) | Jobs backend se |
| Accept | `acceptJob()`: sab `.request-card` DOM se remove, accepted screen | Atomic assignment (ek hi partner) |
| Decline | Card remove (`declineJob`) | Backend decline + next partner |
| Online toggle | Sirf UI (`toggleOnline`) | Availability backend par |
| GPS check-in | Real device GPS + server validation; demo builds do not substitute fixed coordinates | Verify with a physical-device flow |
| Repair / Panel stages | `advanceRepairStage` / `advancePanelMakerStage`: `data-stage` attribute badal kar | Persisted status API |
| Delivery verification | `deliveryVerificationStatus` local variable, timer se `verified` | KYC/GPS proof + admin verification |
| Delivery request timer | Local `setInterval` (42s) → toast "auto-assigned" | Server-side timeout + reassignment |
| Role switch | `demoSwitchRole()` demo tool | Authenticated account role |
| **AI diagnosis** | `runAIDiagnosis()`: browser se seedha `fetch('https://api.anthropic.com/v1/messages')`, model `claude-sonnet-4-6`, bina API key; fail par hardcoded fallback text dikhata hai | **Backend proxy**; key kabhi app/frontend mein nahi |

**Security notes (prototype se seekhne wali):**
- AI diagnosis ko production mein sirf backend ke through chalana hai (rate limit + auth + log). Prototype ka direct browser call real app mein kaam nahi karega aur key frontend mein daalna galat hoga.
- Role/permission, assignment, status change sab prototype mein client-side hain; production mein sab server-side enforce.

**Prototype ke gaps (jo prototype mein hi nahi dikhe, backend design chahiye):** customer approval, partner KYC approval ka superadmin side, matching, cancellation/reassignment, payment/payout/invoice, notifications. (Section 4.4–4.7 dekho.)

---

## 6. UI / Design system (prototype se)

Mobile-first, light theme, font: `-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`

| Token | Hex | Use |
|---|---|---|
| `--r`/`--rl`/`--rt` | `#DC2626`/`#FEF2F2`/`#991B1B` | Red: emergency, error, urgent |
| `--g`/`--gl`/`--gt` | `#16A34A`/`#F0FDF4`/`#15803D` | Green: success, online, completed |
| `--b`/`--bl`/`--bt` | `#1B4FD8`/`#EEF2FF`/`#1E40AF` | Blue: primary action, links |
| `--navy`/`--navy2` | `#0F2A6B`/`#1B3A82` | Headers, hero |
| `--t`/`--t2`/`--t3` | `#111827`/`#6B7280`/`#9CA3AF` | Text primary/secondary/hint |
| `--bd`/`--bd2` | `#E4E7EC`/`#C8CDD8` | Borders |
| `--bg`/`--s` | `#F5F6F8`/`#FFFFFF` | Page bg / card |

Patterns: wizard/stepper, selectable option cards, status badges, stage-tracker dots (done/now), toasts, role-based bottom nav, countdown request cards.
RN mein tokens ek theme file mein rakho; hard-coded hex mat bikhero.

---

## 7. Environment & run

PowerShell, root `D:\App\GravityApp-`
```powershell
Set-Location D:\App\GravityApp-\backend; npm ci; npm run dev
Set-Location D:\App\GravityApp-\service_admin_app; npm ci; npm start      # Metro
npm run android                                                            # doosre terminal mein
Set-Location D:\App\GravityApp-\energy_hub_app; npm ci; npm run android
```
- Backend ko `.env`, PostgreSQL (`DB_*`), email/SMS provider chahiye; pehli baar `DB_SSL` set karna padta hai.
- Physical device par `localhost` nahi chalta: Service Admin `.env` `EXPO_PUBLIC_API_URL`, Energy Hub `API_URL` reachable IP.
- `.env`/native dependency badalne par Android rebuild.

---

## 8. Automated checks — latest verified results

| Check | Result |
|---|---|
| Energy Hub typecheck / tests | Pass / pass (2026-12-02): 11 suites, 42 tests |
| Service Admin typecheck / tests / lint | Pass / pass / pass (2026-12-02): 8 suites, 23 tests |
| Backend `test:superadmin` | 73/73 pass (2026-12-02); platform-directory fixture and remaining UI/backend mismatches resolved |
| Backend `test:provider` | Pass (2026-12-02): 17 unit tests, 121 isolated workflow checks, 51 HTTP smoke checks |
| Backend `test:service` | 53/53 pass (2026-12-02), including rating authorization, duplicate protection, Razorpay Payment Link and webhook checks |
| Payment/milestone tests | Focused payment/webhook and admin verification tests pass (7 tests) |
| Backend component suites | Pass (2026-12-02): Superadmin 73/73, provider 17 unit + 121 workflow + 51 HTTP, service 53/53 |
| Superadmin Angular tests | 79/79 pass (2026-12-02); deterministic rating tie-breaks and initials fallback covered |
| Superadmin build | Pass (2026-12-02), with initial bundle and component-style budget warnings |
| Local API / Superadmin web | `/api/health` returned HTTP 200; local UI on port 4200 did not accept a connection |
| Customer rating flow on Android emulator / multi-device E2E / six-user concurrency | Not run; no attached emulator and no verified disposable staging configuration |

---

## 9. STATUS TRACKER

### Status levels
| Level | Matlab | Evidence chahiye |
|---|---|---|
| `L0` | Not started | — |
| `L1` | UI implemented | Screen file ka naam |
| `L2` | API integrated | Screen → API call → backend route trace |
| `L3` | Backend verified | Controller/service/DB trace + backend test ya manual API response |
| `L4` | End-to-end tested | App se actual flow chala, status transitions dekhe |
| `L5` | Production verified | Deployed env par real data/provider ke saath |

Checkbox `[x]` **sirf L4 ya upar** par. Tab tak `[ ]` aur level tag.

**Abhi ke saare levels "claimed" hain** (project guide ke hisaab se screens/API maujood hain; yeh `L1` se `L2` tak maana gaya hai) aur **code audit se verify nahi hue**. Audit ke baad AI actual level likhega.

> Rough guide estimate: Energy Hub ~75%, Service Admin ~80% (feature coverage, production readiness nahi).

### 9.1 Service Admin app (customer)  — implementation levels evidence ke saath
- [ ] Welcome / register / login / OTP — `L1?`
- [ ] Session restore — `L1?`
- [ ] Company details (name, GSTIN, industry, city) — `L1?`
- [ ] Multiple sites + primary site; GPS + manual coordinates — `L1?`
- [ ] Edit company/site/profile — `L1?`
- [ ] Customer account approval by superadmin — `L3` (company review API + approval gate/migration; backend review regression test; mobile E2E not verified)
- [ ] Dashboard (jobs, urgent, SLA, AMC, certificates, activity) — `L1?`
- [ ] Emergency request — `L1?`
- [ ] Quick Services (panel/PLC/cabling) — `L3`: standard slots come from `GET /api/customer/service-availability` and booking calls `assertSlotAvailable`; searching shows **Booking received** and assigned shows **Partner assigned**. Device booking E2E remains unverified.
- [ ] Customer request → Energy Hub marketplace → customer status/history — `L3`; PostgreSQL transaction integration verified, mobile E2E pending
- [ ] Completed-job customer star rating — `L3`: authenticated rating API, requester/manager authorization, one review per completed assigned job, aggregate refresh, and Service Done UI are implemented; service tests pass. Emulator/staging journey remains unverified.
- [ ] Partner estimate review/approve/reject — `L3`; approved parts/price persist only after customer approval; mobile E2E pending
- [ ] Job completion sign-off OTP — `L3`; hashed, rate-limited OTP and job-scoped purpose are implemented; customer screen explains the code is requested after partner photos and entered in Energy Hub. Configured SMS/email delivery and device receipt remain unverified; local OTP responses require `NODE_ENV=development` and `ENABLE_DEV_OTP=true`.
- [ ] Service Admin login/registration OTP — `L2`: local development returns the code only when `NODE_ENV=development` and `ENABLE_DEV_OTP=true`; the app displays it with a tap-to-fill action and verifies it through the normal backend flow. Production configuration rejects the flag and production responses/logs never include OTPs.
- [ ] Jobs list/detail/status — `L2`: Jobs screen uses FlatList; tracking and payment screens now have a Call support button. Live customer-to-partner E2E pending.
- [ ] AMC (contracts, quote, reschedule) — `L1?`
- [ ] Projects/installation request — `L1?`
- [ ] Repair Center — `L1?`
- [ ] Marketplace browse/cart/orders — `L3` for payment path: product checkout now creates Razorpay Payment Links, reconciles signed payment/expiry webhooks, and reserves/releases stock; real credentials, webhook delivery, and device capture remain unverified. Supplier settlement is still `L0`.
- [ ] Compliance/certificates — `L1?`
- [ ] Support — `L2`: Help & Support has Call support; cancel after assignment routes to Help & Support; searching timeout, cancelled, and unpaid payment states show Call support. Live call/device E2E unverified.
- [ ] API keys, sessions, notifications, theme, security screens — `L1?`
- [ ] Role-based UI + backend permission enforcement — `L1?`
- [ ] Customer payment collection / supplier payout — service-job and marketplace Razorpay Payment Links `L3` (live credentials/webhook reachability and real capture unverified); supplier settlement remains `L0`; partner earnings payout is separately implemented.
- [ ] Offline/mock fallback demo ko clearly mark/remove — `PARTIAL`
- [ ] Real OTP delivery — `UNVERIFIED`
- [ ] AI chat real backend/AI se — `L0` (prototype keyword-based)

### 9.2 Energy Hub app (partner) — evidence-backed levels; overall audit pending
- [ ] Mobile OTP login/registration — `L2`: shared phone input normalizes digits, optional India `+91`/leading `0` prefixes, and validates exactly 10 digits starting `6`–`9` to match backend; concurrent OTP requests are serialized per backend process to prevent competing codes, with the five-attempt limit retained. Real OTP delivery/device flow remains unverified.
- [ ] OTP registration post-login route handoff — `L2`: RootNavigator now consumes the intended onboarding/status destination after the authenticated screen set mounts; navigation tests pass, real backend OTP/device flow remains unverified.
- [ ] Onboarding header back action — `L2`: uses the shared `goBackOrHome` behavior; if the flow is the root route, it opens Home rather than dispatching an unhandled `GO_BACK`.
- [ ] Role selection — `L1?`
- [ ] Profile, expertise, service area, travel radius — `L2`: registration collects emergency contact name/number separately, limits expertise to 3 categories, captures business/bank names, camera-only profile photo, and live PIN-code lookup for any 6-digit PIN with selectable area names; if the looked-up area is outside already selected/saved areas, the app says the partner does not work there and lists areas they can select. Profile shows and edits those fields and keeps bank holder name equal to profile name. Focused app/backend tests pass; device E2E remains unverified.
- [ ] Professional step experience/qualification — `L2`: these fields are now selectable and included with chosen role categories in the saved professional-details payload; focused regression test passes.
- [ ] Documents upload, bank details, application status — `L1?`
- [ ] Application submit + admin review statuses — `L1?`
- [ ] Dashboard + matched/recommended work — `L1?`
- [ ] Open jobs / my jobs, accept/decline — `L2`: accepting a service job opens Job Details with Navigate, Messages, compact request cards, and stepped check-in/diagnosis/parts/photos/sign-off. Multi-day schedule is hidden. Report a job dispute appears in the Diagnosis step only after diagnosis is saved. Focused Job Details tests pass; device accept journey remains unverified.
- [ ] Field workflow: check-in, diagnosis, estimate, parts, photos, completion — `L3`: provider workflow smoke 143/143 and HTTP smoke 58/58 cover lifecycle; linked QS jobs require start OTP before diagnosis and customer approval before parts; check-in needs fresh GPS. Live SMS/email, device E2E, and customer approval on-device remain unverified. Focused FieldWorkflow Jest currently 1/5 because TouchableOpacity press hits a native animated-tree error.
- [ ] Foreground location updates — `L1?`
- [ ] Delivery / incoming hardware flows — `L1?`
- [ ] Repair workshop screens + stages — `L1?`
- [ ] Panel maker screens + stages — `L1?`
- [ ] Masked-call flow — `L1?`
- [ ] Supplier catalog/inventory/earnings — `L1?`
- [ ] Schedule, earnings, profile, specializations, notifications, support — `L2`: partner Help & Support and field workflow Call support use the configured support phone instead of placeholder 90000 numbers. Device call E2E unverified.
- [ ] Geolocation Jest mock (2 suites failing) — `L0`
- [ ] Fresh APK from current source — `L3`: 2027-01-02 universal release APKs built (`release-apks/EnergyHub-universal-all-phones.apk`, `release-apks/GravityHub-ServiceAdmin-universal-all-phones.apk`); both include `armeabi-v7a` + `arm64-v8a` and live API `https://gravityapp.onrender.com`. Physical-phone install/E2E still unverified.
- [ ] Real device role-wise test — `UNVERIFIED`
- [ ] AI diagnosis real backend se (prototype simulated) — `L0`

### 9.3 Backend — evidence-backed levels; overall audit pending
- [ ] Express server + DB ensure on startup — `L3?`
- [ ] Auth, company, sites, profile, jobs/field, requests, catalog, marketplace, notifications, support routes — `L2?`
- [ ] Provider `/api/v1` APIs — `L3`: `npm run test:provider` passed unit tests, workflow smoke 143/143, and HTTP smoke 58/58. Isolated HTTP smoke now issues offers, uses the partner's own registration for license upload, and sends fresh GPS on check-in. Device E2E unverified.
- [ ] Schema + migrations + rollback — `L3`: migration `057_backend_strength_and_trust.sql` adds booking labels, search indexes, start OTP/unreachable proof, warranty/rebook, and partner offer penalty columns. Applied on the configured local database in the previous session. Fresh-system replay and production/staging validation remain pending.
- [ ] Job matching logic (4.5) — `L3`: customer request is atomically published to `energy_provider.jobs`; sequential 40-second offers go to the nearest eligible partner; provider cancel before check-in returns the request to searching/dispatch. Push delivery remains unverified.
- [ ] Job status lifecycle enforcement (4.6) — `L3`: provider lifecycle is enforced; linked customer status/history synchronizes on assignment, check-in, completion, and cancellation; PostgreSQL rollback-only integration verified.
- [ ] Notifications (push/SMS/in-app) — persisted in-app notifications `L3`; job-offer inserts are concurrency-idempotent. Push offers and job-event SMS delivery are not configured; OTP provider setup remains deployment-specific.
- [ ] 4 failing test issues (Section 8) — `L0`
- [ ] Test env doc (`.env.test`, `DB_SSL`) — `L0`
- [ ] Prod DB, uploads storage, provider config, deployment — `L0`

### 9.4 Superadmin console — backend verified to `L3`; UI/device E2E not verified
- [ ] Customer approvals — `L3`: `POST /api/superadmin/console/admin/registrations/:id/review` persists company approval/reason; protected customer APIs use the approval gate; backend regression test passes.
- [ ] Partner/KYC approvals — `L3`: `PATCH /api/superadmin/console/admin/operations/verification/:applicationId/review` uses a DB transaction and verifies documents; workflow tests pass.
- [ ] Job monitoring/assignment — `L3`: `GET /api/superadmin/console/admin/operations/jobs` and `PATCH /api/superadmin/console/admin/operations/jobs/:jobId/assignment`; assignment/race/role tests pass.
- [ ] Partner suspension/reinstatement — `L3`: registration review can suspend/reactivate; dispute verdict can apply a 30-day suspension after 3 confirmed partner-fault cases; backend tests pass.
- [ ] Partner payout transfer — `L3` backend: manual RazorpayX IMPS endpoint requires Superadmin role + `finance:edit`, approval and penny-drop bank verification, and no active dispute; low-balance queueing is disabled. `processed` provider responses/webhooks alone mark earnings paid; failed/reversed states remain traceable. Migrations `036_razorpayx_payouts.sql` and `037_razorpayx_bank_fingerprint.sql` add the transfer ledger, webhook dedupe, and safe retry verification. The legacy partner self-mark-paid endpoint now returns 403.
- [ ] Payout monitoring UI and production setup — backend returns transfer status/UTR/attempt metadata, but the Superadmin UI has not been updated. Live credentials were not read or used, and no production transfer was tested or sent.
- [ ] Complaints/disputes — `L3`: case creation, status, verdict, escrow instructions, audit timeline, and suspension rule have backend tests.
- [ ] Jobs report export — `L2`: authenticated `GET /api/superadmin/console/admin/operations/jobs/report.pdf` currently returns print-ready HTML, not a PDF binary.
- [ ] Superadmin API auth, RBAC, session revocation, and audit — `L3` (backend auth/access/session tests pass).
- [ ] Customer-review partner leaderboard — `L3`: Superadmin aggregates actual customer reviews, ranks by average then count, and shows a top-three rating podium with photos/initials; Angular tests/build pass. Live data and emulator/browser visual E2E remain unverified.

---

## 10. NEXT TASKS (is order mein — upar se shuru)

1. [ ] **Complete code audit + prototype comparison.** Dono apps, backend, superadmin trace karo; Section 5.3 table bharo; baaki Section 9 levels evidence ke saath update karo; remaining proposed rules ko actual behavior se replace karo; gaps ki list banao.
2. [x] **Customer + partner registration + Superadmin approvals** (approve / reject / more info / activate / suspend).
3. [ ] **Customer job creation → partner marketplace → acceptance**. Backend bridge, quote approval, cancellation/status synchronization, and job-scoped OTP are implemented and PostgreSQL-verified (`L3`). Remaining: run both apps against configured SMS/email delivery and complete a real device flow before marking `[x]` (`L4`).
4. [ ] **Job lifecycle + Repair / Panel / Supplier / Delivery workflows** (status transitions, logs).
5. [ ] **Notifications + permissions + security** (role checks backend par, API keys, sessions).
6. [ ] **Backend + mobile tests** (Section 8 ke failures fix, geolocation mock, test env).
7. [ ] **Real-device end-to-end testing** (har role, real OTP, fresh APK).
8. [x] **Manual partner payouts** — RazorpayX IMPS, one earning per transfer, explicit Superadmin confirmation, verified bank and dispute checks, fail instead of low-balance queueing, signed/deduplicated webhook, idempotent retry, and partner self-mark block.
8. [ ] **Production deployment readiness** (DB, storage, providers, payment, secrets).
9. [ ] **Marketplace checkout and OTP retry fix** — Razorpay Payment Link/webhook and concurrent OTP request race are implemented and covered by focused tests (`L3`); provider credentials/webhook delivery and real-device payment/OTP journeys remain unverified.
10. [ ] **Supplier settlement** — product checkout captures funds to the merchant account; supplier KYC/bank verification, payout policy, and a supplier settlement provider workflow remain unimplemented (`L0`).

Backend tests ignore nahi karne; audit ke baad Task 6 mein proper priority milegi.
Naya kaam aaye to yahan add karo; poora hone par changelog mein evidence ke saath likho.

---

## 11. Commands
```powershell
Set-Location energy_hub_app;    npm run typecheck; npm test -- --runInBand
Set-Location service_admin_app; npm run typecheck; npm test
Set-Location backend;           npm run test:service; $env:DB_SSL="false"; npm test
```

---

## 12. CHANGELOG (har kaam ke baad ek line)

| Date | Kya kiya | Files | Evidence / test result |
|---|---|---|---|
| 2027-01-02 | Added complete launch-ready legal document drafts for customer and partner use, including terms, privacy, refund, cancellation, disclaimer, acceptable use, cookie/tracking, and data retention/deletion. Entity, address, support, and jurisdiction fields remain intentionally blank until the user supplies final business information. | `docs/legal/*.md`, `PROJECT_CONTEXT.md` | Nine Markdown documents created with effective date 2 January 2027 and project-specific flows; no legal review or public-release claim is made. |
| 2027-01-02 | Fixed release APKs that closed immediately on launch. R8 full mode was stripping the WorkManager Room database constructor. Both apps now keep Room and WorkManager no-arg constructors, and both universal release APKs were rebuilt. | Both `android/app/proguard-rules.pro`, `release-apks/*.apk`, `PROJECT_CONTEXT.md` | Old Energy Hub and Service Admin APKs crashed on the Pixel emulator: `Unable to get provider androidx.startup.InitializationProvider` / `Failed to create an instance of class androidx.work.impl.WorkDatabase.canonicalName`. New Energy Hub mapping keeps `WorkDatabase_Impl.<init>()`. Energy Hub `assembleRelease` succeeded (28,720,742 bytes). Service Admin `assembleRelease` succeeded (32,010,071 bytes). Fixed-APK relaunch was not completed because the emulator package service stopped responding. |
| 2027-01-02 | Sideload APKs were failing because split `armeabi-v7a` files were installed on phones. ABI splits are now off, so each app builds one universal APK with 32-bit and 64-bit native libs. Live API and Development OTP display were kept. | Both apps' `android/app/build.gradle`, `android/gradle.properties`, `release-apks/*.apk`, `PROJECT_CONTEXT.md` | Energy Hub `assembleRelease` succeeded; APK 28,688,880 bytes; `native-code` = arm64-v8a, armeabi-v7a, x86, x86_64; bundle has `https://gravityapp.onrender.com` and Development OTP, no `localhost:3000`. Service Admin `assembleRelease` succeeded in 24m 14s; APK 31,975,455 bytes; same ABIs and live API/OTP strings. Both debug-key signed. Phone install still unverified; no emulator was attached. |
| 2027-01-01 | Backend strength work from `1. Backend ko Strong.md`: onboarding tokens with empty role now authenticate; `/delivery/open`, `/earnings/summary`, and `/products/mine` are no longer treated as IDs; assigned job detail reads the provider DB; customer chat 403 stays 403; non-UUID customer IDs skip push lookup; `/api/v1` has 100/min rate limit and slow-request logs; customer/partner support screens can dial the configured support number. Redis cache is still later. | `auth.js`, `ownership.middleware.js`, `service-cancellation.service.js`, `error.middleware.js`, `user.model.js`, `energy_provider/index.js`, `server.js`, HTTP smoke harness, customer/partner support and tracking screens, `PROJECT_CONTEXT.md` | `npm run test:provider` unit + workflow smoke 143/143 + HTTP smoke 58/58; `npm run test:service` 91/91; `npm run test:matrix` 10 pass, 1 skip (HTTP matrix still drops shared chat tables); Service Admin focused 12/12 + typecheck; Energy Hub typecheck pass. FieldWorkflow Jest 1/5. Device/SMS/push/browser E2E unverified. Redis not added. |
| 2026-12-26 | If no eligible partner is within 10 km of the service pin, dispatch now offers the next nearest partner up to 20 km of current GPS. Partners farther than 20 km, or without fresh GPS, still get no offer. | `serviceOfferDispatch.js`, dispatch tests, `PROJECT_CONTEXT.md` | Dispatch ranking tests cover 10 km first, 20 km fallback, and far-city exclusion. |
| 2026-12-26 | Quick Service matching now stays on the service-address pin inside 10 km (no far-away GPS fallback) and accept rechecks that distance. Partner Job Details opens with details first and later tabs only after Next. Field workflow hides Parts and can continue after an approved estimate; check-in reuses the verified GPS fix. Customer searching shows no-partner / 2-minute Try again-Cancel, and booking charges appear only on confirm as a bill. Demo payment paths were not changed. | `serviceOfferDispatch.js`, `jobAcceptService.js`, `workflowService.js`, Energy Hub Job Details/Field Workflow, Service Admin Quick Service step/review/done screens, focused tests, `PROJECT_CONTEXT.md` | Backend focused 15/15; Energy Hub Job Detail+Workflow Jest 10/10 + typecheck; Service Admin Quick Service Jest 14/14 + typecheck. Device GPS/check-in and live dispatch remain unverified. APK not built. |
| 2026-12-26 | Partner PIN lookup now uses the live postal API for any 6-digit PIN instead of a hardcoded Jaipur map. Looked-up area names are selectable; if that area is outside the partner’s selected/saved areas, the app says they do not work there and lists areas they can select. After a service job is accepted, Job Details stays the destination, Messages remains available, request info is in compact cards, workflow is split into steps, the multi-day schedule card stays hidden, and Report a job dispute appears in Diagnosis only after diagnosis is complete. Unused hardcoded PIN helper, its local PIN test, and the unused JobAccepted screen were removed. | `energy_hub_app` registration, profile, Job Details, Field Workflow; removed `pincodeAreas.ts` and `JobAcceptedScreen.tsx`; `PROJECT_CONTEXT.md` | Energy Hub typecheck pass; focused Jest 31/31; backend partner profile/PIN/validation tests 12/12. Full Energy Hub suite 99/103 with 4 pre-existing hidden-role Login/RootNavigator failures. Emulator relaunch reached the pending partner dashboard and profile without a JS crash. Live PIN entry, job accept, and diagnosis-dispute journey remain unverified on device. APK not built. |
| 2026-12-26 | Partner app registration/profile fixes: emergency name and number are separate labelled fields and name boxes reject digits; registration expertise is limited to 3 categories; business name, bank name, and emergency contact name are collected and shown on profile; profile name stays synced with bank account holder; profile photo is camera-only; availability starts online unless the partner turns it off; PIN-code entry shows selectable area names. Registration crash from duplicate imports and profile crash from duplicate rating-summary declarations were removed. | `energy_hub_app` registration, profile, dashboard, name/PIN helpers; backend `registrationService.js`, `partner-rating-summary.js`, partner profile tests; `PROJECT_CONTEXT.md` | Energy Hub typecheck pass; focused Jest 24/24; backend partner profile/PIN/validation tests 12/12. Emulator launch reached Get Started and Create Account with no JS crash after the duplicate-import fix. Full Energy Hub suite still has 4 pre-existing failures in hidden-role Login/RootNavigator tests. Camera capture, GPS matching, live PIN lookup, and the post-OTP registration form remain unverified on device. APK not built. |
| 2026-12-16 | Added Critical/Urgent/Standard scheduling and priority-offer controls to Emergency and Repair booking. Critical starts at ₹200, Urgent at ₹120, each increases by ₹30 up to ₹700; Urgent offers 2h/5h windows, Critical has no date/time, and Standard remains free with the existing date/time flow. Backend validates and saves emergency priority/timing in the job notes; catalog migration 051 updates old fixed-price labels. Offers are recorded only—the current flow does not use them for partner matching, collect payment, or allow changes after submission. | Service Admin Emergency and Repair screens/flows, `PriorityOfferSlider.js`, priority-offer tests; backend field validator/service/tests; migration `051_emergency_priority_offers.sql`; `PROJECT_CONTEXT.md` | Service Admin focused tests 14/14, typecheck, changed-file ESLint pass; backend migration, validator, and field-job tests 18/18; `git diff --check` passes. APK not built (user requested builds only on explicit ask). |
| 2026-12-15 | Fixed partner/customer login-register separation and auth back behavior. Energy Hub login now rejects unregistered mobiles at OTP request time and verify-time, while registration rejects already-approved roles; auth screens have a safe back action that returns to the previous auth screen or Get Started. Service Admin registration now shows “already registered” instead of silently starting login OTP, and its Create Account header has a working back action. | `backend/src/services/energy_provider/authService.js`, `registrationService.js`, auth tests, `energy_hub_app/src/components/AuthBackButton.tsx`, Login/Register/Otp screens and tests, `service_admin_app/src/screens/auth/Register/RegisterScreen.js`, `PROJECT_CONTEXT.md` | Partner auth screen tests 12/12 pass; backend auth tests 3/3 pass; customer OTP auth flow test 1/1 pass; customer typecheck passes. Full partner typecheck still has unrelated existing test import errors. APK build intentionally not run. |
| 2026-12-15 | Prevented accepted jobs from remaining visible to other partners: backend open-job listing now defensively excludes every non-open status, and Energy Hub Jobs/Dashboard refresh open jobs every 5 seconds while online. Stale incoming-job toast is cleared when the accepted job disappears. | `backend/src/services/energy_provider/jobCoreService.js`, focused backend test, `energy_hub_app/src/screens/marketplace/JobsScreen.tsx`, `RoleBasedDashboard.tsx`, `PROJECT_CONTEXT.md` | Backend acceptance/open-job tests 2/2 pass; `git diff --check` passes. Full partner typecheck still has unrelated existing test import errors. APK build intentionally not run. |
| 2026-12-15 | Added a six-second top availability popup after a service partner goes online. The popup shows the matched open-job count, supports swipe-up dismissal, auto-dismisses, and opens the New Jobs screen from View jobs. | `energy_hub_app/src/screens/dashboard/RoleBasedDashboard.tsx`, `AvailabilityPopup.tsx`, focused popup tests, `PROJECT_CONTEXT.md` | Availability popup tests 3/3 pass; changed-file diff check passes. Full partner suite has three unrelated existing failures in EarningsScreen, SpecializationProfileScreens and jobLocation tests. APK build intentionally not run because the user requested builds only when asked. |
| 2026-12-15 | Made customer sign-off OTP-only: removed the signature pad and signature requirement from the Energy Hub completion step. Completing a linked Quick Service now requires the 6-digit customer OTP plus checklist only. | `energy_hub_app/src/screens/marketplace/FieldWorkflowScreen.tsx`, focused Field Workflow test, partner demo APK, `PROJECT_CONTEXT.md` | Focused Field Workflow tests 3/3 pass; Energy Hub typecheck passes; `assembleDemo` succeeds and APK v2 signature verifies (48,987,391 bytes). Live attached-device OTP-only completion remains unverified. |
| 2026-12-15 | Fixed the missing customer OTP after demo payment: Job Details now polls the sign-off OTP endpoint after payment is confirmed and displays the 6-digit code. This covers the payment journey that starts from Job Details, while Service Done and Notifications already show the same OTP. | `service_admin_app/src/screens/app/Jobs/JobDetailScreen.js`, `JobDetailScreen.test.js`, customer demo APK, `PROJECT_CONTEXT.md` | Customer OTP screen tests 14/14 pass; customer typecheck and touched-file ESLint pass; `assembleDemo` succeeded and APK v2 signature verifies (73,737,774 bytes). Live attached-device OTP journey remains unverified. |
| 2026-12-15 | Added demo customer sign-off OTP visibility: partner request creates a customer-visible notification with the demo code, the customer Service Done screen fetches/displays it after demo payment, and the Notifications detail shows the same code. | `backend/src/models/energy_provider/ServiceRequestSyncModel.js`, `workflowService.js`, `notification.model.js`, `notification.service.js`, customer service/controller/routes, Service Admin API/resources, Service Done/Notifications screens and focused tests, customer demo APK, `PROJECT_CONTEXT.md` | Backend workflow + notification tests 9/9 pass; backend service suite 76/76 pass; customer OTP UI tests 9/9 pass; customer typecheck and touched-file ESLint pass; customer `assembleDemo` succeeded and APK v2 signature verifies (73,736,978 bytes). Demo BuildConfig contains `DEMO_BUILD=true` and `https://gravityapp.onrender.com`; live attached-device OTP journey remains unverified. |
| 2026-12-15 | Re-verified the current customer and partner source changes, restored safe Energy Hub acceptance gating for explicit unavailable/expired service offers while keeping missing `offerState` compatibility, and verified the customer dummy-payment path. Built both demo APKs with live Render config and demo mode. | `energy_hub_app/src/screens/marketplace/jobFeed.ts`, focused partner tests, `service_admin_app/src/screens/app/Jobs/JobDetailScreen.js`, `JobDetailScreen.test.js`, customer flow tests, both demo APK outputs, `PROJECT_CONTEXT.md` | Customer focused tests 14/14 + flow suite 44/44; partner focused tests 10/10; both typechecks pass; backend payment suite 14/14. Both `assembleDemo` builds succeeded; both APK v2 signatures verify with Android Debug signing. Customer and partner demo BuildConfigs contain `DEMO_BUILD=true` and `https://gravityapp.onrender.com`; no attached-device live journey was run. |
| 2026-12-14 | Replaced the open broadcast with 40-second sequential service offers: nearest eligible partner is offered first, expired/declined offers advance to the next eligible partner, and acceptance requires the active recipient offer. Added an Energy Hub expiry countdown and updated release APK. | `backend/src/services/energy_provider/serviceOfferDispatch.js`, `jobCoreService.js`, `jobAcceptService.js`, `backend/src/server.js`, Energy Hub job feed/detail files and tests, release APK, `PROJECT_CONTEXT.md` | Sequential offer backend tests 7/7 pass; focused Energy Hub feed/detail tests 10/10 pass; Energy Hub typecheck passes; backend syntax checks pass. Updated APK builds successfully (48,990,639 bytes) and verifies with Android Debug v2 signing. Live server deploy and attached-device acceptance still remain unverified. |
| 2026-12-14 | Fixed the missing Energy Hub Accept request button for open service payloads that omit `offerState`; explicit `unavailable` payloads still hide acceptance. | `energy_hub_app/src/screens/marketplace/jobFeed.ts`, `JobDetailScreen.tsx`, `JobsScreen.tsx`, focused Jest tests, updated partner release APK, `PROJECT_CONTEXT.md` | Focused Job feed/Detail Jest: 9/9 pass; Energy Hub typecheck passes. Backend provider suite: 31/31 unit pass, workflow smoke 141/141, HTTP smoke 55/55. Updated APK assembles successfully (48,989,723 bytes) and verifies with Android Debug v2 signing; no Android device is currently attached, so live deployed-backend/device acceptance remains unverified. |
| 2026-12-08 | Rebuilt both universal release APKs from pulled commit `ef63e8d` so the downloads match the latest source. | Both Android release APK outputs, `PROJECT_CONTEXT.md` | Both `assembleRelease` builds succeeded; both APK v2 signatures verify, and both bundles contain `https://gravityapp.onrender.com` with no localhost URL. Partner: 48,990,427 bytes (48.99 MB); Service Admin: 74,598,238 bytes (74.60 MB). Emulator install was not repeated because the Pixel AVD reports insufficient host disk space. |
| 2026-12-08 | Fixed the customer Jobs → Job Details estimate gap from device screenshots: Quick Service detail responses now retain the partner quote, and the customer detail screen shows itemized totals plus approve/decline actions while the quote is pending. Rebuilt and signature-verified the updated Service Admin APK. | `backend/src/services/energy_service/field.service.js`, `backend/src/services/energy_service/fieldJobs.test.js`, `service_admin_app/src/screens/app/Jobs/JobDetailScreen.js`, `JobDetailScreen.test.js`, Service Admin release APK, `PROJECT_CONTEXT.md` | Job detail UI tests 2/2; backend Quick Service mapping tests 2/2; Service Admin typecheck and touched-file ESLint pass; `assembleRelease` succeeded and APK v2 signature verifies (74,598,162 bytes). Emulator reinstall could not be completed: Pixel AVD startup reports insufficient host disk space. Existing previously built APK launch check passed, but the updated APK and authenticated approve/decline journey are not device-verified. |
| 2026-12-08 | Resolved the Service Admin estimate-review merge conflict and consolidated pending quote details with explicit approve/decline actions and a reopen control. Built both universal release APKs using the configured Android debug key, verified their signatures and live API base URL, then installed and launched both on the Pixel emulator. | `service_admin_app/src/screens/app/QuickService/ServiceDoneScreen.js`, `ServiceDoneScreen.test.js`, both apps' Android release APKs, `PROJECT_CONTEXT.md` | Service Admin estimate/notification tests 2 suites/6 tests; Energy Hub 16 suites/61 tests and typecheck; Service Admin 14 suites/37 tests, typecheck, and lint; backend provider 31 tests, workflow smoke 135/135, HTTP smoke 55/55, service suite 73/73. Both APK installs and launches succeeded; app processes remained running and no startup fatal crash appeared in logcat. APKs are multi-ABI and debug-key signed, not Play Store production-signed. Host live API health check returned 200 and release bundles contain `https://gravityapp.onrender.com` with no localhost URL. Emulator network was disconnected; authenticated job → estimate → customer approve/decline E2E and real-device flow remain unverified. |
| 2026-12-07 | Audited Service Admin, Energy Hub, Superadmin, and backend option sources; removed offline success-shaped empty role/catalog fallbacks, validated catalog response mappings, showed loading/error states for remote selects, and prevented the profile-completion gauge from shrinking out of its profile hero row. Existing catalog/reference seeds are in migrations 008–025; live DB contents and device/browser E2E were not verified. | `service_admin_app/src/api/mockData.js`, `src/flows/useCatalog.js`, `src/flows/catalogOptions.test.js`, `src/flows/selectOptions.test.js`, `src/components/ui/Select.js`, `src/components/ManufacturerPicker.js`, `src/screens/app/Emergency/EmergencyScreen.js`, `src/screens/app/QuickService/ServiceFields.js`, `energy_hub_app/src/screens/marketplace/PartnerProfileScreen.tsx`, `PROJECT_CONTEXT.md` | Service Admin 11 suites/30 tests, typecheck, and changed-file ESLint pass; Energy Hub 15 suites/56 tests and typecheck pass; backend service 67 tests pass; Superadmin 18 files/82 tests and build pass (existing bundle/style budget warnings). DB-backed option loading and physical-device gauge visibility remain configuration/device dependent. |
| 2026-12-05 | Replaced service-job broadcast with nearest-first persistent offers, 20-second expiry/decline/offline reassignment, offer-gated feed and atomic acceptance; added foreground-only partner matching GPS plus idempotent upgrades for existing provider databases. | `backend/src/db/energy_provider/schema.js`, provider models/services/routes/server, provider smoke fixtures/tests, `energy_hub_app/src/services/jobLocation.ts`, dashboard/API, `backend/README.md` | Provider unit tests 18/18, SQLite workflow/migration smoke 126/126, HTTP smoke 53/53; Energy Hub 49 Jest tests and typecheck pass. Physical-device GPS and PostgreSQL multi-instance concurrency remain unverified. |
| 2026-12-05 | Added Razorpay-backed marketplace checkout with signed capture/expiry reconciliation; serialized concurrent Energy Hub OTP requests; hardened stale cart inventory, batched checkout writes, and blocked provider-paid cancellation until a refund workflow exists. | `backend/database/energy_service/migrations/047_marketplace_razorpay_payments.sql`, marketplace/payment services and tests, Service Admin marketplace screens, Energy Hub OTP screen/tests, `backend/README.md`, database schema snapshot | Migration 047 applied. Backend service tests 67/67; provider tests 17/17, workflow smoke 124/124, HTTP smoke 51/51; Service Admin 23 tests + typecheck; Energy Hub OTP screen 3 tests + typecheck. Dispatch remains area-based broadcast, not nearest-first; live Razorpay/OTP delivery, refund workflow and device flows remain unverified. |
| 2026-12-02 | Re-ran the automated QA suites for both mobile apps, backend, and Superadmin; updated the multi-user audit to keep real-device/provider journeys and simultaneous PostgreSQL acceptance explicitly unverified. | `QA_MULTIUSER_AUDIT_2026-12-02.md`, `PROJECT_CONTEXT.md` | Backend `npm test` passed (73 Superadmin, 8 provider unit, 117 workflow smoke, 51 HTTP smoke, 43 service); provider suite rerun passed. Energy Hub 41 tests + typecheck; Service Admin 22 tests + typecheck + lint; Superadmin 76 tests + build (bundle/style budget warnings). `/api/health` returned 200. No Android device or Superadmin UI available. SQLite single-connection smoke cannot test overlapping transactions; PostgreSQL staging race test remains required. |
| 2026-11-29 | File banayi (project guide + Zypli prototypes) | `PROJECT_CONTEXT.md` | — |
| 2026-11-29 | v2: golden rule, status levels L0–L5 (saare items unaudited), customer approval / job assignment / lifecycle / superadmin sections (PROPOSED), prototype references, task order audit-first | `PROJECT_CONTEXT.md` | — |
| 2026-11-29 | Section 5.4 added: prototype-only audit (HTML files padh kar verify kiya; apps/backend audit abhi baaki, Task 1 chalu) | `PROJECT_CONTEXT.md` | HTML grep/read evidence; no app/backend code seen |
| 2026-11-29 | Customer + partner approval workflows implemented; customer company approval migration/gates, partner protected-route gate/resubmission, Superadmin decision APIs + UI, suspension/reason/audit wiring | 18 backend/app/superadmin files + `028_company_approval.sql` | Superadmin build passed; mobile typechecks passed; Service Admin 12 tests passed; customer backend 22 focused tests passed; migration must be applied before runtime |
| 2026-11-29 | Backend startup environment repaired and migration blocker fixed | `.env`, `027_superadmin_static_data.sql`, `marketplace.js` | `npm run migrate` applied 027/028; `npm start` reached live API on port 3000; `/api/health` and `/` returned HTTP 200 |
| 2026-11-29 | Fixed Superadmin Postgres bootstrap cache refresh; isolated console integration tests from the configured DB; added customer review and partner suspend/reactivate regression tests | `backend/src/apps/superadmin/console-api/index.ts`, `infrastructure/postgres-store.ts`, `services/platform-directory.test.js`, `infrastructure/postgres-store.test.js`, `backend/src/apps/superadmin/console/index.js`, `backend/tests/superadmin-console.integration.test.js`, `backend/package.json`, `PROJECT_CONTEXT.md` | `npm run test:superadmin`: 61/61 pass; tests use isolated JSON/fake DB; no E2E or payout transfer verification |
| 2026-11-29 | Implemented manual RazorpayX partner payouts with persistent attempts, eligibility/dispute rechecks, idempotent retries, signed webhook deduplication, and partner self-mark denial | `backend/database/energy_service/migrations/036_razorpayx_payouts.sql`, `037_razorpayx_bank_fingerprint.sql`, `backend/src/apps/superadmin/console-api/services/admin-razorpayx-payouts.js`, `operations-directory.js`, `http/routes.ts`, `server.js`, `backend/src/services/energy_provider/earningsService.js`, `backend/.env.example`, `backend/README.md`, `backend/package.json`, `PROJECT_CONTEXT.md` | `npm run test:superadmin`: 66/66; `npm run test:service`: 40/40; syntax/diff checks pass; `npm run migrate` applied migrations 036/037 to the configured dev DB. Mocked provider only; no live credentials or transfers |
| 2026-11-29 | Hardened Energy Hub job completion: verify sign-off against the stored job OTP, reject client-supplied parts totals, calculate bills from persisted parts, and guard against duplicate completion writes. Traced and documented the still-missing customer-request-to-marketplace bridge. | `backend/src/models/energy_provider/JobModel.js`, `backend/src/services/energy_provider/workflowService.js`, `backend/src/scripts/energy_provider/smoke.harness.js`, `smoke.cases.accept.js`, `http.harness.js`, `http.smoke.js`, `PROJECT_CONTEXT.md` | `npm run test:provider`: isolated SQLite workflow smoke 111/111 and HTTP smoke 51/51. OTP issuance/delivery, approved part pricing, and request/status synchronization remain unimplemented; workflow is not end-to-end complete. |
| 2026-11-29 | Connected customer Quick Service requests to Energy Hub marketplace in one PostgreSQL transaction; synchronized assignment/progress/completion/cancellation and history; added partner estimates with customer approval before parts are billable; added job-scoped OTP completion and fixed the PostgreSQL purpose constraint with migration 038. | Customer service model/service/presenter/routes/controller/validator; provider `ServiceRequestSyncModel`, job/workflow services/models/routes; Energy Service OTP service; both mobile API/workflow screens; `038_service_completion_otp.sql`; provider workflow tests; `PROJECT_CONTEXT.md` | `npm run test:provider` (2 unit, 111 workflow, 51 HTTP pass); `npm run test:service` (40 pass); Energy Hub typecheck + 9 suites/34 pass; Service Admin typecheck + 3 suites/12 pass + lint. PostgreSQL migration applied; rollback-only PostgreSQL checks verified request publication, status/history sync, quote approval/parts/payout, and OTP purpose acceptance/rejection. OTP HMAC persistence/verification passed with the SMS adapter mocked. Real SMS/email delivery and mobile device E2E remain unverified (`L3`, not complete). |
| 2026-11-29 | Fixed Energy Hub registration navigation after OTP: login now carries a one-time destination to RootNavigator, which resets into PersonalInfo/Status/Home after the authenticated stack is mounted instead of dispatching `replace` from the removed auth stack. | `energy_hub_app/src/providers/AuthProvider.tsx`, `src/navigation/RootNavigator.tsx`, `src/screens/auth/RegisterScreen.tsx`, `src/screens/auth/OtpScreen.tsx`, related auth/navigation tests, `PROJECT_CONTEXT.md` | Energy Hub typecheck passed; Jest 10 suites/36 tests passed, including registration OTP → PersonalInfo and RootNavigator post-login route handoff. Real device flow remains unverified. |
| 2026-11-29 | Fixed onboarding header back behavior when PersonalInfo is the only route: use shared go-back-or-home logic so the arrow returns to Home instead of emitting an unhandled GO_BACK. | `energy_hub_app/src/screens/registration/RegistrationFlowScreen.tsx`, `src/screens/registration/__tests__/RegistrationFlowScreen.test.tsx`, `PROJECT_CONTEXT.md` | Registration flow tests 2/2 pass; typecheck passed. |
| 2026-11-29 | Fixed Energy Hub phone validation: normalize pasted/formatted `+91` and leading-zero numbers before sending registration/login requests; validate 10-digit Indian numbers consistently with the backend and show a specific validation message. | `energy_hub_app/src/components/PhoneNumberInput.tsx`, `src/screens/auth/RegisterScreen.tsx`, `src/screens/auth/LoginScreen.tsx`, `src/screens/auth/__tests__/RegisterScreen.test.tsx`, `PROJECT_CONTEXT.md` | Focused RegisterScreen Jest test and Energy Hub typecheck passed; live OTP delivery and physical-device input remain unverified. |
| 2026-11-29 | Fixed the missing Energy Hub Professional step controls for experience and qualification; the form now saves those selections alongside the chosen categories and reports which required field is missing. | `energy_hub_app/src/screens/registration/RegistrationFlowScreen.tsx`, `src/screens/registration/__tests__/RegistrationFlowScreen.test.tsx`, `PROJECT_CONTEXT.md` | Registration flow tests 3/3 pass; Energy Hub typecheck passes. Real onboarding/backend device flow remains unverified. |
| 2026-11-29 | Clarified the customer completion-OTP path on the Service Done screen and fixed FormNavigation's RN web warning by passing the scroll component reference to `measureLayout` instead of a numeric handle. | `service_admin_app/src/screens/app/QuickService/ServiceDoneScreen.js`, `service_admin_app/src/components/forms/FormNavigation.js`, `service_admin_app/src/flows/formNavigation.test.js`, `PROJECT_CONTEXT.md` | `npm test`: 3 suites/13 tests passed; `npm run typecheck` passed. Actual SMS delivery and device/web UI flow remain unverified. |
| 2026-11-29 | Added development-only Service Admin OTP display and tap-to-fill after login/registration; enabled the local dev mailbox, removed fake offline OTP success responses, corrected raw Indian mobile validation, and added gated backend console logging for local OTPs. OTPs are logged/returned only in development when the dev mailbox opt-in is enabled. | `backend/src/services/energy_service/otp.service.js`, `backend/.env.example`, `backend/tests/energy_service/unit/otp.test.js`, `service_admin_app/src/api/mockData.js`, `service_admin_app/src/utils/phone.js`, Service Admin auth screens and OTP flow tests, `PROJECT_CONTEXT.md` | Service Admin Jest 6 suites/17 tests, typecheck and focused ESLint pass; backend `npm run test:service` 41/41 pass. Device delivery remains unverified. |
| 2026-11-29 | Added company-industry fallback options to Service Admin registration so the Industry dropdown remains usable if the backend catalog is empty; backend-provided options still take precedence. | `service_admin_app/src/utils/companyIndustries.js`, `service_admin_app/src/components/forms/CompanyForm.js`, `service_admin_app/src/flows/companyIndustries.test.js`, `PROJECT_CONTEXT.md` | Service Admin Jest 7 suites/19 tests, typecheck and focused ESLint pass. |
| 2026-11-30 | Removed only explicitly `is_demo = TRUE` company/account/site/device/AMC/invoice rows with forward migration 040; made job-offer notifications idempotent under concurrent dispatch with a unique database key; added targeted availability, marketplace, response, and notification indexes; documented LAN-device setup and honest scale limits; cleared the Superadmin example email to prevent accidental demo bootstrap. Updated provider smoke fixtures to satisfy current contact and service-area validation. | `backend/database/energy_service/migrations/040_remove_demo_company_data.sql`, `backend/src/db/energy_provider/schema.js`, `backend/src/db/energy_provider/index.js`, `backend/src/models/energy_provider/MarketplaceModels.js`, `backend/src/services/energy_provider/serviceOfferDispatch.js`, provider tests/smoke fixtures, `backend/.env.example`, `backend/README.md`, `PROJECT_CONTEXT.md` | `npm test`: 279/279 checks pass. Migration 040 is applied; all flagged demo counts are zero and unflagged counts are unchanged. SQLite parallel-offer smoke passes. Live payment/SMS integration and 20M-user capacity remain unverified. |
| 2026-12-02 | Stabilized customer/partner/Superadmin workflows; fixed Superadmin backend and UI test failures, UUID customer chat identity, migration 041’s BIGINT/UUID mismatch, and the tracking-availability fixture. Applied migrations 041/042 to the candidate local database and reran the complete suites. | `QA_MULTIUSER_AUDIT_2026-12-02.md`, `backend/README.md`, migrations `041`/`042`, customer and partner apps, Superadmin console | Complete backend passes: Superadmin 73/73, provider 8 unit + 117 workflow + 51 HTTP, service 43/43. Superadmin UI 76/76, Energy Hub 41/41, Service Admin 22/22. Razorpay, Twilio, push, real devices, and six-user concurrency remain unverified. |
| 2026-12-02 | Added one-time completed Quick Service customer reviews, partner aggregate ratings, and a Superadmin top-three photo/initials podium with a full ranked list. | Migration `043_customer_job_ratings.sql`, customer rating service/API and Service Done screen, platform directory, Superadmin dashboard, focused tests, `backend/README.md` | Backend service 49/49, backend Superadmin 73/73, provider 8 unit + 117 workflow + 51 HTTP, Service Admin 23/23 + typecheck/lint, Superadmin 77/77 + build. Migration 043 is not applied here; emulator, staging integrations, and authenticated UI journey remain unverified. |
| 2026-12-02 | Fixed UUID-safe chat block lookups, removed the post-rollback busy-flag race, added GPS-history expiry cleanup, made podium tie-break/photo initials deterministic, and clarified masked calling as coming soon with no number exposure. Added regression tests and an implementation/release QA guide; added Payment Link/webhook tests to the main service test command. | `jobCommunicationService.js` and tests, `jobAcceptService.js` and tests, migration `044_uuid_safe_job_communication.sql`, location model/server/smoke, Superadmin dashboard/component tests, Energy Hub masked-call screen/test, `backend/package.json`, `backend/README.md`, `QA_MULTIUSER_AUDIT_2026-12-02.md`, `PRODUCTION_READINESS_REPORT_2026-12-02.html`, `GRAVITYHUB_RELEASE_QA_GUIDE_2026-12-02.md` | Backend Superadmin 73, provider 17 unit + 121 workflow + 51 HTTP, service 53; Energy Hub 42 + typecheck; Service Admin 23 + typecheck/lint; Superadmin 79 + build. All pass. Migrations 043/044, emulator, actual providers, PostgreSQL 6×6 and backup restore remain unverified. |
| 2026-12-07 | Completed a project-wide dropdown audit. Root DB cause: schema migrations were marked applied while canonical seed rows were absent. Added a transactional, idempotent startup repair using existing service/catalog/manufacturer seed SQL, plus validation that active select/multiselect fields and choice steps have options; partial service catalogs fail explicitly rather than being reseeded. Fixed Service Admin's successful-empty offline option mocks, catalog response validation, loading/error states, and the Energy Hub profile completion gauge layout. Restored DB data without changing company/site records. Built both new release APKs and removed stale debug/demo APKs. | `backend/database/energy_service/migrate.js`, `migrate.test.js`, `backend/package.json`, `backend/README.md`; Service Admin `mockData.js`, `useCatalog.js`, `Select.js`, `ManufacturerPicker.js`, Emergency and Quick Service screens, option tests; Energy Hub `PartnerProfileScreen.tsx`; `PROJECT_CONTEXT.md` | Configured DB verified: 97 active catalog items across 16 groups, 8 active service categories, 63 active steps, 146 active choice options, 281 active form fields, 1,029 active field options, 9 statuses; zero active select/multiselect fields or choice steps without options; companies/sites remain 2/2. Backend service tests 69/69 pass; previous mobile/Superadmin focused suites, typechecks and Superadmin build pass; `git diff --check` passes (line-ending warnings only). Release APKs: `energy_hub_app/android/app/build/outputs/apk/release/app-release.apk` (48,973,735 bytes), `service_admin_app/android/app/build/outputs/apk/release/app-release.apk` (74,410,870 bytes); both signature-verified with the configured Android debug key, not Play Store production-signed. Old APK inventory is clear except these two new releases. Device/E2E dropdown interaction and production signing remain unverified. |
| 2026-12-07 | Fixed the partner service-job acceptance deadline mismatch: service offers expire after 20 seconds, but the partner UI had displayed the customer SLA and left Accept enabled against stale offers. The offer API now returns `offerExpiresAt` only to the current recipient; the jobs feed and detail screen show the real deadline, disable stale acceptance, refresh after conflict/expiry, and poll active offer details. | `backend/src/models/energy_provider/MarketplaceModels.js`, `src/services/energy_provider/jobCoreService.js`, `src/services/energy_provider/jobCoreService.test.js`, `src/scripts/energy_provider/smoke.cases.accept.js`, `backend/package.json`, `backend/README.md`; `energy_hub_app/src/screens/marketplace/JobsScreen.tsx`, `JobDetailScreen.tsx`, `jobFeed.ts`, their focused tests; `PROJECT_CONTEXT.md` | Provider acceptance/dispatch unit tests 23/23 pass; HTTP smoke 55/55 pass; Energy Hub focused UI tests 8/8 pass and typecheck passes. Marketplace smoke confirms recipient-only deadline propagation and acceptance but has one separate approved-expertise filter failure (131 checks pass, 1 fails). Updated partner release APK built at `energy_hub_app/android/app/build/outputs/apk/release/app-release.apk` (48,973,735 bytes), debug-key signed. Live authenticated production API and device acceptance remain unverified; deploy backend before relying on `offerExpiresAt` from the production API. |
| 2026-12-07 | Removed the Service Admin company-approval wait while preserving Energy Hub partner KYC approval; completed the nearest-first 10 km service offer flow, recipient-only site coordinates, customer acceptance event/alert, foreground trip estimates and confirmed cancellation estimates; added site-pin guidance and check-in GPS validation. | Company onboarding, service dispatch, job acceptance/workflow, trip fee and customer service APIs/models; Energy Hub marketplace/workflow screens; Service Admin Quick Service and cancellation screens; focused regression tests; `backend/README.md`; `PROJECT_CONTEXT.md` | Backend provider: 30/30 unit tests, SQLite workflow smoke 135/135 and HTTP smoke 55/55; backend service 69/69; customer onboarding integration 1/1; Energy Hub 15 suites/59 tests + typecheck; Service Admin 11 suites/30 tests + typecheck/lint; `git diff --check` passes. Real devices, production push/GPS, and payment-provider journeys remain unverified. Travel/visit fees remain estimates only; trip-fee payment integration and reasoned Superadmin discounts are not implemented. |

---

## 13. Open questions (user se poochna)
- [x] Customer service companies auto-approve on creation; Energy Hub partner KYC approval remains required.
- [x] Customer cancellation estimate: no fee before tracked travel; en route outbound + equal return at ₹12/km; on site ₹200 + ₹12/km one-way. Estimates only; no automatic collection.
- [x] Matching: nearest eligible partner within their configured travel radius and 10 km maximum; no rating/capacity weighting.
- [x] Final brand naam: GravityHub.
- [x] Customer service-payment provider: Razorpay Payment Links; partner payout provider: RazorpayX manual IMPS. Marketplace product checkout now also uses Razorpay Payment Links; live credentials/webhook configuration and provider verification are still required. Supplier settlement is not implemented.
- [ ] Launch date / store release plan?
- [ ] Prototype UI kitna exactly copy karna hai, kitna naya?

---

## 14. VS Code AI ke saath use
1. Root mein `PROJECT_CONTEXT.md` rakho (chaho to `AGENTS.md` / `CLAUDE.md` / `.github/copilot-instructions.md` ki copy bhi).
2. Har session ka pehla prompt: **"PROJECT_CONTEXT.md padho. Golden Rule follow karo. Section 10 ka pehla unfinished task karo, evidence ke saath file update karo."**
3. Kaam ke baad diff check karo: koi level evidence ke bina upar nahi gaya hona chahiye.
