# OTW Daily

The 30-day program app by Only The Willing. *To energize and empower.*

Live: https://otw-daily.netlify.app · https://app.onlythewillingco.com

## What's in here

| Path | What it is |
|---|---|
| `site/index.html` | Sign-in / sign-up page with consent |
| `site/onboarding.html` | Setup questions, AI coach chat, level scoring, Aim |
| `site/app.html` | The daily app: Today, Fuel, Progress, Setup |
| `site/admin.html` | Private pilot dashboard (admins only, totals only) |
| `site/whatsnew.js` | This week's "What's new" card (edit every Friday) |
| `site/checkins.js` | Automatic check-in schedule and rules (Days 2, 5, 7, 10, 14, 21, 28) |
| `site/routine.js` | Routine defaults by level + the personal day score rules |
| `site/tour.js` | The walkthrough steps (bump `TOUR_ID` in app.html to show an updated tour once) |
| `site/core.js` | Shared toolbox: Supabase connection, saving/loading, AI calls |
| `netlify/functions/ai.mts` | Server function that holds the Anthropic key and calls Claude |
| `migrations/` | Database changes, numbered, run in order in Supabase SQL Editor |
| `tests/test_pilot.py` | End-to-end test against a fake backend |
| `docs/OTW-Daily-Code-Guide.pdf` | How the code works |

## Weekly releases (Fridays)

- `main` = what testers have. `next` = this week's work, collecting for Friday.
- Features branch off `next` and merge into `next` (pull request → green checks → preview → merge).
- Urgent bug fixes can still go straight to `main`.
- **Friday:** follow `RELEASE_CHECKLIST.md`. Update `site/whatsnew.js` (new `id` = the date, new items), then open a pull request
  from `next` into `main` titled "Release YYYY-MM-DD" and merge it. Everyone sees the What's new card once.
- Run any new `migrations/` file in Supabase **before** merging the release.

## How changes ship

1. Make a branch for the change (e.g. `fix-water-flag`).
2. Open a pull request. GitHub runs the tests; Netlify posts a preview link.
3. Test the preview on your phone.
4. Tests green and preview good → merge. Netlify updates the live app.
5. Something wrong after merge → `git revert <commit>` and push. Live again in about a minute.

## Rules

- Never commit secrets. `ANTHROPIC_API_KEY` lives only in Netlify environment variables.
  The Supabase key in `core.js` is the public (publishable) one; privacy comes from the database rules.
- Database changes go in a new numbered file in `migrations/`. Never edit an old one.
- Tag milestones: `git tag v0.2 && git push --tags`, and add a line to `CHANGELOG.md`.

## Run the tests locally

```
pip install playwright && python -m playwright install chromium
python tests/test_pilot.py
```
