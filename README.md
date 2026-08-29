# flying-suicat

A competitive browser game for mobile and desktop. Pick **suicat** or **evan**, pass the obstacles, and compete for a place in the global Top 100.

## Features

- Responsive canvas gameplay with touch, mouse, Space, and Arrow Up controls
- Two selectable pilots: suicat and evan
- Unique player names protected by private player codes
- Server-verified runs and a persistent Top 100 leaderboard
- Cloudflare D1 persistence with Drizzle migrations

## Local development

Requirements: Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

The app expects a Cloudflare D1 binding named `DB`. Replace the placeholder database ID in `vite.config.ts` with your D1 database ID, then apply the migration in `drizzle/0000_new_polaris.sql`.

## Build

```bash
npm run build
```

The production worker and static assets are generated under `dist/`.

## Player identity

Each new player receives a private code once. The name is public on the leaderboard; the code is never returned by leaderboard endpoints. A returning player must provide the exact matching name and code.
