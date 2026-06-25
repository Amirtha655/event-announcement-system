# Event Hub — Deployment Checklist (Round 2)

**Last updated:** 2026-06-14  
**Region:** ap-south-1 (Mumbai)  
**Account ID:** 647106553742  
**Status:** 17 lambdas + frontend files committed to git

---

## Quick Start
1. Follow **PHASE A–G** below in order (~2 hours)
2. Keep a notepad open for ARNs
3. Test after each phase using the provided checklist
4. **NEW: PHASE H** adds the 3 admin-dashboard lambdas — do this last

---

## ⭐ PHASE J — RSVP status (Attending / Not attending)

Lets attendees mark **Attending** or **Not attending**, stores the choice, and
shows both in the organizer's Subscribers explorer. **No new tables / routes /
IAM** — just redeploy 3 existing functions with the updated source.

| Function | Paste this file | What changed |
|---|---|---|
| `RsvpFunction` | `lambda/rsvp.py` | Accepts `status` (going/notgoing); upserts it |
| `GetAttendeeCountsFunction` | `lambda/get_attendee_counts.py` | Counts only `going` |
| `GetAttendeesFunction` | `lambda/get_attendees.py` | Returns `{email,status}` per attendee |

Steps for each: **Lambda → open the function → Code tab → paste the file →
Deploy.** No env-var or permission changes. (No API Gateway redeploy needed —
the routes already exist.)

Then re-upload `app.js` + `style.css` to S3 and hard-refresh.

**Test:** Attendee → open an event → **Attending** (fills green) → Organizer →
Subscribers → that event → you appear under **Attending**. Switch to **Not
attending** → after the organizer hits **⟳ Refresh**, you move to **Not attending**.

---

## ⭐ PHASE I — Unsubscribe Lambda (Attendee dashboard)

Powers the attendee "Unsubscribe from category" button (really stops SNS emails).
One Lambda + one route.

### I.1 — Create `UnsubscribeFunction`
- **Lambda → Create function** → Python 3.12.
- **Role:** reuse the **SubscribeFunction's role** (it already has the SNS
  permissions) — OR create a role with an inline policy allowing:
  `sns:ListSubscriptionsByTopic`, `sns:GetSubscriptionAttributes`,
  `sns:Unsubscribe`, `sns:SetSubscriptionAttributes` on the topic (Resource `*` is fine).
- **Code:** paste `lambda/unsubscribe.py` → **Deploy**.
- **Env var:** `SNS_TOPIC_ARN = arn:aws:sns:ap-south-1:647106553742:EventAnnouncementTopic`

> If you reuse SubscribeFunction's role, make sure its policy includes
> `sns:SetSubscriptionAttributes` (you may have only added Subscribe/Unsubscribe/
> List/GetSubscriptionAttributes earlier — add SetSubscriptionAttributes).

### I.2 — Add the route
- **API Gateway → EventAnnouncementAPI → `/` → Create resource** `unsubscribe`
  (✅ Enable CORS) → **Create method: POST** → Lambda proxy → `UnsubscribeFunction`.
- **Deploy API → prod**.

### I.3 — Test
- Site → Attendee → My Subscriptions → a subscribed category → **×/Unsubscribe**.
- Network tab: `POST /unsubscribe` → 200; SNS console shows the filter policy
  updated (or the subscription removed if it was the last category).

---

## ⭐ PHASE H — Admin Dashboard Lambdas (Round 3)

These 3 functions power the new Admin Dashboard (events manager, subscribers
explorer, reviews). Do this AFTER the rest of the deploy is working.

### H.1 — Create 3 IAM roles

**IAM → Roles → Create role → Lambda → attach AWSLambdaBasicExecutionRole →
add inline policy → name it.**

**Role `SubscribersReadRole`** — inline policy:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["sns:ListSubscriptionsByTopic", "sns:GetSubscriptionAttributes"],
      "Resource": "*"
    }
  ]
}
```

**Role `AttendeesReadRole`** — inline policy:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "dynamodb:Scan",
      "Resource": "arn:aws:dynamodb:ap-south-1:647106553742:table/Attendees"
    }
  ]
}
```

