# The Croppers — Full Project Context
> **Last Updated**: November 11, 2026  
> **Purpose**: Complete project handoff / onboarding context for AI or developer  
> **Owner**: Varun (Developer + Salon Owner's Technical Consultant)  
> **Salon Owner**: Alok (Superadmin)

---

## 1. What Is This Project?

**The Croppers** is a premium men's hair salon based in **Jabalpur, Madhya Pradesh, India**. This is a custom-built full-stack web application that serves two distinct purposes:

1. **Public Customer Website** (`thecroppers.in`) — Online presence: home, about, services, gallery, contact, and online appointment booking.
2. **Internal Salon Manager** (`thecroppers.in/admin`) — Day-to-day salon operations: appointment management, staff management, payroll/incentive tracking, media management, salon settings, and reporting.

> The app is currently a **V1 MVP** — functional but many production-grade features are still planned (see Roadmap).

---

## 2. Tech Stack

| Layer | Technology | Version |
|:---|:---|:---|
| Frontend Framework | Angular (Standalone Components) | v22.2.0 |
| Language | TypeScript | ~5.8 |
| Styling | CSS Custom Properties (Design System) | Custom |
| Backend / Database | Supabase (PostgreSQL + Auth + Storage) | v2.117.2 |
| Auth | Supabase Auth (`signInWithPassword`) | Built-in |
| Hosting | (Not yet deployed — local dev) | — |
| Testing | Vitest (via Angular CLI) | 48 tests, all passing |

**No third-party UI frameworks** (no Angular Material, no Tailwind). All UI is hand-crafted with a custom CSS design system using CSS variables.

---

## 3. Project Directory Structure

```
the-croppers/
├── src/
│   ├── app/
│   │   ├── app.ts                          # Root component (header/footer toggle logic)
│   │   ├── app.html                        # Root template
│   │   ├── app.routes.ts                   # All routes (lazy loaded)
│   │   ├── core/
│   │   │   ├── guards/
│   │   │   │   ├── admin-auth.guard.ts     # Checks isAuthenticated()
│   │   │   │   └── superadmin.guard.ts     # Checks isSuperadmin()
│   │   │   ├── models/
│   │   │   │   ├── admin.model.ts
│   │   │   │   ├── booking.model.ts
│   │   │   │   ├── export.model.ts
│   │   │   │   ├── service.model.ts
│   │   │   │   ├── salon.model.ts
│   │   │   │   ├── media.model.ts
│   │   │   │   └── slot.model.ts
│   │   │   ├── services/
│   │   │   │   ├── supabase.service.ts     # Supabase client singleton
│   │   │   │   ├── admin.service.ts        # Core: staff, appointments, auth (~1400 lines)
│   │   │   │   ├── booking.service.ts      # Public booking flow
│   │   │   │   ├── salon.service.ts        # Services, categories, opening hours
│   │   │   │   ├── export.service.ts       # Payroll, incentives, CSV export
│   │   │   │   └── media.service.ts        # Gallery media management
│   │   │   └── directives/
│   │   │       └── scroll-reveal.directive.ts
│   │   ├── features/
│   │   │   ├── home/
│   │   │   ├── about/
│   │   │   ├── services/
│   │   │   ├── gallery/
│   │   │   ├── contact/
│   │   │   ├── booking/                    # Public multi-step booking form
│   │   │   └── admin/
│   │   │       ├── login/
│   │   │       ├── layout/                 # Admin nav bar + router outlet
│   │   │       ├── dashboard/
│   │   │       ├── appointments/
│   │   │       ├── staff/                  # Superadmin only
│   │   │       ├── services/               # Superadmin only
│   │   │       ├── export/                 # Superadmin only
│   │   │       ├── media/                  # Superadmin only
│   │   │       └── settings/               # Superadmin only
│   │   └── shared/components/header/ + footer/
│   └── environments/environment.ts
```

---

## 4. Supabase Project Details

| Field | Value |
|:---|:---|
| Project URL | `https://yuytnexcomuscsbmtugv.supabase.co` |
| Publishable / Anon Key | `sb_publishable_sqYrrAblQGwDMw32kaUqyg_x887dtYl` |
| Salon ID | `f8d3c307-37a2-465c-902f-e023974aa562` |

### Database Tables

| Table | Purpose |
|:---|:---|
| `salons` | Salon settings |
| `staff` | Staff profiles (name, role, salary, incentive_percentage) |
| `service_categories` | Hair, Beard, Skin, etc. |
| `services` | Individual services with price & duration_minutes |
| `customers` | Customer phone + name |
| `appointments` | Master appointments (uses `total_price`, NOT `price`) |
| `appointment_services` | Junction: services per appointment (NO `price` column here) |
| `appointment_service_staff` | Junction: staff per appointment_service |
| `staff_incentives` | Monthly incentive records |
| `staff_attendance` | Daily attendance |
| `media_items` | Gallery images |

### Critical Column Notes (Bugs Already Fixed)
- `appointments.price` does NOT exist → use `appointments.total_price`
- `appointments.service_id` does NOT exist → services live in `appointment_services`
- `appointment_services.price` does NOT exist → use `services.price` via join

---

## 5. Authentication & Role System

| Role | Access Level |
|:---|:---|
| `superadmin` | Full CRUD across all data |
| `staff` | Read/write ONLY their own assigned appointments |

### Real Accounts (Supabase Auth)

| Person | Email | Role |
|:---|:---|:---|
| Alok (Owner) | `thecropperz@gmail.com` | `superadmin` |
| Varun | `varunrajore@live.com` | `staff` |
| Shruti | TBD | `staff` |

User metadata must be set at account creation in Supabase Dashboard:
```json
{ "name": "Alok", "role": "superadmin" }
{ "name": "Varun", "role": "staff" }
```

### Staff Data Isolation
- Staff see ONLY appointments where their `staffId` appears in `assignedStaff`.
- Varun cannot see Shruti's appointments and vice versa.
- Superadmin sees ALL appointments across all staff.
- Superadmin CANNOT impersonate staff — they log in as themselves only.

---

## 6. Header/Footer Visibility Logic

Shows on all non-admin routes. Hides on all `/admin/*` routes:

```typescript
readonly isAdminRoute = computed(() => {
  const url = this.currentUrl();
  const cleanUrl = url.startsWith('/') ? url : '/' + url;
  return cleanUrl.startsWith('/admin');
});
readonly showHeaderFooterSignal = computed(() => !this.isAdminRoute());
```

> Previously it also checked `isAuthenticated()` which caused the customer header to vanish when staff were logged in. FIXED.

---

## 7. Business Rules

### Commission / Incentive
- Commission is ONLY earned on `status === 'completed'` appointments.
- `booked`, `cancelled`, `no_show` = NO commission.
- Formula: `total_price × incentive_percentage / 100`
- Rate stored per staff in `staff.incentive_percentage` (default 15%)

### Appointment Status Lifecycle (Current)
```
booked → completed
booked → cancelled
booked → no_show
```

### Walk-In vs Online Bookings
- Walk-ins created by staff → `owner_approval_status = 'pending'` (requires Superadmin EOD review)
- Online bookings / Superadmin bookings → `owner_approval_status = 'approved'`

### Slot Generation
- 30-minute increments
- Checks Supabase for existing appointments to mark slots Unavailable
- Only future/today dates available

---

## 8. Known Bugs Fixed in This Session

| Bug | Fix |
|:---|:---|
| 300ms AbortController cancelling Supabase requests | Removed in `supabase.service.ts` |
| `price` column error on appointments insert | Changed to `total_price` |
| `service_id` column error on appointments | Removed — use `appointment_services` |
| `appointment_services.price` column error | Removed — use `services.price` |
| UUID validation errors (22P02) | Added `isUuid()` regex guard |
| Staff assignment not persisting (always "Unassigned") | Fixed `assignStaff()` to auto-create `appointment_services` rows |
| Header/footer missing after navigating back from admin | Fixed: visibility based on route only |
| Default date filter showing only today | Changed default to `selectedDateMode = 'all'` |
| Quick Evaluation Sign-in demo buttons | Fully removed from admin login |
| Hardcoded demo credentials in login form | Cleared — fields start empty |

---

## 9. Test Suite

**48 unit tests — all passing**

```bash
HOME=/tmp npx ng test --watch=false
HOME=/tmp npx ng build
```

---

## 10. Known Gaps (Not Yet Implemented)

| Gap | Priority |
|:---|:---|
| "Complete" button not disabled for future bookings | 🔴 High — financial integrity risk |
| No `Checked In` / `In Progress` appointment states | 🔴 High |
| Commission on gross not net-of-discount | 🔴 High |
| No end-of-day cash reconciliation report | 🟠 Medium |
| No WhatsApp notifications | 🟠 Medium |
| Fast walk-in quick-book UI (< 30 seconds) | 🟠 Medium |
| Customer CRM profiles (visit history, notes) | 🟡 Low |
| Ghost booking / high cancel-rate detection | 🟡 Low |
| Retail product inventory | 🟡 Low |
| No-show prevention (2-hr reminder) | 🟡 Low — needs Supabase pg_cron |
| Re-booking retention (28-day reminder) | 🟡 Low — needs Supabase pg_cron |
| Google review gating (5★ → Google / 1-3★ → owner) | 🟡 Low |
| Stylist private notes on clients | 🟡 Low |
| 15-min buffer between bookings | 🟡 Low |
| Tip / gratuity tracking | 🟡 Low |
| GST-compliant billing | 🟡 Low |
| Discount / promo code system | 🟡 Low |

---

## 11. Planned Roadmap

### Phase 1 — Operational Core
- [x] Appointment lifecycle: `Checked In` → `In Progress` → `Completed`
- [x] Disable "Complete" for future-dated bookings (service guard & UI disabled state)
- [x] Fast walk-in quick-book flow (phone auto-lookup, quick service chips, immediate seat/queue actions)
- [x] End-of-day cash reconciliation (Cash vs UPI register breakdown, revenue split, incentive liability)
- [x] Live per-stylist chair/schedule day view (Superadmin Live Floor Board + Staff station lifecycle)

### Phase 2 — Business Intelligence
- [x] Commission on net (post-discount) amount
- [x] Mid-service add-on billing at checkout modal (plus payment mode & pass-through stylist tip)
- [x] GST-compliant invoice (optional 18% GST excluded from stylist commission base)
- [x] Customer CRM profile pages (`/admin/customers` with visit history, lifetime spend, preferred stylist & preference notes)

### Phase 3 — Automation & Retention
- WhatsApp Cloud API (booking confirm, reminder 2hrs before, completion receipt, cancellation)
- Google Review gating
- 28-day re-booking retention message
- No-show prevention reminders

### Phase 4 — Advanced
- Retail inventory & separate retail commission
- Discount / promo codes
- Ghost booking / fraud detection
- Multi-branch support
- Mobile PWA for staff

---

## 12. Absolute Rules (Never Break These)

1. **NEVER `git commit` or `git push`** without explicit owner confirmation.
2. **NEVER hard-code credentials** in source code.
3. **Commission only on `completed` status** — never on booked/future.
4. **Staff data isolation is non-negotiable** — Varun cannot see Shruti's data.
5. **Superadmin cannot impersonate staff** — read/write over all data, but logs in as themselves.
6. **All 48 unit tests must pass** before any change is considered done.

---

## 13. Salon Business Context

| Field | Value |
|:---|:---|
| Salon Name | The Croppers |
| City | Jabalpur, Madhya Pradesh, India |
| Phone | +91 78488 27245 |
| Currency | INR |
| Timezone | Asia/Kolkata (UTC+5:30) |
| Hours | Sun 10AM–6PM, Mon–Fri 10AM–8PM, Sat 10AM–9PM |
| Services | Hair, Beard, Skin treatments |
| Payment | Cash, UPI/QR, Card |

---

## 14. How to Run

```bash
npm install
HOME=/tmp npx ng serve        # Dev server: http://localhost:4200
HOME=/tmp npx ng test --watch=false   # Run tests
HOME=/tmp npx ng build        # Production build
```

---

*Generated: November 11, 2026*
