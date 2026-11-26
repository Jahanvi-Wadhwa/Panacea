
# 💊 Panacea — Smart Medicine Management & Reminder Platform

<p align="center">
  <a href="https://panacea-sandy.vercel.app/">
    <strong>🌐 Open Live Demo</strong>
  </a>
</p>

Panacea is a smart medicine management platform designed to help users organize their medications, track doses, manage schedules, monitor expiry dates, and stay consistent with their medication routines.

It combines medicine tracking, reminders, barcode scanning, and a reliable-contact safety feature in a centralized platform.

---

## ✨ Features

### 💊 Medicine Management
- Add and manage medicines in a personal medicine library.
- Store medicine details, dosage information, and schedules.
- Organize medicines in a centralized dashboard.

### ⏰ Dose Tracking & Reminders
- Track scheduled doses and mark medicines as taken.
- Maintain dose history.
- Monitor medication adherence.

### 📷 Barcode Scanning
- Scan medicine barcodes to simplify medicine identification and entry.
- Reduce manual data entry during medicine registration.

### 📅 Medicine Scheduling
- Create medication schedules.
- View upcoming doses and manage medication routines.

### ⚠️ Expiry Management
- Track medicine expiry dates.
- Identify expired and soon-to-expire medicines.
- Manage medicines throughout their lifecycle.

### 📲 Reliable Contact
- Enable or disable reliable-contact notifications.
- Configure a trusted contact and notification delay.
- Send SMS alerts when a scheduled dose remains unmarked after the configured delay.

---

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| Next.js | Frontend and application framework |
| React | UI development |
| TypeScript | Type-safe development |
| Tailwind CSS | Styling |
| Supabase | Authentication, database and backend services |
| TextBee | SMS integration for reliable-contact alerts |
| Vercel | Deployment |

---

## 🏗️ Architecture

- **Frontend:** Next.js App Router and React components.
- **Authentication:** Supabase Auth.
- **Database:** Supabase PostgreSQL.
- **Backend logic:** Next.js API routes.
- **SMS notifications:** TextBee integration.
- **Deployment:** Vercel.

---

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Jahanvi-Wadhwa/Panacea.git
cd Panacea
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env.local` file in the project root and configure the required Supabase, SMS and application environment variables.

### 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔐 Security

- Authentication through Supabase.
- Database access governed by Supabase Row Level Security policies.
- Sensitive environment variables are not committed to the repository.

---

## 🌐 Live Application

**[Open Panacea](https://panacea-sandy.vercel.app/)**

---

## ⚠️ Disclaimer

Panacea is a medicine-management and reminder application. It is not a substitute for professional medical advice, diagnosis, or treatment.

---

Built with ❤️ to make medication management simpler and more reliable.
