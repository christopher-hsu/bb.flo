# bb.flo

[Open bb.flo](https://christopher-hsu.github.io/bb.flo/) · [Roadmap](#roadmap) · [Backups](#backups-and-restore)

A free, private cycle, fertility and pregnancy tracker for iPhone. The goal is to keep daily logging simple, make estimates easy to understand and avoid unnecessary reminders.

## What’s available in v1.5.2

### 🌸 Track Cycle

- Log period flow, spotting, discharge, symptoms, moods, intimacy and notes.
- See estimated period start dates, a combined cycle and period length chart, and recurring symptom patterns.
- Review the calculations in **Math**. Adjust lengths manually in **Settings** or exclude individual cycles in **History → Cycle details**.

#### How averages change over time
The automatic cycle average uses up to six recent completed, eligible cycles. Each new period completes the previous cycle. An irregular cycle counts until six newer eligible cycles finish, unless you exclude it sooner. Older entries stay in History. Period length uses a separate average of up to six finished, eligible periods.

#### Settings → Birth control history
The stop date and method are optional. A stop date limits both averages to cycles and periods that began on or after that date. Clear the date to make earlier records eligible again. The method is for reference only. There’s nothing to switch off after six months.

### 🌱 Trying to Conceive (TTC)

- Review the estimated fertile window, ovulation date, days past ovulation (DPO) and pregnancy test countdown.
- Log luteinizing hormone (LH) tests, pregnancy tests, basal body temperature (BBT) and prenatal vitamins.
- Chart BBT and compare cycles, including how many elapsed days in the estimated fertile window have unprotected intimacy logged.
- Choose whether to start pregnancy tracking after logging a positive test, or use **Settings → Set up pregnancy tracking** in TTC mode.

### 🤍 Pregnancy

- Follow weeks, days and trimester on the progress ring. Estimate the due date from the last period or enter a date from your care team.
- Log pregnancy symptoms, weight, blood pressure, prenatal vitamins and doctor’s notes. Review weekly summaries and charts in History.
- Open **History → Pregnancy milestones** for the first logged positive test, estimated trimester dates and due date. Add a first ultrasound, heartbeat or movement if you like.
- Pregnancy tracking pauses period and fertility predictions. Earlier cycle history is preserved, and intervals spanning a tracked pregnancy are excluded from cycle averages.

### 🔒 Privacy and reliability

- No accounts, subscriptions, advertising or analytics. The app stores records locally in IndexedDB with a localStorage fallback. It does not send health logs to GitHub.
- After the first successful online load, the app can work offline. It checks for updates automatically. Reload when an update is ready and you’ve finished editing.
- JSON backups, a read-only backup check, CSV exports and a copyable cycle summary help you keep or share your own records.
- **Settings → Start over** asks twice before clearing this copy of the app and restarting setup. Files you saved separately remain intact.

## Add to iPhone Home Screen

1. Open [bb.flo](https://christopher-hsu.github.io/bb.flo/) in Safari.
2. Tap **Share → Add to Home Screen → Add**.
3. Open the Home Screen icon while online the first time. Keep using that same copy for daily logging. Safari and the installed app can have separate records.

## Backups and restore

Keep a recent backup before changing phones, removing the app or clearing website data. There is no account-based recovery.

1. Choose **Settings → Back Up to Files (JSON)**, then **Save to Files**. Pick a private folder on your iPhone or in iCloud Drive.
2. Choose **Settings → Check a backup** and select the saved file. This compares its logs and settings with the current device without importing anything. The last export date alone cannot confirm that a file was saved.
3. To import a JSON backup, use **Settings → Restore from File**. Review the comparison before choosing an option.

| Option | What happens |
| --- | --- |
| Merge | Keeps other logged days. On matching dates, the file’s entry replaces the entire entry for that day. |
| Replace | Replaces the current logs and settings with the contents of the backup. |

Use JSON for restoring the app. CSV is for reviewing data in a spreadsheet. Keep personal exports out of this public repository.

## Roadmap

These are ideas to revisit as needs change. No deadlines or daily logging requirements are attached.

| Stage | What to revisit |
| --- | --- |
| Now · Maintain v1.5 | Fix friction found in everyday use. Prioritize reliable saves, backward-compatible backups and clear estimates. |
| After several cycles | Compare estimated start ranges with logged dates. Review the charts and exclusion controls using real-world feedback. |
| Before TTC | Recheck the fertile window, LH and BBT views, test timing and transition into pregnancy mode. |
| Later pregnancy | Consider optional movement tracking, a contraction timer and a hospital bag checklist. |
| Postpartum | Consider recovery logs, optional feeding and sleep tracking, and a smooth return to cycle tracking. |

Before adding a feature, ask whether existing logs can answer the question. Keep extra inputs optional and protect existing records through every update.

## Development and release checks

The app uses HTML, CSS, JavaScript modules and a service worker. No build step is required.

- Run `node --test *.test.mjs` for calculation, storage, backup and timeline tests.
- Use the fictional [Track Cycle](test-data/bbflo-demo-cycle.json), [TTC](test-data/bbflo-demo-TTC.json) and [Pregnancy](test-data/bbflo-demo-pregnancy.json) backups in a separate test profile. Choose **Replace** for each demo. Their dates are fixed, so countdowns change over time.
- Before release, test an upgrade from the previous version with fictional records. Check that logs, notes and settings survive, a new edit persists after reload, and the app opens offline.
- For app changes, update the app version in `js/store.js` and cache version in `sw.js`. Include new offline assets in the service worker.
- GitHub Pages serves the repository root from `main`. After pushing, check the deployed version in **Settings**.

## Limitations

Cycle, fertility and pregnancy dates are estimates. Do not rely on them for contraception or medical decisions.
