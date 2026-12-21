# Release checklist

Run this every Friday before merging the release pull request (`release-YYYY-MM-DD` → `main`).
It takes about 15 minutes. If any step fails, don't merge: fix it on the branch first.

## 1. Automatic checks (GitHub does these)
- [ ] The pull request shows all green checks (rule tests, full app test, upgrade test, dashboard test).
- [ ] Netlify's **Deploy Preview** check is green and has a link.

## 2. Database first
- [ ] Any new file in `migrations/` that isn't in production yet has been run in **Supabase → SQL Editor**.
      Understand each warning before clicking past it. If you can't say in one sentence what it does, ask.

## 3. Be a stranger (on the Deploy Preview link, on your phone)
- [ ] Open the preview in a private window. Create a **new** account (e.g. you+test1221@gmail.com).
- [ ] Go through onboarding without skipping. Does every screen make sense to someone who's never met you?
- [ ] The walkthrough starts on its own; tap through all of it. Every step points at the right thing.
- [ ] Today: nothing personal to you shows (your Aim, your name, your story). The What's new card shows.
- [ ] Tap through Today, Fuel, Progress, Setup. Try the thing this release changed.
- [ ] Nothing overlaps the bottom tabs or the Next button.

## 4. Be an existing tester
- [ ] Open the preview signed in as an account that's been in the pilot a while (yours is fine).
- [ ] Your history, habits and streaks are still there. The day score makes sense.

## 5. Ship it
- [ ] Merge the release pull request.
- [ ] Open https://app.onlythewillingco.com and `/admin.html`: both load.
- [ ] Delete your test account (Setup → Delete all my data).
- [ ] Add the release to `CHANGELOG.md` if it isn't there.
