# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Project: Minimo

A French territorial logistics planning application that generates optimized tours between French communes.

### Key Features
- Select region → department → starting commune
- Choose number of villages (2–35) and generation mode (logical/random)
- Logical mode: nearest-neighbor algorithm
- Random mode: randomized route selection
- Interactive Leaflet map with numbered markers and polylines

### Data
- 163 French communes across 7 regions and 18 departments seeded in PostgreSQL
- Regions: Bretagne, Normandie, Occitanie, Pays de la Loire, Bourgogne-Franche-Comté, Auvergne-Rhône-Alpes, Nouvelle-Aquitaine

### Seed data
Run: `pnpm --filter @workspace/scripts run seed-communes`

## Structure

```text
artifacts-monorepo/
├── artifacts/
│   ├── api-server/         # Express API server (all routes)
│   └── minimo/             # React + Vite frontend (at /)
├── lib/
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/
│   └── src/
│       └── seed-communes.ts  # Seeds French postal directory
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── tsconfig.json
└── package.json
```

## API Routes

- `GET /api/regions` — all French regions
- `GET /api/departements?region=<code>` — departments by region
- `GET /api/communes?departement=<code>` — communes by department
- `POST /api/generate-route` — generate a village tour

## Database Schema

### communes table
- `id` (serial PK)
- `nom` (commune name)
- `code_postal`
- `departement` (code)
- `departement_nom`
- `region` (code)
- `region_nom`
- `lat`, `lng` (real coordinates)

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references.

- **Always typecheck from the root** — run `pnpm run typecheck`
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes in `src/routes/`:
- `health.ts` — health check
- `territorial.ts` — regions, departments, communes
- `generateRoute.ts` — route generation algorithm

Route algorithm in `src/lib/routeGenerator.ts`.

### `artifacts/minimo` (`@workspace/minimo`)

React + Vite frontend with Leaflet maps.

- Entry: `src/main.tsx`
- App: `src/App.tsx`
- Pages: `src/pages/RouteGenerator.tsx`
- Map component: `src/components/MapPanel.tsx`
- Deps: leaflet, react-leaflet, @tanstack/react-query, framer-motion

### `lib/db` (`@workspace/db`)

Database layer. Schema: `src/schema/communes.ts`

### `lib/api-spec` (`@workspace/api-spec`)

OpenAPI 3.1 spec + Orval codegen config.

Run codegen: `pnpm --filter @workspace/api-spec run codegen`

### `scripts` (`@workspace/scripts`)

Utility scripts including commune data seeding.
