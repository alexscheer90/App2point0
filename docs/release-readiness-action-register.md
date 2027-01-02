# Release-readiness action register

Status: Mobile #MACtion 2.2.0, January 2, 2027.

Status values: implemented, verified, partially resolved, blocked, not started.
"Owner" means the application owner. "Counsel" means independent legal counsel.

## 1. Sports data completeness and verification

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Data coverage across schools and sports | Coverage is below 100% in some sports and seasons | Review `docs/stats-coverage.md`, fix parser gaps or label missing data clearly | Developer | Access to source pages; owner prioritizes sports | Every supported school/sport has either data or an explicit unavailable state | Updated `verify:data` output and coverage report | Partially resolved |
| Source freshness | Some feeds can be stale or unavailable | Keep stale-state indicators and uptime alerts | Developer | Provider availability | Status API reports feed state; no invented data | `/api/status` and smoke tests | Partially resolved |
| Data corrections | Correction flow exists through support email | Track corrections and update source notes | Owner / developer | Monitored mailbox | Each correction has a recorded source and date | Correction log | Partially resolved |

## 2. Accessibility and responsive-device testing

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Automated accessibility checks | Browser and static checks expanded 2027-01-02 | Keep the UX regression script in `test:services` and rerun after UI changes | Developer | Test tooling | Key screens have no unnamed controls or contrast failures | `docs/ux-accessibility-audit-2027-01-02.md`, `docs/accessibility-qa.md`, `scripts/verify-ux-refinement.ts` (322 assertions); PASS | Verified locally |
| Screen reader and device checks | No physical VoiceOver/TalkBack run recorded | Run on real iPhone and Android device | Owner | Physical devices and signed builds | Core flows usable with screen reader | Device notes with OS and app version | Not started |
| Responsive layouts | Browser audit covers 320/375/390/430/768/1024 px plus 844 x 390 landscape and 768 x 1024 tablet; physical device safe areas/rotation not verified | Complete physical-device safe-area, Dynamic Island and rotation checks | Owner / developer | Devices or simulators | No clipped controls or hidden content | Browser results, before/after screenshots in `docs/ux-audit-2027-01-02/`, and `docs/ux-accessibility-audit-2027-01-02.md`; device notes pending | Partially resolved |
| Touch targets, keyboard, reduced motion and contrast | Implemented 2027-01-02; 44 px floors, dialog focus return, 20 px root text scaling and theme contrast verified in browser/automated checks | Confirm dynamic type, VoiceOver/TalkBack and device focus behavior on hardware | Developer / owner | Physical devices | Accessible controls and readable text on all school themes | Browser sweep: 0 unnamed/0 sub-44 px at 320/390, 0 overflow at all widths; palette contrast pass; device checks pending | Partially resolved |

## 3. Production reliability, persistent storage and disaster recovery

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Persistent Render disk | Production storage reportedly resets on deploy | Verify `/var/data` mount and `DATA_DB_PATH` in dashboard; test surviving deploy | Owner | Render dashboard access | Subscription and preference survive a deploy | `/api/health` durable true and deploy test record | Blocked on owner |
| Off-site backups | Backups stay on the same disk | Configure Render disk snapshot or external copy | Owner | Billing/plan confirmation | Backup exists outside primary disk | Snapshot or copy record | Not started |
| Restore test | No production restore drill recorded | Restore a backup to staging and verify health, data and subscriptions | Owner / developer | Staging service | Restored service passes health and smoke checks | Restore record with date and results | Not started |
| Monitoring and alerts | Uptime workflow exists; Render alerts not confirmed | Configure alerts and document runbook | Owner | Render dashboard | Alert fires on outage or disk loss | Alert test record | Partially resolved |

## 4. Signed native iOS and Android builds and physical-device testing

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Signed iOS TestFlight build | Latest signed build/upload not verified | Run Codemagic `ios-testflight` and confirm TestFlight build | Owner | Apple credentials and signing | Build uploads and installs | Codemagic log and TestFlight build number | Blocked on owner |
| Signed Android release | No signed AAB or Play upload recorded | Create upload keystore outside Git, build signed AAB, upload to closed testing | Owner | Google Play Console and keystore | Build installs from Play | Play Console record and AAB checksum | Blocked on owner |
| Physical-device push and Live Activity | Simulator/automation only | Test on physical iPhone and Android | Owner | Signed builds | Alerts, Live Activity start/update/stop work | Device test notes | Not started |
| Upgrade preservation | Local storage key compatibility checked in code | Install old build, upgrade, confirm preferences and subscriptions | Owner | Old and new signed builds | Preferences survive update | Device test notes | Not started |

