# ShotGrade

**Every shot tells a story.**

Help golfers understand why they score what they score, distinguish execution from outcome, and focus their improvement efforts where they matter most.

Simple on the course. Powerful off the course. Measure what you can control. Turn insight into improvement.

---

Offline-first PWA (React + TypeScript + Vite, IndexedDB via Dexie). Implements PRD v0.1 V1 requirements R02–R08 with a manual/preset course fallback for R01.

- `src/domain/` pure scoring engine, shot-code parser, round operations. Tested against Round 001 (RGA Blue, 90).
- `src/data/` local persistence (saved after every tap) and JSON/CSV export.
- `src/ui/` on-course entry, hole review, round report, trends, settings.

```
npm install
npm test        # vitest, Round 001 golden data
npm run test:db # cloud schema + owner-only rules against a throwaway local Postgres 16
npm run dev
npm run build   # dist/ is a static, installable PWA
```

## Cloud accounts (optional)

Invite-only accounts use Supabase (Postgres + Auth). The schema is in `supabase/migrations/`; one-time setup steps are in [docs/cloud-setup.md](docs/cloud-setup.md). Builds without `SUPABASE_URL` / `SUPABASE_KEY` repo variables run on-device only.
