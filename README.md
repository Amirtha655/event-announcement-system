# ⚡ Event Hub — Serverless Event Announcement System

> A cloud-native, serverless event management platform with real-time email alerts, a dynamic glassmorphic dashboard, and enterprise-grade AWS security.

<br/>

![AWS](https://img.shields.io/badge/AWS-Serverless-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)
![Lambda](https://img.shields.io/badge/Lambda-Function-FF9900?style=for-the-badge&logo=awslambda&logoColor=white)
![DynamoDB](https://img.shields.io/badge/DynamoDB-NoSQL-4053D6?style=for-the-badge&logo=amazondynamodb&logoColor=white)
![SNS](https://img.shields.io/badge/SNS-Notifications-FF4F8B?style=for-the-badge&logo=amazonaws&logoColor=white)
![S3](https://img.shields.io/badge/S3-Static%20Hosting-569A31?style=for-the-badge&logo=amazons3&logoColor=white)

<br/>

## 🌐 Live Demo

> **Hosted on:** Amazon S3 Static Website Hosting  
> `http://your-bucket-name.s3-website.ap-south-1.amazonaws.com`

<br/>

---

## 📸 Preview

| Lock Screen | Admin Panel | Events Feed |
|:-----------:|:-----------:|:-----------:|
| 🔒 Protected admin area | ✍️ Publish events with status | 📋 Live event cards with filters |

<br/>

---

## 🏗️ Architecture

```
Browser (S3 Static Site)
        │
        ▼
Amazon API Gateway  ──── REST Endpoints ────┐
        │                                    │
   ┌────┴─────────────────────┐              │
   │          │               │              │
   ▼          ▼               ▼              │
Subscribe  Publish       Get Events          │
 Lambda    Lambda          Lambda            │
   │          │               │              │
   ▼          ├──► DynamoDB   ▼              │
  SNS         │    (Store)  DynamoDB         │
(Subscribe)   │             (Read)           │
              ▼                              │
             SNS  ──► Email Subscribers      │
         (Broadcast)                         │
              │                              │
              ▼                              │
       EventBridge  ──► Reminder Lambda ─────┘
       (Scheduler)      (1 day before)
```

<br/>

---

## ✨ Features

### 🎨 Frontend
- **Cyber-Luxury dark theme** with glassmorphism card design
- **Real-time event feed** — fetches live from DynamoDB on page load
- **Search & filter** events by title instantly
- **Event count badge** in the feed header
- **"Posted X hours ago"** timestamp on every card
- **Event status badges** — Upcoming / Ongoing / Completed
- **Pagination** — 6 events per page with Prev/Next navigation
- **Responsive design** — works on mobile and desktop

### 🔒 Security
- **Admin lock screen** — password-protected publish & delete
- **IAM least-privilege roles** — each Lambda has only the permissions it needs
- **No wildcard (`*`) permissions** anywhere in the architecture
- **XSS protection** — all user-generated content is HTML-escaped before rendering

### ☁️ Backend
- **3 decoupled Lambda functions** — subscribe, publish, fetch
- **Dual-action event pipeline** — single publish triggers DynamoDB write + SNS broadcast simultaneously
- **EventBridge Scheduler** — auto-sends reminder emails 1 day before each event (9 AM IST)
- **CloudWatch Analytics** — dashboard tracking invocations, errors, and latency per function

<br/>

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | HTML5, CSS3 (Glassmorphism), Vanilla JavaScript |
| **Hosting** | Amazon S3 Static Website Hosting |
| **API Layer** | Amazon API Gateway (REST) |
| **Compute** | AWS Lambda (Python 3.12) |
| **Database** | Amazon DynamoDB (NoSQL) |
| **Messaging** | Amazon SNS (Simple Notification Service) |
| **Scheduling** | Amazon EventBridge Scheduler |
| **Monitoring** | Amazon CloudWatch |
| **Security** | AWS IAM (Least-Privilege Roles) |

<br/>

---

## 📁 Project Structure

```
event-anouncement/
│
├── index.html        # Main UI — hero, subscribe form, admin panel, events feed
├── style.css         # Cyber-luxury dark theme, glassmorphism, responsive styles
├── app.js            # All frontend logic — API calls, search, pagination, admin lock
└── README.md         # You are here
```

### Lambda Functions (deployed in AWS)

```
SubscribeFunction     → Adds email to SNS topic
PublishEventFunction  → Saves event to DynamoDB + broadcasts via SNS + schedules reminder
GetEventsFunction     → Reads all events from DynamoDB
DeleteEventFunction   → Removes event from DynamoDB
ReminderLambda        → Triggered by EventBridge 1 day before event — sends reminder email
```

<br/>

---

## 🚀 Setup Guide

### Prerequisites
- AWS Account (Free Tier)
- Basic knowledge of AWS Console

### Step 1 — AWS Resources
Create the following in `ap-south-1` (Mumbai):

| Resource | Name |
|----------|------|
| DynamoDB Table | `Events` (Partition key: `eventId`) |
| SNS Topic | `EventAnnouncementTopic` |
| IAM Role | `SubscribeLambdaRole` |
| IAM Role | `PublishLambdaRole` |
| IAM Role | `GetEventsLambdaRole` |
| IAM Role | `EventBridgeSchedulerRole` |

### Step 2 — Deploy Lambda Functions
Deploy all 5 Lambda functions with their respective IAM roles and environment-specific ARNs.

### Step 3 — Configure API Gateway
Create a REST API with these endpoints:

| Method | Path | Lambda |
|--------|------|--------|
| POST | `/subscribe` | SubscribeFunction |
| POST | `/create-event` | PublishEventFunction |
| GET | `/get-events` | GetEventsFunction |
| DELETE | `/delete-event` | DeleteEventFunction |

Deploy to stage: `prod`

### Step 4 — Configure Frontend
In `app.js` line 3, replace the API base URL:
```js
const API_BASE = 'https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com/prod';
```

In `app.js` line 27, set your admin key:
```js
const ADMIN_KEY = 'your-secret-key';
```

### Step 5 — Deploy to S3
1. Create an S3 bucket with static website hosting enabled
2. Set bucket policy to allow public `s3:GetObject`
3. Upload `index.html`, `style.css`, `app.js`
4. Access via the S3 website endpoint URL

<br/>

---

## 🔐 IAM Permissions Summary

| Role | Permissions |
|------|------------|
| `SubscribeLambdaRole` | `sns:Subscribe` on topic ARN only |
| `PublishLambdaRole` | `sns:Publish`, `dynamodb:PutItem`, `dynamodb:DeleteItem`, `scheduler:CreateSchedule`, `iam:PassRole` |
| `GetEventsLambdaRole` | `dynamodb:Scan` on table ARN only |
| `EventBridgeSchedulerRole` | `lambda:InvokeFunction` on ReminderLambda ARN only |

<br/>

---

## 📊 CloudWatch Dashboard

The `EventHubAnalytics` CloudWatch dashboard tracks:
- 📬 **Subscriptions** — `SubscribeFunction` invocation count
- 👀 **Page visits** — `GetEventsFunction` invocation count  
- 📝 **Events created** — `PublishEventFunction` invocation count
- ❌ **Errors** — Lambda error count across all functions

<br/>

---

## 🎯 Key Learnings

- Designing **decoupled serverless microservices** with isolated responsibilities
- Implementing **IAM least-privilege security** at every layer
- Building **event-driven pipelines** where one action triggers multiple downstream effects
- Using **EventBridge Scheduler** for time-based automation without managing any servers
- Deploying and hosting **static frontends on S3** with API-driven dynamic content

<br/>

---

## 👩‍💻 Author

**Amirtha Venkatesan**  
[![GitHub](https://img.shields.io/badge/GitHub-Profile-181717?style=flat&logo=github)](https://github.com/your-username)

<br/>

---

<p align="center">
  Built with ☁️ on AWS &nbsp;|&nbsp; Serverless · Scalable · Secure
</p>