## 5. Multimedia playback verification

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| YouTube highlights | Audio handoff, official embed gate, external link and feed scroll restore implemented; physical-device playback and rotation not verified | Play highlights on iPhone and Android, including a restricted video and landscape | Owner | Physical devices | Playback, fullscreen/landscape, exit and fallback work without audio overlap | Automated checks in `verify-multimedia-playback.ts` and `docs/multimedia-playback-audit.md`; device notes pending | Partially resolved |
| Podcast audio | Global player with saved position, resume, seek/skip/speed and completion implemented; background audio, lock-screen and interruption behavior not verified on devices | Test play, pause, lock-screen, call interruption and output change on iPhone and Android | Owner | Physical devices | Audio behaves correctly with the native plugin | Automated controller/adapter checks and audit doc; device notes pending | Partially resolved |
| Radio streams | Stream audit completed 2027-01-02; dead or unreachable streams show official links; proxy rights still need review | Test provider streams and review proxy terms; re-probe WMUN, CMU and WMHW in production | Owner / developer / counsel | Provider terms and physical devices | Streams play where permitted; proxy disabled if not permitted; no false playing state | Radio audit table in `docs/multimedia-playback-audit.md`; device notes and terms review pending | Blocked on legal review |
| Web media | Automated wiring and resolution checks pass; browser playback needs a Chrome/Safari spot check | Test Chrome/Safari audio, podcast, highlight and YouTube fallback | Developer | Browser access | Playback and links work in both browsers | `verify-multimedia-playback.ts`; browser notes pending | Partially resolved |

## 6. Security, privacy and data governance

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Privacy overhaul | Implemented in 2.2.0; production verification pending | Deploy and verify `/privacy`, `/support`, deletion route and logs | Developer / owner | Deploy access | Public pages return 200 and match shared text | Production smoke and page check | Partially resolved |
| Consent and retention | Implemented and checked locally | Confirm cleanup jobs run after deploy | Developer | Production logs | Expired rows are removed | Sanitized retention evidence | Partially resolved |
| Log redaction | Implemented and tested | Review any new logs | Developer | None | Synthetic sensitive values absent from logs | `verify-privacy` output | Verified locally |
| Store privacy forms | Draft only | Submit after final build is chosen | Owner | Apple/Google accounts | Answers match shipped build | Store submission record | Not started |

## 7. Reproducible infrastructure and operational handover

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Reproducible build | Local checks pass | Keep `npm ci`, build and CI green on release commit | Developer | None | Clean clone builds | CI log | Verified locally |
| Infrastructure documentation | Existing docs are partly stale at 2.1.1 | Update deployment/runbook dates and steps for 2.2.0 | Developer / owner | Confirmed production facts | New operator can deploy from docs | Doc review and dry run | Partially resolved |
| Handover package | Acquisition guide needs current status | Use new commercial ownership and register docs | Owner | Legal review | Buyer can identify assets and steps | Document set | Partially resolved |
| Secrets handover | No transfer procedure exercised | Follow `docs/commercial-ownership.md` transfer steps | Owner | Provider access | Secrets rotated and access recorded | Handover checklist | Not started |

## 8. Intellectual property and content permissions

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| IP and trademark disclaimer | Added to legal text, About, footer and store drafts | Maintain consistency in future edits | Developer | None | Same disclaimer everywhere | Legal text check | Implemented |
| MAC shield and MACtion name | Used as icon and name without permission record | Present to counsel; decide licence or rename/replace | Owner / counsel | MAC contact or legal advice | Written decision on use | Counsel note or permission | Blocked on owner/counsel |
| School and opponent logos | No local provenance records | Record source and permission position; remove if required | Owner / counsel | School or legal guidance | Logo use decision documented | Rights register update | Blocked on owner/counsel |
| News reader | Preview-only default implemented | Keep default; do not enable full mode without rights | Owner | Written publisher permissions | No full text without permission | Config and rights record | Partially resolved |
| Radio, lyrics, podcast art | No permission records | Review or restrict pending permission | Owner / counsel | Provider responses | Permissions recorded or content restricted | Rights register update | Blocked on owner/counsel |
| Repository licence | MIT field conflicts with Terms and no `LICENSE` file | Owner chooses licence and adds matching file if approved | Owner / counsel | Legal decision | Licence decision documented | File and metadata match | Blocked on owner |
| Rights-holder process | Process documented and support category exists | Confirm mailbox monitoring and log requests | Owner | Monitored mailbox | Requests receive recorded review | Request log | Partially resolved |

## 9. Commercial validation and application transferability

| Requirement | Current deficiency | Corrective action | Responsible | Dependencies / owner actions | Acceptance criteria | Verification evidence | Status |
|---|---|---|---|---|---|---|---|
| Ownership separation | Original vs third-party split partly documented | Review `docs/commercial-ownership.md` and assign ownership evidence | Owner / counsel | Contributor and authorship records | Assets classified with evidence | Signed ownership record | Partially resolved |
| Operating cost schedule | Costs listed without current amounts | Fill current provider prices and plans | Owner | Provider dashboards | Complete cost table | Cost sheet | Not started |
| Transfer procedure | Documented but not exercised | Dry-run clean clone, staging deploy and secret handoff | Owner / developer | Buyer or staging environment | Dry run passes | Dry-run record | Not started |
| Commercial validation | No customer or partner validation recorded | Interview potential users/partners; document findings | Owner | Time and contacts | Documented feedback and go/no-go | Validation notes | Not started |
| Acquisition readiness score | Current assessment 69/100 | Close register items; target 81/100 with every category at least 8/10 | Owner / developer | All above | Evidence for every category | Updated assessment report | Not started |
