# API Routes (`/api`)

## Overview
Groups the Next.js App Router HTTP API route handlers that serve deal account creation/archiving, objection lifecycle transitions, raw transcript extraction, call-note ingestion, AI deal-copilot generation, outbox sync, runtime health telemetry, and scoped example memory seeding.

## Subdirectories & Boundaries
- `accounts`: [./accounts/README.md](./accounts/README.md) — `GET /api/accounts` (`?includeArchived=true`) and `POST /api/accounts` (custom user deal creation), plus `[id]` ([./accounts/[id]/README.md](./accounts/[id]/README.md)) and `objections/[objectionId]` ([./accounts/[id]/objections/[objectionId]/README.md](./accounts/[id]/objections/[objectionId]/README.md)).
- `calls`: [./calls/README.md](./calls/README.md) — `POST /api/calls` (call ingestion, stakeholder upsert, objection resolution, and hardened playbook promotion) and `extract` ([./calls/extract/README.md](./calls/extract/README.md)).
- `copilot`: [./copilot/README.md](./copilot/README.md) — `POST /api/copilot` (0-call cold start, bounded pre-recall sync flush, stage/user scoping, and Groq generation).
- `health`: [./health/README.md](./health/README.md) — `GET /api/health` (runtime Hindsight/Groq modes, errors, and local storage diagnostics).
- `seed`: [./seed/README.md](./seed/README.md) — `GET`/`POST /api/seed` (scoped example reset preserving user deals and user-promoted patterns).
- `sync`: [./sync/README.md](./sync/README.md) — `POST /api/sync` (bulk pending outbox flush to Hindsight Cloud).
