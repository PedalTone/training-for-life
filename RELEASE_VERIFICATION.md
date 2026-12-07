# Critical-feature release verification

Candidate version: 2026.12.07 0737
Overall decision: PASS
Affected features: CF17, CF18, CF21, CF22, CF24, CF25, CF27, CF28, CF48
Scope rationale: The lap-only five-second Current pace samples now include accepted displacement pending the distance jitter threshold, preventing a steady runner's alternating zero/distance chunks. Verify live pace, stationary clear, rejected fixes, gap/Resume window resets, units, lap continuation/save/backup and exact delivery. Saved distance/route, ordinary tracking, split averages and nearest-200 m results remain unchanged; test those adjacent dependencies, not unrelated app features.
Automated evidence: npm run test:release passes 84 selected Node tests and server build; this includes the 11 GPS math regressions. Pages build and verify:release PASS; logs are in the release evidence directory.
Browser evidence: The exact production build passes the same pace workflow at all three widths (built-browser.txt). New external Chrome pace check passes 375/393/440 steady 1Hz 2.8m/s, missing/zero native speed, uneven timing, rejected fix, standstill, genuine speed increase, units, full-window resets, raw-distance retention and exact exported backup. Existing check-gps-laps.mjs passes all 11 lap and two ordinary/extended workflows including failed save/reload/retry, continued repeats with one ID, full-screen and saved Today/History tables.
Data/backup evidence: Existing saved-distance accumulator and persist payload unchanged; pending displacement is only used in transient lap pace samples. Browser checks compare raw meters before Stop with saved meters and exact GPS workout JSON in the exported backup; saved laps/recoveries retained.
Device follow-up: On a physical iPhone track session, glance at Current pace after five seconds of steady movement; compare repeat pace and raw distance afterward. These browser fixtures do not certify real GPS accuracy or constitute physical testing.

Design review: D03/D07/D12 PASS for existing Current pace hierarchy, inspected three-size full-screen renders, and unchanged stored data. D01/D02/D04/D05/D06/D08/D09/D10/D11 N/A: no layout/navigation/artwork/map/Plan/Progress/Settings/media/share change. Duplicate review PASS: one existing five-second window and display; no second pace control/recorder; reuse gpsDistance and existing save path.

| Feature | Result | Evidence |
| --- | --- | --- |
| CF17 | PASS | gps-math tests and check-lap-current-pace.mjs reproduce steady 1Hz motion, remove the alternating 8/12-min display, retain units and genuine pace response. |
| CF18 | PASS | Existing gpsStep quality/jump/stale rejection tests plus weak-fix and real-gap browser cases; rejected fixes never feed pending displacement. |
| CF21 | PASS | Existing authoritative lap-mode entry/reload/preparation checks; ordinary path stays unchanged. |
| CF22 | PASS | Pace fixture tests Pause/Resume, fresh complete five-second window and separate saved splits; full existing lap workflow passes. |
| CF24 | PASS | Saved-view/lap tests retain nearest-200 m results and exact raw meters; browser save/backup compares the unchanged recording. |
| CF25 | PASS | Existing recovery/save/store tests and full browser failed-save/reload/retry flows pass. |
| CF27 | PASS | Existing continued-recording and multi-record browser cases pass; one recorder and original date/ID retained. |
| CF28 | PASS | Full-screen Current pace, Split time and Pause/Stop fit at 375x667, 393x852, 440x956; actual renders inspected. |
| CF48 | PASS | Release label, ten release notes and worker cache align; automated/build/gate and live verification follow. |

Publication: GitHub Pages run 47822315542 succeeded for tested app commit 0f5affdfbcf12c5dfbf8021583b018167667054b. Live HTML, index-4GDA13y_.js, index-BO4PPmKZ.css and service-worker.js match the tested build byte-for-byte. The published app passes the three-size live pace fixture, including stationary GPS jitter, genuine faster pace, units, Resume/gap window resets and exact unchanged saved recording/backup. Live render inspected; see live-assets.json, live-browser.txt and live-pace screenshots. The user may refresh/reopen. Physical iPhone feedback remains a post-deployment recommendation.
