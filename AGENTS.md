## Project rules
- No backend yet: MSW (src/mocks/handlers.ts) serves /api/*, reading and writing localStorage via src/mocks/db.ts — keeps a cohesive single-machine demo; swap for a real API later without touching UI.
- Booking rules live as pure functions in src/mocks/db.ts and are tested in src/test/booking-rules.test.ts — the one place rules are enforced.
- Mock login is useCurrentUser (src/hooks/use-current-user.tsx); the user id is sent as the x-user-id header — replace with real auth later.
- Times stored as UTC ISO; displayed and entered in the user-selected timezone via src/lib/time.ts.
- App providers (MockProvider, CurrentUserProvider, AppHeader) wrap <Outlet /> in __root.tsx — so every page (/, /settings) shares the mock API and user.
- Host settings (days-out from start of day, working hours + days in the host timezone, availability types with colour + optional soft/hard weekly caps) live in DemoState.settings; windowProblem/hard caps enforced in db.ts and reused by the calendar to grey out cells, soft caps only warn in UI — one place for rules.
- The host calendar is a custom component (src/components/booking/AvailabilityCalendar.tsx), not a library — keeps the demo dependency-free.
- Slot times are UTC ISO; each write also stores Slot.meta {tz, locale, createdAt, updatedAt} from the author's browser — for debugging timezone issues, never used for display.
- Time entry uses native date/time/select inputs grouped in a fieldset (SlotTimeFields) — the user rejected custom pickers and length dropdowns.