**Role `EventUpdateRole`** — inline policy:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "dynamodb:UpdateItem",
      "Resource": "arn:aws:dynamodb:ap-south-1:647106553742:table/Events"
    }
  ]
}
```

> Shortcut: you can REUSE existing roles instead of making new ones —
> `AttendeeCountsRole` already scans Attendees, and `StatusUpdaterRole`
> already updates Events. Only `get_subscribers` truly needs a new policy.

### H.2 — Create 3 Lambda functions

For each: **Lambda → Create function → Author from scratch → Python 3.12 →
pick role → Create → Code tab → paste source → Deploy → Configuration →
Environment variables → add vars below.**

| Function name | Source file | Role | Env vars |
|---|---|---|---|
| `GetSubscribersFunction` | `lambda/get_subscribers.py` | SubscribersReadRole | `SNS_TOPIC_ARN=arn:aws:sns:ap-south-1:647106553742:EventAnnouncementTopic`<br>`ADMIN_KEY=admin@123` |
| `GetAttendeesFunction` | `lambda/get_attendees.py` | AttendeesReadRole | `ATTENDEES_TABLE=Attendees`<br>`ADMIN_KEY=admin@123` |
| `UpdateEventFunction` | `lambda/update_event.py` | EventUpdateRole | `EVENTS_TABLE=Events`<br>`ADMIN_KEY=admin@123` |

### H.3 — Add 3 API Gateway routes

**API Gateway → EventAnnouncementAPI → root `/` → Create resource (Enable CORS)
→ Create method → Lambda proxy → pick function.**

| Path | Method | Function |
|---|---|---|
| `/get-subscribers` | GET | `GetSubscribersFunction` |
| `/get-attendees` | GET | `GetAttendeesFunction` |
| `/update-event` | POST | `UpdateEventFunction` |

Then **Deploy API → prod** (critical — routes don't go live until you deploy).

### H.4 — Re-upload frontend to S3

Upload the updated `index.html`, `app.js`, `style.css` to your S3 bucket.

### H.5 — Test

1. Open site → **Admin Dashboard** tab → unlock (`admin@123`)
2. **Overview** → "Events in Demand" bars appear
3. **Events** → table lists events; click ✏️ Edit → change title → Save → row updates
4. **Subscribers** → click a category → click an event → see Attending / Not
   attending / Receives-this columns
5. **Reviews** → all reviews grouped by event

If a panel shows "Unlock to load…" forever, open DevTools (F12) → Network →
look for a red `403`/`500` on `/get-subscribers`, `/get-attendees`, or
`/update-event`, and check that function's `ADMIN_KEY` env var.

---

## PHASE A — DynamoDB Tables (10 min)

### Create `Attendees` Table
- **Name:** `Attendees`
- **PK:** `eventId` (String)
- **SK:** `email` (String)
- **Capacity:** On-demand
- **Encryption:** Default
- After creation, **copy the ARN** → save as `ATTENDEES_ARN`

### Create `Categories` Table
- **Name:** `Categories`
- **PK:** `name` (String)
- **No sort key**
- After creation, **copy the ARN** → save as `CATEGORIES_ARN`

### Seed `General` Category
1. Open `Categories` table
2. **Explore table items** → **Create item**
3. Set `name = "General"`
4. Click **Create item**

### Collect Existing ARNs
Run this AWS CLI command to get them:
```bash
aws dynamodb describe-table --table-name Events --region ap-south-1 --query 'Table.TableArn' --output text
aws dynamodb describe-table --table-name Feedback --region ap-south-1 --query 'Table.TableArn' --output text
aws sns list-topics --region ap-south-1 --query 'Topics[0].TopicArn' --output text
```
Save as: `EVENTS_ARN`, `FEEDBACK_ARN`, `SNS_TOPIC_ARN`

Also grab your **AWS Account ID** (AWS Console top-right, click your name).

---

## PHASE B — IAM Roles (30 min)

Create each role via **IAM → Roles → Create role**:
1. **Trusted entity:** AWS service → Lambda
2. **Permissions:** AWSLambdaBasicExecutionRole (attach)
3. **Add inline policy** (see below per role)
4. **Name:** use the exact name from column 1
5. **Save**

| Role Name | Inline Policy |
|---|---|
| `RsvpRole` | `dynamodb:PutItem` on `ATTENDEES_ARN` |
| `AttendeeCountsRole` | `dynamodb:Scan` on `ATTENDEES_ARN` |
| `StatusUpdaterRole` | `dynamodb:Scan`, `dynamodb:UpdateItem` on `EVENTS_ARN` |
| `CategoryReadRole` | `dynamodb:Scan` on `CATEGORIES_ARN` |
| `CategoryWriteRole` | `dynamodb:PutItem`, `dynamodb:DeleteItem` on `CATEGORIES_ARN` |
| `AdminStatsRole` | `dynamodb:Scan` on `EVENTS_ARN`, `FEEDBACK_ARN`, `ATTENDEES_ARN` + `sns:GetTopicAttributes` on `SNS_TOPIC_ARN` |

**Example inline policy for RsvpRole:**
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "dynamodb:PutItem",
      "Resource": "arn:aws:dynamodb:ap-south-1:ACCOUNT_ID:table/Attendees"
    }
  ]
}
```

