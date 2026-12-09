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

| Command | Rendering | Output | Use |
| --- | --- | --- | --- |
| `npm run build` | SSR (TanStack Start on Nitro/Cloudflare) | `.output/` | Cloudflare Workers, SSR hosts |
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

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
