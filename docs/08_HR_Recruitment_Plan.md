# HR Recruitment module - design (22 Dec 2026)

Status: phases 1 to 6 built on 23 Dec 2026 (PRD 8, TechSpec 4 to 6 and 8 say how). Phase 7, the old Excel data, waits for the full files. Table names in section 3 changed a little when built: Application is `JobApplication`, CallLog is `RecruitCall`, and imports are written to the audit log instead of a table.

Decided by Vedika on 22 Dec 2026:
- **Migration:** HR will share the full Excel files with data. Migration runs as a dry run with a summary first; old candidates without a mobile number come in as history, flagged.
- **HR Manager:** no separate role or tick. Everyone with the HR role sees MIS and edits HR settings; Admin has full access.
- **Interviewers outside HR:** no Ops Hub access to recruitment. HR enters their feedback (the interviewer is recorded by name).
- **Calling:** HR works on the desktop app and calls from their own phone, so there is no dialer link. The calling list shows the number large with a **Copy** button, and **Log call** opens the call form right there. A cloud telephony provider can be added later.
 Once approved, the decisions move into `01_PRD.md` (new section) and `02_TechSpec.md`, as AGENTS.md requires.

## 1. What the three Excel files hold today

| File | Sheets | What it really is | State of the copy received |
|---|---|---|---|
| HR - Permanent Sheet Final | HR Data, Dept and candidate count, Pivots, Monthwise candidate details, Consultancy flow and candidates | One row per candidate per position: call date, position, department, name, source, then every round (HR, Tech, Task, Decision, Offer, Joining) as date and yes/no columns, CTC, negotiation, agency charges | Data rows cleared (1,549 rows, all blank). The two pivot caches inside the file still hold all 1,549 records, Jul 2024 to Dec 2026 |
| CVs MIS | CVs data, pivot, source | Counts, not people: Date, Source, No of Resume, Position | Data rows cleared. Pivot cache holds 2,780 rows |
| Calls Data Sheet | Call Data Sheet, Nicole Interview List, Reminder List 1 | Calling log (date, name, mobile, position, comments, interview date, source, remarks) plus an interview list with a free-text outcome, and a reminder list | Mostly cleared: about 12 call rows, 188 interview rows, 93 reminder rows left |

What the data shows (this shapes the design):

- **The Permanent Sheet has no mobile number column.** 1,549 historical candidates cannot be duplicate-checked by phone. Migration has to bring them in as history, marked "no mobile number", and match by name only for review.
- **Sources are messy.** About 77 names with variants: Naukari / Naukari Subscription, Twiite / Twitee, Careerfit / Career Fit, CareerBloc / Career Bloc, Troospot / Troopspot, "Direct" twice, "Caahill Sir" twice. Settings need sources with **aliases**, so imports and migration map every spelling to one source.
- **Statuses are free text.** The interview list has about 30 spellings for 5 outcomes ("did not turn up", "Did not Turn up", "reschedule", "Reschduled", ...). These become fixed dropdowns.
- **Columns hold the wrong type.** "TECH SHORTLISTED YES/NO" holds dates, "CTC OFFERED" holds dates, and some dates are in 2027 (typos). Migration flags these instead of guessing.
- **Departments in recruiting** (Content, Customer Success, Dom Sales, Paid Ads, Sales, SMM, Web Development, HR, Social Media, SEO, Graphic Designing, UI/UX, Digital Marketing) are not the same as Ops Hub's fixed client departments. They become an HR-managed list.
- About 51 position names, also free text. They become **Openings** (position, department, open since, status).
- Interviewers in the sheets include staff outside HR (Caahill sir, Jay sir, Nicole).

## 2. How it fits Ops Hub

- **Roles.** There is already an `HR` role (leave, holidays, capacity). Recruitment adds new actions; HR and Admin get them. "HR Manager" is not a role today (see question 2).
- **Personal data.** Candidate mobile and email are stored encrypted with a hash, exactly like client contacts (`Contact.phoneHash`). Duplicate detection is a unique index on the normalised phone hash: in SQL, never in memory, and race-safe. Logs, notifications and errors never carry phone numbers, salaries or feedback.
- **Field policy.** New `candidate.*`, `application.*`, `callLog.*` and `interview.*` rows in `packages/policy/fields.ts`: HR and Admin see everything; everyone else sees nothing. CTC, salary expectation and agency charges are HR and Admin only. Every new route goes into the masking crawler.
- **Reuse.** `exceljs` (already used for MIS export) for import and Excel export; the import-preview pattern from `apps/api/src/import`; notifications and the daily job pattern (like quotation reminders) for reminders; `AuditLog` for the activity log; existing UI kit (cards, chips, SearchSelect, tables).