Save each role's **ARN** (shown on role detail page).

---

## PHASE C — Lambda Functions (60 min)

### Create 8 New Functions

For each, do:
1. **Lambda Console** → **Create function**
2. **Author from scratch**
3. **Runtime:** Python 3.12
4. **Execution role:** (pick the matching role from PHASE B)
5. **Create function**
6. **Code tab** → paste source from `lambda/FILENAME.py`
7. **Deploy**
8. **Configuration tab** → **Environment variables** → add each (see table)

| Function Name | Source File | Role | Env Vars |
|---|---|---|---|
| `RsvpFunction` | `lambda/rsvp.py` | `RsvpRole` | `ATTENDEES_TABLE=Attendees` |
| `GetAttendeeCountsFunction` | `lambda/get_attendee_counts.py` | `AttendeeCountsRole` | `ATTENDEES_TABLE=Attendees` |
| `UpdateStatusFunction` | `lambda/update_status.py` | `StatusUpdaterRole` | `EVENTS_TABLE=Events` |
| `GetCategoriesFunction` | `lambda/get_categories.py` | `CategoryReadRole` | `CATEGORIES_TABLE=Categories` |
| `AddCategoryFunction` | `lambda/add_category.py` | `CategoryWriteRole` | `CATEGORIES_TABLE=Categories`<br>`ADMIN_KEY=admin@123` |
| `RemoveCategoryFunction` | `lambda/remove_category.py` | `CategoryWriteRole` | `CATEGORIES_TABLE=Categories`<br>`ADMIN_KEY=admin@123` |
| `AdminStatsFunction` | `lambda/admin_stats.py` | `AdminStatsRole` | `EVENTS_TABLE=Events`<br>`FEEDBACK_TABLE=Feedback`<br>`ATTENDEES_TABLE=Attendees`<br>`SNS_TOPIC_ARN=<your-arn>`<br>`ADMIN_KEY=admin@123` |

### Update 2 Existing Functions

**SubscribeFunction:**
1. Open it → **Code tab** → select all → delete
2. Paste contents of `lambda/subscribe.py`
3. **Configuration** → **Environment variables** → ensure `SNS_TOPIC_ARN` is set
4. **Deploy**

**PublishEventFunction:**
1. Open it → **Code tab** → select all → delete
2. Paste contents of `lambda/publish_event.py`
3. **Configuration** → **Environment variables**:
   - `SNS_TOPIC_ARN=<your-arn>`
   - `EVENTS_TABLE=Events`
   - `REMINDER_LAMBDA_ARN=arn:aws:lambda:ap-south-1:ACCOUNT_ID:function:ReminderLambda` (if set up earlier)
   - `SCHEDULER_ROLE_ARN=arn:aws:iam::ACCOUNT_ID:role/EventBridgeSchedulerRole` (if set up earlier)
4. **Deploy**

### Verify
Lambda → each function → **Test tab**:
- Create a test event (can be empty `{}` for stat functions)
- Click **Test** → should see ✓ green success message in **Execution result**

---

## PHASE D — API Gateway Routes (30 min)

Open your existing **EventAnnouncementAPI** in API Gateway.

For each new route, do:
1. Click root `/`
2. **Create resource** → name it (e.g., `rsvp`)
3. Check ✓ **Enable API Gateway CORS**
4. **Create**
5. Click the new resource
6. **Create method** → pick HTTP method
7. **Lambda function** proxy integration → pick the function
8. **Create method**

| Path | Method | Function |
|---|---|---|
| `/rsvp` | POST | `RsvpFunction` |
| `/get-attendee-counts` | GET | `GetAttendeeCountsFunction` |
| `/get-categories` | GET | `GetCategoriesFunction` |
| `/add-category` | POST | `AddCategoryFunction` |
| `/remove-category` | DELETE | `RemoveCategoryFunction` |
| `/admin-stats` | GET | `AdminStatsFunction` |

