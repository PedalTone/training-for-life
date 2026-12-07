# Critical-feature release verification

Candidate version: 2026.12.07 1318
Overall decision: PASS
Affected features: CF16, CF17, CF18, CF19, CF20, CF21, CF22, CF23, CF24, CF25, CF27, CF28, CF48
Scope rationale: Track-lap Run/Walk fix acceptance now checks freshness/epoch, startup coherence and one-fix corroboration before route/distance. Timer, pending-endpoint flush, background/reload, pace, repeat boundaries, saves and backups are dependencies. The shared point processor is otherwise unchanged for ordinary tracking/Bike; exercise those adjacent flows. No historical record migration, new GPS watcher, fixed track shape or prescribed lap-distance substitution.
Automated evidence: npm run test:release passes 120 selected Node tests and the server build, including nine startup/spike/curve/turn/freshness/flush/gap cases. Pages build and verify:release PASS; logs are in the release evidence directory.
Browser evidence: The exact production build passes the three-size startup and current-pace fixtures (built-startup.txt, built-pace.txt). check-track-startup.mjs passes synthetic offset/stale first fixes on Start/Resume, out-and-back and final bad point, immediate 43-second active timer, no displaced saved coordinates, single-ID failed-save retry and exact backup at 375/393/440. check-lap-current-pace.mjs passes confirmed-window pace, clean-route raw-distance reference, stop/gap resets and units. Existing check-gps-laps.mjs passes all 11 lap and two ordinary/extended workflows.
Data/backup evidence: The supplied backup was inspected privately, never restored into a personal browser or committed to the public source. Its route geometry matches its raw saved distance and has early detours. Per-fix timestamps/accuracy/device speed are absent, so exact live reprocessing or an exact corrected historical distance cannot be claimed. Public fixtures use unrelated synthetic coordinates/times. Existing workouts and backup schema are unchanged; new fixture backup exactly matches the saved filtered recording.
Device follow-up: After publication, try a real 400/800 session and compare new starts/routes/raw distances with known track markers. GPS may still vary; simulator checks are not a physical iPhone test and do not certify exact outdoor accuracy.

Design review: D01/D02/D03/D04/D05/D07/D12 PASS for release notes, Today/save navigation, immediate timer and confirmation, existing edit/delete, route/ordinary auto-pause, saved History table, and backup/failure preservation. Actual active/waiting renders were inspected at 375/393/440. D06/D08/D09/D10/D11 N/A: Plan/Progress/videos/media/sharing layout and controls unchanged. Duplicate review PASS: one native watch, one shared point processor, one clock/save path and existing controls; the filter is not another recorder.

| Feature | Result | Evidence |
| --- | --- | --- |
| CF16 | PASS | GPS math/edit/saved-view/unit tests; ordinary Run/Walk/Bike browser regression. |
| CF17 | PASS | Updated pace fixture retains exact five-second window after one-fix confirmation, stationary clear, real speed changes and original clean-route filtered distance after Stop. |
| CF18 | PASS | Nine track-fix-filter tests and three-size startup browser fixture, immediate timer, stale/offset fix handling and endpoint flush. |
| CF19 | PASS | Auto-pause/resume unit tests and existing ordinary/extended browser flows; ordinary acceptance path unchanged. |
| CF20 | PASS | GPS recovery tests and mid-repeat/recovery/failure reload browser scenarios; pagehide flushes pending endpoint before pausing. |
| CF21 | PASS | Existing prepared/new/recovered lap-mode entry cases, one watch and no automatic pause in laps. |
| CF22 | PASS | Existing variable-repeat Pause/Resume/rest clocks and full-screen finish; new startup fixture verifies exact active time and preserved recovery. |
| CF23 | PASS | Eight-repeat/seven-recovery fixtures, mixed distances, interruptions and exact totals through reload/Stop. |
| CF24 | PASS | Saved-view/lap tests retain raw GPS and nearest-200 m tables; no historical rewriting. |
| CF25 | PASS | Session-store/recovery/save tests, failed-save reload/retry and new filtered-recording dual-store failure case with one ID. |
| CF27 | PASS | Existing continued same-ID/multiple recording/prepared-only fixtures and exact backup. |
| CF28 | PASS | 375x667, 393x852 and 440x956 active and waiting full-screen captures; all controls remain visible. |
| CF48 | PASS | Release timestamp, ten notes and worker cache align; final gate/build/live evidence follows publication. |

Publication: Pages run 47889640831 succeeded for tested app commit 6852dc2d74da88e00d311190586aaa9ef337e5ec. Public HTML, index-5ERSDgPT.js, index-BO4PPmKZ.css and service-worker.js match the tested build byte-for-byte (live-assets.json). The published app passes all three phone sizes for startup/excursion/final-point filtering, immediate timer, save failure/retry, exact backup and the confirmed five-second pace fixture. Actual live waiting render inspected; live captures and logs retained. Existing user records were not changed. No physical iPhone test is claimed; outdoor feedback remains post-deployment. The app is live and the user may refresh/reopen.
