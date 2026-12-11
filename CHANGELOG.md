# Changelog

## v0.2 · release 2026-12-18
- Messages from the OTW team: post from the dashboard, shows on Today, testers can reply (migration 003).
- Automatic check-ins on program Days 2, 5, 7, 10, 14, 21, 28 (site/checkins.js). Shown only after the person has logged today or yesterday; paused after two unanswered in a row, resumed when they reply to anything.
- What's new card after each Friday release (site/whatsnew.js).
- Private pilot dashboard at /admin.html: sign-ups, levels, daily logging, habits, drop-off, Day 0 vs now, reasons, colors, feedback. Admin-only, totals only (migration 002).
- Pick your own highlight color in onboarding (8 colors + custom), change it anytime in Setup.
- Each tester's own Aim shows from Day 1 (was showing a personal starter Aim until Day 17).

## v0.1-pilot · 2026-12-10
- First pilot release for testers on Netlify + Supabase.
- Email/password sign-in with consent, onboarding with AI coach and Aim.
- Daily app: rhythm, habits, fuel, night log, day score.
- Weekly check-in vs Day 0, in-app feedback, delete-my-data.
- Hid Netlify's "Powered by" badge that covered the nav and Next button.
