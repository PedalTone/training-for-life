# Critical-feature release verification

Candidate version: 2026.11.30 0805
Overall decision: PASS
Affected features: CF01, CF03, CF10, CF25, CF27, CF28, CF34, CF42, CF43, CF48
Scope rationale: Current-day wake-up and asynchronous day loading affect dated logging, note persistence, shared history and GPS recovery ownership. Verify reopened/cold-loaded unfinished Saturday Bike versus Monday Run, date navigation, saving each record to its own day, existing save/retry/locks, backup retention, iPhone layouts and cache delivery. Track split rounding remains nearest 200 m with exact halfway values down, reaffirmed by the user November 30; raw GPS is preserved.
Automated evidence: 105 selected Node tests and server build PASS; Pages build PASS. Final timestamp/release-gate checks are recorded in docs/releases/2026.11.30-0805/automated.txt and pages.txt.
Browser evidence: The exact production build also passes check-day-rollover.mjs at all three widths (built-browser.txt). External Chrome check-day-rollover.mjs verifies Saturday-to-Monday focus refresh, cold reload, dated draft recovery, old-day navigation/save, new Run, backup and adjacent navigation at 375/393/440 widths. The three sizes separately exercise focus, visible visibilitychange and pageshow; failed dual-store save retains the old draft for retry. check-today-actions.mjs passes native center taps, edit/lock/reload and navigation at all three widths. check-gps-laps.mjs passes its 11 lap and two ordinary/extended tracking workflows, including failure/reload/retry and original same-day continuation.
Data/backup evidence: Synthetic browser fixtures retain the old Bike's date, notes and 16000 meters; Monday has its own new Run. Both appear separately in exported backup. No personal logs are opened or changed.
Device follow-up: After publication, reopen the installed app after an overnight pause and check the selected date and dated recovery card on a physical iPhone. Browser simulation does not certify physical behavior.

Design review: D01/D02/D03/D07/D10/D12 PASS for dated startup/navigation, recovery UI, inspected 375/393/440 screenshots, isolated backup and date ownership. D04/D05/D06/D08/D09/D11 N/A: artwork, map design, Plan layout, progress layout, Settings layout and video layout unchanged. Full-screen date change closes its dialog and releases the scroll lock. Existing save path and recording identity reused, no second recorder added. The separate dated card replaces today's misleading live controls for an older draft.

| Feature | Result | Evidence |
| --- | --- | --- |
| CF01 | PASS | check-day-rollover.mjs: suspended weekend→Monday, cold reload, older-day navigation and separate records at three phone widths; history date tests. |
| CF03 | PASS | Service-worker and rendered-release tests; cache name advances; new and previous dated records survive reload. |
| CF10 | PASS | Daily-journal/prior-note tests and synthetic Saturday note retained through Monday save and backup. |
| CF25 | PASS | Session-store, GPS recovery/save tests retain retry integrity; existing callback reused. |
| CF27 | PASS | GPS saved-view regressions and browser older-draft gate, original-date save, fresh Run and backup. |
| CF28 | PASS | 375x667, 393x852 and 440x956 recovery-card screenshots inspected; no horizontal overflow; existing full-screen regression passes. |
| CF34 | PASS | Daily journal automated checks and old-day view/save navigation with exact unchanged notes. |
| CF42 | PASS | Storage reconciliation automated tests and browser saved-ID/date ownership verified in backup. |
| CF43 | PASS | Backup-compatible tests and browser exported backup retains both dates and old Bike data without completion. |
| CF48 | PASS | Dated release/server-rendering and service-worker tests; Pages build; exact asset and live workflow verification follows publication. |

Publication: Pages run 46425041767 succeeded for tested commit 76ff255d1fcb3a9e57d083d3fd2ad37e1dc39104. Public HTML, index-C0wKeU9R.js, index-BO4PPmKZ.css and service-worker.js match the tested build byte-for-byte (live-assets.json). The published app passes all three phone-size dated-recovery workflows, including focus/visibility/pageshow, cold reload, failed-save/retry, old-day view/save, new Monday Run and separate backup records. Live recovery screenshot inspected. No physical iPhone test is claimed. The app is live; the user may refresh/reopen.
