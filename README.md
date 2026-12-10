# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Deployment modes

Two builds come out of the same source:

| Command                | Rendering                                      | Output         | Use                               |
| ---------------------- | ---------------------------------------------- | -------------- | --------------------------------- |
| `npm run build`        | SSR (TanStack Start on Nitro/Cloudflare)       | `.output/`     | Cloudflare Workers, SSR hosts     |
| `npm run build:static` | Prerendered HTML hydrated in the browser (SPA) | `dist/client/` | GitHub Pages, S3, any static host |

The static build sets `PAGES_STATIC=1`, which turns off Nitro and prerenders every route. It
also writes `404.html` (a copy of the shell) and `.nojekyll`, so deep links and
underscore-prefixed files work on GitHub Pages. `GITHUB_PAGES_BASE=/repo/` sets the sub-path
the site is served from; every generated URL, the MSW worker, the router basepath and the
storage namespace derive from it.

```sh
npm run build:static          # at the origin root ("/")
GITHUB_PAGES_BASE=/repo/ npm run build:static   # served from /repo/
npm run preview:static        # serve dist/client locally
```

`localStorage` is namespaced by the MD5 of that sub-path, so `/`, `/repo/` and each
`/repo/preview-builds/<branch>/` preview keep separate demo state on one origin.

## Demo login and data

Signed out, `/` is a short introduction with links into two ways to explore:

| Route      | What it is                                                                                                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sign-in` | A sign-in form: email + password, or a fake passkey prompt for accounts that have one. Checked by the MSW-only `POST /api/demo/login`. Candidates added through outreach can use it with `demo-password`. |
| `/demo`    | A one-click persona picker — jump straight into anyone's diary, no form.                                                                                                                                  |
| `/login`   | Alias for `/sign-in` so older links still work.                                                                                                                                                           |

Every demo account uses the password `demo-password` (e.g. `admin@example.com`). The admin and
Maya Chen also accept the passkey option. These credentials are demo fixtures in
[`src/mocks/db.ts`](./src/mocks/db.ts), not a security boundary.

- `admin@example.com` — the admin. Signs in by password or passkey. Sees everyone, can **view as**
  any person (their account stays their own), sets the organisation window, and is always
  read-only: an admin looks at schedules, never offers or books time. Their home page is an
  **overview** rather than a diary: how much time is waiting to be booked, which bookings are
  upcoming or lapsed, and each candidate's queue. Their screening calls default to **15-minute**
  slots (each person can change their own default length in Settings).
- Two people offering availability (hosts).
- Employees from Vietnam, the UK and Germany who book **mentoring and office hours**.
- Interview candidates from France, Italy, Estonia and Vietnam who book **named interview
  rounds** ("Interview · Technical interview (round 2 of 3)"), in order and weeks apart.

Time is offered for one audience or the other, so candidates only ever see interview slots and
employees only ever see mentoring and office hours. Anyone holding a booking can cancel it — the
time goes back to the pool for someone else and the cancellation is kept on the record — and
**Cancel all upcoming** (on a candidate's own page, or per candidate in the admin overview) gives
back everything still to come in one go, e.g. when a candidate accepts another offer.

An admin reserves time from their screening diary: **Book a candidate** adds a brand-new person
(name, email, phone), while **Reserve for someone** puts an existing person in a free slot — it
lands on their own diary and is recorded as booked by the admin.

The seed is about three months of weekday-only interviews plus some cancellations. The
organisation window defaults to 09:00–17:00, Monday–Friday; people can narrow their own hours and
days inside it, but never widen them, and no change is accepted that would leave an existing
booking outside the window.

`public/empty-state.json` is a ready-made empty demo state (the admin and the hosts, no slots).
Use **Blank example** in the header to load it when you want a clean slate without hunting for a
file.

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
