<div align="center">

<img src="public/brand/teach-me-horizontal.svg" alt="Teach Me Logo" width="210" />

# Teach Me (علمني)

**Live 1-on-1 Tutoring, Interactive Classrooms & EdTech Platform for Algeria**

[![React](https://img.shields.io/badge/React-19.2-2563EB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-1D4ED8?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-7.3-091747?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.1-2563EB?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_%26_Realtime-10B981?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com)
[![Capacitor](https://img.shields.io/badge/Capacitor-8.4_Android-091747?style=flat-square&logo=capacitor&logoColor=white)](https://capacitorjs.com)

[Live Demo](https://teach-me-app-one.vercel.app) · [Features](#features) · [Architecture](#architecture) · [Getting Started](#getting-started) · [Android Build](#android-build-capacitor-8) · [النسخة العربية](#النسخة-العربية)

</div>

---

## Overview

**Teach Me (علمني)** is a cross-platform mobile and web EdTech application built for Algerian students across Middle School (**BEM**), High School (**BAC**), University (**LMD**), foreign languages, and digital skills. It connects learners with verified tutors through real-time booking, integrated credit packages (**Chargily Pay / DZD**), live video classrooms with a collaborative whiteboard, and a dedicated role-gated Admin Console.

Designed with a mobile-first **Adaptive Shell** that scales seamlessly across compact smartphones (`320px+`), standard mobile devices, and portrait/landscape tablets (`Android 12L+` / `resizeableActivity`), supporting **Arabic (RTL)**, **English**, and **French**, alongside full **Light & Dark Mode**.

---

## Features

### Student Experience (`StudentApp`)
- **Curriculum & Subject Discovery:** Structured browsing across national academic tiers, languages, and skills with dedicated subject iconography.
- **Tutor Search & Multi-Slot Booking:** Filter verified tutors by subject, rating, experience, and hourly rate (`DZD`), and book confirmed sessions against live weekly availability.
- **Vertical Schedule Timeline:** Clean day-by-day timeline for upcoming, live, and completed classes with one-tap classroom join.
- **Credits & Packages:** Built-in credit wallet, transaction history, and online top-up checkout via Supabase Edge Functions (`create-chargily-checkout`).
- **Direct Messaging & Q&A:** Real-time student–tutor chat and subject-tagged Q&A.

### Tutor Workspace (`TutorDashboard`)
- **Performance Overview:** Real-time metrics for students, verified ratings, monthly earnings (`DZD`), and session counts.
- **Availability & Schedule Manager:** Configure weekly recurring time slots and launch instant or scheduled live sessions.
- **Student Inbox & Q&A:** Real-time messaging and structured question answering.
- **Profile & Verification:** Intro video upload, certificates, and government ID submission for administrative review.

### Live Classroom & Collaborative Whiteboard (`LiveMeetingRoom`)
- **Live Audio/Video & Screen Sharing:** Embedded real-time classroom experience with participant roster and in-room chat.
- **Interactive Whiteboard:** Multi-user drawing canvas with object sync, history, and image upload support (10 MB cap).
- **Host Moderation Controls:** Host-verified global and per-student microphone lock, camera lock, global whiteboard lock, and per-student whiteboard pen authorization.

### Admin Console & Security (`AdminDashboard` & `AdminOtpGate`)
- **Multi-Layer Admin Access:** Enforced via Supabase RLS (`public.is_admin()`), role verification, and an **8-digit Email OTP verification gate** before entering the console.
- **Tutor Moderation & KYC:** Approve, reject, suspend, or request additional info on tutor applications; inspect uploaded certificates and government IDs; toggle Account Verified and ID Verified badges.
- **Sessions & Revenue Audit:** Live/completed session monitoring and credit purchase transaction ledger.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.9, Vite 7.3 |
| **Styling & Design System** | Tailwind CSS v4, Semantic CSS Tokens (`Light` + `Dark`), Self-hosted `Alexandria` font |
| **Icons** | `@phosphor-icons/react` (borderless `regular` weight) |
| **Backend & Realtime** | Supabase (PostgreSQL, Row-Level Security, Auth, Storage, Realtime, Edge Functions) |
| **Mobile Wrapper** | Capacitor 8 (`@capacitor/android`, `app`, `browser`, `status-bar`) |
| **Deployment** | Vercel (Web SPA) & Android Studio (APK / AAB) |

---

## Architecture

```text
├── android/                        # Capacitor 8 native Android project (Phone & Tablet)
├── public/
│   ├── brand/                      # Official Teach Me SVG logos & favicons (Light/Dark)
│   └── fonts/                      # Self-hosted Alexandria variable WOFF2 fonts
├── src/
│   ├── components/
│   │   ├── AuthScreen.tsx          # Welcome, Sign In, Sign Up & Password Recovery
│   │   ├── AdminOtpGate.tsx        # 8-digit Email OTP verification gate for Admins
│   │   ├── AdminDashboard.tsx      # Admin Console (Overview, Tutors, Sessions, Sales)
│   │   ├── StudentApp.tsx          # Student Home, Progress, Schedule, Tutors & Profile
│   │   ├── TutorDashboard.tsx      # Tutor Home, Messages, Q&A, Schedule & Profile
│   │   ├── LiveMeetingRoom.tsx     # Live Video Classroom, Whiteboard & Moderation
│   │   ├── PackagesScreen.tsx      # Credit Packages & Chargily Checkout
│   │   └── CreditHistoryScreen.tsx # Student Credit Ledger
│   ├── lib/
│   │   ├── supabase.ts             # Supabase client & typed database schema
│   │   ├── meetingService.ts       # Realtime room & whiteboard synchronization
│   │   ├── messagingService.ts     # Realtime 1-on-1 chat service
│   │   ├── subjectIcons.ts         # Curriculum icon mapping
│   │   └── security.ts             # Input sanitization & upload guards
│   ├── i18n.ts                     # Trilingual localization (AR / EN / FR)
│   └── index.css                   # Option B design tokens & adaptive responsive shell
└── supabase/
    ├── email-templates/            # Branded HTML OTP email template
    ├── functions/                  # Edge Functions (Chargily checkout, Live push)
    └── migrations/                 # PostgreSQL schema, RLS policies & RPCs
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20` and **npm**
- A configured **Supabase** project (migrations located in `supabase/migrations/`)
- **Android Studio** (optional, for native APK/AAB builds)

### 1. Clone & Install
```bash
git clone https://github.com/mahdimerabti/teach-me-version-1.1.git
cd teach-me-version-1.1
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the project root:
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-publishable-or-anon-key>
```

### 3. Run Locally
```bash
npm run dev
```
Open **`http://localhost:5173`** in your browser.

### 4. Production Build
```bash
npm run build
npm run preview
```

---

## Android Build (Capacitor 8)

The project is pre-configured for Android phones and tablets (`<supports-screens>` + `android:resizeableActivity="true"`).

```bash
# 1. Build the production web bundle
npm run build

# 2. Sync web assets and plugins to Android
npx cap sync android

# 3. Open in Android Studio to run on Phone/Tablet emulators or build APK/AAB
npx cap open android
```

---

## Deployment

- **Web (Vercel):** Pushing to branch `v1.1` automatically triggers a production deployment on Vercel using `vercel.json` SPA rewrites.
- **Database & Edge Functions (Supabase):** Apply SQL files in `supabase/migrations/` and deploy functions under `supabase/functions/` via the Supabase CLI.

---

## النسخة العربية

**علمني (Teach Me)** هي منصة تعليمية جزائرية متكاملة (ويب وتطبيق أندرويد للهواتف والأجهزة اللوحية) تربط الطلاب في مختلف الأطوار (**التعليم المتوسط BEM، التعليم الثانوي BAC، الجامعة LMD، اللغات، والمهارات الرقمية**) بنخبة من الأساتذة الموثّقين لتقديم حصص مباشرة وتفاعلية.

### أبرز المزايا
- **واجهة الطالب:** تصفح المواد والأساتذة، حجز الحصص، جدول زمني عمودي للمواعيد، محفظة أرصدة مع الدفع الإلكتروني (**Chargily / DZD**)، ودردشة مباشرة مع الأستاذ.
- **واجهة الأستاذ:** إحصائيات الطلاب والأرباح، إدارة أوقات التفرغ الأسبوعية، استقبال أسئلة الطلاب والرد عليها، وإطلاق الحصص المباشرة.
- **القسم الافتراضي والسبورة التفاعلية:** حصة فيديو مباشرة مع سبورة تشاركية، وتحكم كامل للأستاذ في قفل الميكروفون والكاميرا ومنح صلاحية الكتابة على السبورة لكل طالب.
- **لوحة تحكم المشرف:** محمية بصلاحيات Supabase RLS وبوابة تحقق برمز بريد إلكتروني من **8 أرقام**، مع إدارة وتوثيق الأساتذة وتدقيق الحصص والمبيعات.
- **توافق كامل وتجربة عصرية:** دعم ثلاث لغات (**العربية RTL، الإنجليزية، الفرنسية**)، الوضع النهاري والليلي، وتصميم متجاوب بالكامل لجميع قياسات الهواتف والأجهزة اللوحية (عمودي وأفقي).

### التشغيل السريع
```bash
npm install
npm run dev
```
ثم افتح المتصفح على `http://localhost:5173`. لبناء نسخة أندرويد:
```bash
npm run build && npx cap sync android && npx cap open android
```