## 3. Data model

```
RecruitSource     name, kind (JOB_BOARD | CONSULTANCY | REFERRAL | DIRECT | SOCIAL | OTHER), aliases[], active
RecruitDepartment name, active
Opening           title, departmentId, openSince, status (OPEN | ON_HOLD | CLOSED), notes

Candidate         one per person. name, phoneEnc + phoneHash (UNIQUE, normalised), phoneLast4,
                  emailEnc + emailHash, location, currentCtc, expectedCtc, noticePeriod, createdById
                  (no phone = allowed only for migrated history, flagged)
Application       candidate x opening. sourceId, consultancy (a source of kind CONSULTANCY), receivedAt,
                  stage (the 25 stages), stageReason, ownerId (HR executive), nextFollowUpAt,
                  task given/submitted dates + feedback, decision taken/conveyed, candidate confirmation,
                  offer given, ctcOffered (Decimal), negotiation, offer confirmed, joiningDate, agencyCharges
CallLog           application, calledAt, outcome (the 9 outcomes), interest, notes, salary expectation,
                  notice period, nextFollowUpAt, stage set, byId          (append only, never edited)
Interview         application, round (HR | TECHNICAL | MANAGERIAL | FINAL | OTHER), at, interviewerId or interviewerName,
                  mode (IN_OFFICE | VIDEO | PHONE), status (6 statuses), feedback, result (SHORTLISTED |
                  REJECTED | ON_HOLD), rejection reason
ApplicationEvent  timeline: stage changes, calls, interviews, edits (who, when, from, to)
ResumeIntake      CV MIS volume: date, source, opening, count, duplicates, importId (separate from
                  unique candidates, as asked)
RecruitImport     uploaded file, column mapping, counts (new / duplicate / invalid), error report
ReminderSnooze    a reminder marked done or moved to a later date
```

**Reminders are worked out from the data**, not typed in: no first call yet, callback requested, interview without confirmation, interview done but no feedback, task given and not submitted, offer given and no answer, joining date coming up. They show as Today, Upcoming and Overdue; Done and Reschedule store a `ReminderSnooze`. A daily job alerts the owner.

**Stages move on their own.** Logging a call sets Contacted; scheduling an HR interview sets HR Round Scheduled; feedback "shortlisted" sets HR Shortlisted; Offer given sets Offer Released; and so on. HR can still change the stage from a dropdown, with a reason for Rejected, Withdrawn and On Hold.

**Interview MIS counts only Interview rows**, never calls, as the business rule says.

## 4. Screens

HR in the sidebar, with: Dashboard, Candidates, Import, Calling list, Interviews (calendar and list), Pipeline (board by stage), CV MIS, Recruitment MIS, Settings (sources with aliases, departments, openings). The candidate profile has the 10 tabs asked for and opens from every screen.

Adding a candidate with a known number shows "This candidate already exists" with name, position, source, last contacted and stage, and offers **Open** and **Add another application**. A "Possible duplicates" list shows the same name with different numbers.

## 5. Phases (each one tested for every role, committed on its own)

1. **Foundations:** schema, policy, settings (sources, departments, openings), candidate database with duplicate detection, profile basics.
2. **Import and CV MIS:** Excel/CSV upload, column mapping, preview counts, error report download, resume volume.
3. **Calling list:** call logging, history, follow-ups, copy number.
4. **Pipeline and interviews:** automatic stage moves, scheduling, calendar, feedback, tasks, offer, joining.
5. **Reminders:** Today / Upcoming / Overdue, the daily alert.
6. **Dashboard and Recruitment MIS:** filters, source / position / consultancy conversion, costs, Excel export.
7. **Migration:** dry run with a summary (duplicates, missing numbers, unmapped sources and positions, bad dates), then commit. The original Excel files are only read, never changed.
