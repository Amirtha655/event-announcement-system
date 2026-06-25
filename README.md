# ⚡ Event Hub — Serverless Event Management Platform

> A cloud-native, fully serverless event platform with two role-based experiences — **Attendees** browse, subscribe, RSVP and review; **Organizers** publish events and run a live analytics dashboard. Built end-to-end on AWS, entirely within the Free Tier.

<br/>

![AWS](https://img.shields.io/badge/AWS-Serverless-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)
![Lambda](https://img.shields.io/badge/Lambda-Python%203.12-FF9900?style=for-the-badge&logo=awslambda&logoColor=white)
![DynamoDB](https://img.shields.io/badge/DynamoDB-NoSQL-4053D6?style=for-the-badge&logo=amazondynamodb&logoColor=white)
![SNS](https://img.shields.io/badge/SNS-Email%20Alerts-FF4F8B?style=for-the-badge&logo=amazonaws&logoColor=white)
![S3](https://img.shields.io/badge/S3-Static%20Hosting-569A31?style=for-the-badge&logo=amazons3&logoColor=white)
![EventBridge](https://img.shields.io/badge/EventBridge-Scheduler-FF4F8B?style=for-the-badge&logo=amazonaws&logoColor=white)

<br/>

## 🌐 Live Demo

> **Hosted on:** Amazon S3 Static Website Hosting (`ap-south-1`)
> `http://your-bucket-name.s3-website.ap-south-1.amazonaws.com`

<br/>

---

## 🏗️ Architecture

```
   Attendee  ─┐                           ┌─► DynamoDB  (Events · Attendees · Categories · Feedback)
              ├─► Amazon S3 ─► API Gateway ─► AWS Lambda ─┤
   Organizer ─┘   (static     (REST,         (18 funcs,   ├─► SNS  ─► category-filtered email
                   site)       16 routes)     Python)     │
                                                          └─◄ EventBridge (daily status cron)
```

- **Browsers** load a static site from **S3** — no backend rendering.
- Every action hits **API Gateway**, which proxies to a dedicated **Lambda** function.
- Lambdas read/write **DynamoDB**, broadcast via **SNS**, and are swept daily by **EventBridge**.
- **SNS subscription filter policies** ensure each subscriber only receives the categories they chose.

<br/>

---

## ✨ Features

### 🎟️ Attendee experience
- **Role-based entry** — choose Attendee or Organizer at the landing gate
- **Login / Register / Forgot-password** (browser-based accounts)
- **Browse by category** → drill into events → full event details
- **Subscribe to categories** → real email alerts via SNS (only the categories you pick)
- **Subscribe to events** → personal watchlist in *My Subscriptions*
- **RSVP** — mark *Attending* / *Not attending*, reflected live
- **Rate & review** events (unlocked after attending)
- **Events in demand** — ranked by RSVP count
- **Add to Google Calendar** & browser reminders
- **Unsubscribe** from any category (truly stops emails) or event

### 🛠️ Organizer dashboard
- **Password-gated** control centre with a sidebar layout
- **Overview** — live stats (subscribers, events, reviews, RSVPs) + demand leaderboard
- **Add / edit / delete** events
- **Manage categories** — add or remove, extensible at runtime
- **Subscribers explorer** — category → event → see exactly who *receives*, who's *attending*, and who's *not attending* (with emails)
- **Reviews** — every rating and comment grouped by event

### ☁️ Platform
- **18 decoupled Lambda functions** — one responsibility each
- **Category-filtered notifications** using SNS `FilterPolicy` + message attributes
- **Idempotent APIs** — RSVP upserts, safe re-subscribe, optimistic-concurrency status updates
- **EventBridge cron** — auto-transitions events Upcoming → Ongoing → Completed (Asia/Kolkata)
- **IAM least-privilege** — every function scoped to only the resources it needs
- **XSS-safe** — all user content HTML-escaped before render

<br/>

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | HTML5, CSS3 (glassmorphism, dark theme), Vanilla JavaScript |
| **Hosting** | Amazon S3 Static Website Hosting |
| **API** | Amazon API Gateway (REST) |
| **Compute** | AWS Lambda (Python 3.12) |
| **Database** | Amazon DynamoDB (NoSQL) |
| **Messaging** | Amazon SNS (filtered email subscriptions) |
| **Scheduling** | Amazon EventBridge Scheduler |
| **Security** | AWS IAM (least-privilege roles) |

<br/>

---

## 📁 Project Structure

```
event-anouncement/
├── index.html        # Gate + Attendee app + Organizer dashboard + modals
├── style.css         # Dark glassmorphic theme, sidebar layout, responsive
├── app.js            # All frontend logic (auth, dashboards, API calls)
├── lambda/           # 18 Python Lambda sources (version-controlled)
├── DEPLOYMENT.md     # Step-by-step AWS deploy guide (phases A–J)
└── README.md         # You are here
```

### Lambda functions (`lambda/`)

| Function | Purpose |
|----------|---------|
| `subscribe.py` | Subscribe an email to a category (SNS + filter policy) |
| `unsubscribe.py` | Remove a category from a user's SNS filter (or unsubscribe fully) |
| `publish_event.py` | Save event to DynamoDB + broadcast via SNS |
| `get_events.py` | List all events |
| `update_event.py` | Edit an existing event (admin) |
| `delete_event.py` | Delete an event + cancel its reminder schedule |
| `update_status.py` | Daily cron — auto-transition event statuses |
| `rsvp.py` | Record/​update RSVP status (going / notgoing) |
| `get_attendee_counts.py` | Public attending counts per event |
| `get_attendees.py` | Admin — attendee list + status per event |
| `get_categories.py` | List categories |
| `add_category.py` / `remove_category.py` | Admin category management |
| `submit_feedback.py` / `get_feedback.py` | Ratings & reviews |
| `admin_stats.py` | Aggregated dashboard stats (admin) |
| `get_subscribers.py` | Admin — all subscribers + their categories |
| `reminder.py` | Event-day reminder email (EventBridge target) |

<br/>

---

## 🚀 Deployment

Full click-by-click instructions live in **[DEPLOYMENT.md](DEPLOYMENT.md)** (region `ap-south-1`).

**Quick outline:**
1. **DynamoDB** — create `Events`, `Attendees`, `Categories`, `Feedback`.
2. **SNS** — create `EventAnnouncementTopic`.
3. **IAM** — least-privilege role per Lambda.
4. **Lambda** — deploy the 18 functions from `lambda/` with their env vars.
5. **API Gateway** — wire the routes (CORS on) and deploy to `prod`.
6. **EventBridge** — daily `update_status` cron (`30 18 * * ? *` UTC = 00:00 IST).
7. **Frontend** — set `API_BASE` + `ADMIN_KEY` in `app.js`, upload `index.html`, `style.css`, `app.js` to S3.

### Configure the frontend
```js
// app.js
const API_BASE = 'https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com/prod';
const ADMIN_KEY = 'your-secret-key';   // organizer password + admin-lambda gate
```

<br/>

---

## ✅ End-to-end testing

A full test script (backend health check + attendee flow + organizer flow + cross-checks) is in **[DEPLOYMENT.md](DEPLOYMENT.md)**. Quick backend smoke test:

```bash
BASE="https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com/prod"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/get-events"            # 200
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/get-attendee-counts"   # 200
curl -s "$BASE/admin-stats?adminKey=your-secret-key"                   # JSON stats
```

<br/>

---

## 🎯 Key learnings

- Designing **decoupled serverless microservices** with single responsibilities
- **SNS filter policies** so each subscriber only gets relevant emails
- **Idempotent, optimistic-concurrency** API design (RSVP upserts, status sweeps)
- **IAM least-privilege** scoping for every function
- Building a **role-based SPA** on a static host with API-driven data
- **Event-driven automation** with EventBridge — zero servers, scales to zero

<br/>

---

## 💸 Cost

Designed to run entirely within the **AWS Free Tier** — S3, Lambda, DynamoDB, API Gateway, SNS, and EventBridge usage for a portfolio-scale app stays at effectively **$0**.

<br/>

---

## 👩‍💻 Author

**Amirtha Venkatesan**
[![GitHub](https://img.shields.io/badge/GitHub-Amirtha655-181717?style=flat&logo=github)](https://github.com/Amirtha655)

<br/>

---

<p align="center">Built with ☁️ on AWS &nbsp;|&nbsp; Serverless · Scalable · Secure</p>