### Deploy API (CRITICAL)
1. Top-right → **Deploy API**
2. **Stage:** `prod`
3. Click **Deploy**
4. Copy the **Invoke URL** (should match what's in `app.js` line 10)

---

## PHASE E — EventBridge Cron Schedule (10 min)

1. **EventBridge Console** → left sidebar **Schedules** → **Create schedule**
2. Fill in:
   - **Name:** `daily-status-sweep`
   - **Schedule pattern:** Recurring → Cron-based
   - **Cron expression:** `30 18 * * ? *` (00:00 IST daily)
   - **Next:** Flexible time window → Off
3. **Target API:** AWS Lambda
4. **Operation:** Invoke
5. **Lambda function:** `UpdateStatusFunction`
6. **Payload:** `{}`
7. **Permissions:** "Create new role for this schedule"
8. Click through to **Create schedule**

### Test It
1. Lambda Console → `UpdateStatusFunction`
2. **Test tab** → create test event named `manual` with body `{}`
3. Click **Test** → should see success + log: `Status sweep complete — updated=N skipped=N errors=0`

---

## PHASE F — Upload Frontend to S3 (10 min)

1. **S3 Console** → your bucket (created in Round 1)
2. **Upload**
3. Drag in these 3 files:
   - `index.html`
   - `app.js`
   - `style.css`
4. Click **Upload**

Your S3 website URL (from Round 1) is now live with all new features.

---

## PHASE G — End-to-End Tests (20 min)

Open your S3 website in a browser and test each feature:

### Test 1 — Categories (Admin Panel)
- [ ] Unlock admin (key = `admin@123`)
- [ ] In **Manage Categories**, type `Tech` → click Add
- [ ] "Tech" chip appears with removable ×
- [ ] Refresh page → "Tech" still there
- [ ] In subscribe form dropdown → "Tech" option visible
- [ ] In event creation form → "Tech" option in multi-select

### Test 2 — Filtered Subscriptions
- [ ] Subscribe with email `test1@example.com`, category = `Tech` → check inbox for confirmation
- [ ] Subscribe with email `test2@example.com`, category = `All categories` → check inbox

### Test 3 — Category-Based Event Routing
- [ ] In admin form, create event **titled "Music Event"**, tagged only `["Music"]` → publish
- [ ] `test1@example.com` (Tech only) → should NOT receive email
- [ ] `test2@example.com` (All) → should receive email
- [ ] Create another event tagged `["Tech"]` → verify opposite behavior

### Test 4 — RSVP / Attendee Count
- [ ] On any upcoming event card, click 🎟️ **I'm attending**
- [ ] Enter email → count bumps from 0 → 1
- [ ] Refresh page → count still 1 (DynamoDB persisted)
- [ ] Click 🎟️ again → message says "Already RSVPed"
- [ ] Check DynamoDB: Attendees table shows the entry

### Test 5 — Browser Push Reminders
- [ ] On an upcoming event, click 🔕 bell → grant Notification permission → icon becomes 🔔
- [ ] Verify in browser DevTools → Storage > localStorage → `eventHubReminders` has the entry
- [ ] In DynamoDB, manually edit that event's `date` field to **today's date**
- [ ] Refresh the page → a desktop notification fires with "Event Today: [title]"
- [ ] Refresh again → notification does NOT fire (localStorage entry removed)

### Test 6 — Auto Status Transitions
- [ ] In DynamoDB Events table, pick any event with `status: "upcoming"`
- [ ] Change its `date` to **yesterday**
- [ ] Lambda Console → `UpdateStatusFunction` → **Test** tab → click **Test**
- [ ] Refresh your S3 site → that event now shows `COMPLETED` badge

### Test 7 — Admin Mini-Dashboard
- [ ] Unlock admin
- [ ] Stats row shows 4 numbers (subscribers, events, reviews, RSVPs)
- [ ] Publish a new event
- [ ] Stats row "Events" number bumps by 1 **without page reload**

### Test 8 — CloudWatch Logs
- [ ] Lambda Console → `UpdateStatusFunction` → **Monitor** tab → **View CloudWatch logs**
- [ ] Find a recent invocation → log should show: `Status sweep complete — updated=... skipped=... errors=0`

---

## Troubleshooting

| Issue | Solution |
|---|---|
| 🔴 "Failed to fetch" on /add-category | Did you run **API Gateway → Deploy API → prod**? |
| 🔴 401 Unauthorized on stats/add-category | `ADMIN_KEY` env var on lambda doesn't match `admin@123` in `app.js` line 32 |
| 🔴 RSVP count never updates | Check `GetAttendeeCountsFunction` has Scan permission on correct Attendees ARN |
| 🔴 Category dropdown is empty | Did you run `loadCategories()` at startup? Check browser DevTools > Network for GET /get-categories |
| 🔴 Bell reminder not firing on refresh | Event date is not exactly `YYYY-MM-DD` matching today. Check DynamoDB date format. |
| 🔴 Cron never runs (no logs at night) | Check EventBridge rule is **Enabled**. Check cron `30 18 * * ? *` (this is UTC; 00:00 IST = 18:30 UTC) |
| 🔴 Old subscribers still get all events | Subscribers created BEFORE you updated SubscribeFunction have no filter policy. Unsubscribe & resubscribe. |

---

## Files in This Commit

```
lambda/
  ├── rsvp.py                    [NEW] RSVP endpoint
  ├── get_attendee_counts.py     [NEW] Count RSVPs per event
  ├── update_status.py           [NEW] Daily cron for status flip
  ├── get_categories.py          [NEW] List all categories
  ├── add_category.py            [NEW] Admin: add category
  ├── remove_category.py         [NEW] Admin: remove category
  ├── admin_stats.py             [NEW] Admin: platform stats
  ├── subscribe.py               [UPDATED] Now accepts category filter
  ├── publish_event.py           [UPDATED] Now tags events with categories
  ├── get_events.py              [ORIGINAL] Unchanged
  ├── delete_event.py            [ORIGINAL] Unchanged
  ├── reminder.py                [ORIGINAL] Unchanged
  ├── get_feedback.py            [ORIGINAL] From Round 1
  └── submit_feedback.py         [ORIGINAL] From Round 1

index.html                        [UPDATED] New subscribe dropdown, category multi-select, admin stats row, manage categories section
app.js                            [UPDATED] RSVP, categories, reminders, admin stats functions + wiring
style.css                         [UPDATED] New styles for chips, RSVP button, bell, stats cards, category manager
DEPLOYMENT.md                     [NEW] This file
```

---

## Environment Variables Checklist

| Function | Variable | Value |
|---|---|---|
| RsvpFunction | `ATTENDEES_TABLE` | `Attendees` |
| GetAttendeeCountsFunction | `ATTENDEES_TABLE` | `Attendees` |
| UpdateStatusFunction | `EVENTS_TABLE` | `Events` |
| GetCategoriesFunction | `CATEGORIES_TABLE` | `Categories` |
| AddCategoryFunction | `CATEGORIES_TABLE` | `Categories` |
| AddCategoryFunction | `ADMIN_KEY` | `admin@123` |
| RemoveCategoryFunction | `CATEGORIES_TABLE` | `Categories` |
| RemoveCategoryFunction | `ADMIN_KEY` | `admin@123` |
| AdminStatsFunction | `EVENTS_TABLE` | `Events` |
| AdminStatsFunction | `FEEDBACK_TABLE` | `Feedback` |
| AdminStatsFunction | `ATTENDEES_TABLE` | `Attendees` |
| AdminStatsFunction | `SNS_TOPIC_ARN` | `arn:aws:sns:ap-south-1:ACCOUNT:EventAnnouncementTopic` |
| AdminStatsFunction | `ADMIN_KEY` | `admin@123` |
| SubscribeFunction | `SNS_TOPIC_ARN` | (already set from Round 1) |
| PublishEventFunction | `SNS_TOPIC_ARN` | (already set from Round 1) |
| PublishEventFunction | `EVENTS_TABLE` | `Events` |
| PublishEventFunction | `REMINDER_LAMBDA_ARN` | (optional, from Round 1) |
| PublishEventFunction | `SCHEDULER_ROLE_ARN` | (optional, from Round 1) |

---

## Free Tier Check ✓

All components stay within AWS Free Tier (ap-south-1):
- ✓ **DynamoDB:** 25 GB + 200M req/mo (2 new tables use <100 MB + <1M req/mo)
- ✓ **Lambda:** 1M req/mo (cron ~30 invokes/mo + API calls from users)
- ✓ **EventBridge:** 14M invocations/mo (cron 30/mo)
- ✓ **SNS:** 1,000 email/mo (unchanged)
- ✓ **API Gateway:** 1M req/mo

---

## Next Steps After Deployment

1. **Monitor CloudWatch** for the first week (check for lambda errors)
2. **Set up SNS alarms** if lambda failures matter to you
3. **Customize `ADMIN_KEY`** (currently hardcoded `admin@123` — not for production!)
4. **Consider adding backup** for DynamoDB (optional, out of scope for this round)

---

**Questions?** Review the plan file at `.claude/plans/how-to-enhance-this-happy-curry.md`
