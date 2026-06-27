# 🏠 RENTIVA.ai

<div align="center">

### 🚀 AI-Powered Property Management & Rent Intelligence Platform

*Transforming traditional rent management into an intelligent, automated, and data-driven ecosystem.*

[![Next.js](https://img.shields.io/badge/Next.js-14-black?style=for-the-badge\&logo=nextdotjs)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-18-blue?style=for-the-badge\&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge\&logo=typescript)](https://www.typescriptlang.org/)
[![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge\&logo=firebase\&logoColor=black)](https://firebase.google.com/)
[![Vercel](https://img.shields.io/badge/Deployed-Vercel-black?style=for-the-badge\&logo=vercel)](https://vercel.com/)

### 🌐 Live Demo

https://rentiva-ai.vercel.app

### 📂 Repository

https://github.com/adrika-mandal-tech/rentiva-ai

</div>

---

# 📖 Overview

RENTIVA.ai is an AI-powered property management platform designed to simplify and automate rental operations for landlords, PG owners, property managers, and tenants.

The platform centralizes rent tracking, digital documentation, payment management, tenant communication, analytics, and AI-powered decision support into a single intelligent ecosystem.

Instead of relying on spreadsheets, physical registers, messaging apps, and manual calculations, users can manage their complete rental workflow through a modern web application.

---

# 🚨 Problem Statement

The rental ecosystem remains heavily dependent on manual processes.

Common challenges include:

* Lack of transparent payment history
* Missing or delayed rent receipts
* Manual documentation and agreements
* Fragmented communication channels
* Absence of analytical insights
* Inefficient payment tracking
* Poor record maintenance

These issues often lead to:

* Financial disputes
* Documentation errors
* Operational inefficiencies
* Poor tenant-owner experience

RENTIVA.ai addresses these challenges through automation, AI integration, and centralized management.

---

# 🎯 Objectives

The primary goal of RENTIVA.ai is to provide:

* Secure role-based rental management
* Automated rent tracking
* AI-assisted document generation
* Intelligent rental analytics
* Integrated payment processing
* Real-time communication
* Digital record management
* Smart reminders and notifications

---

# ✨ Key Features

## 🔐 Authentication & Access Control

* Role-Based Authentication
* Owner Dashboard
* Tenant Dashboard
* Firebase Authentication
* Secure Session Management

---

## 🏠 Property & Tenant Management

* Add and Manage Properties
* Tenant Record Management
* Dynamic Tenant Profiles
* Rent Assignment
* Occupancy Tracking
* Digital Record Maintenance

---

## 💳 Smart Payment Management

### Payment Gateways

* Razorpay Integration
* Cashfree Integration

### Payment Features

* Rent Collection
* Automated Receipts
* Transaction Verification
* Payment Tracking
* Payment History

---

## 📄 AI Document Generation

Generate documents instantly using AI:

* Rental Agreements
* Rent Receipts
* Payment Slips
* Legal Notices
* Property Documents

---

## 📊 AI-Powered Data Analyst Agent

One of the most powerful modules of RENTIVA.ai.

Users can:

### Upload Datasets

* CSV Files
* Property Data
* Rental Market Data

### AI Analysis

* Exploratory Data Analysis
* Trend Detection
* Statistical Summaries
* Visual Analytics
* Automated Insights

### Natural Language Querying

Example:

> "Which location has the highest average rent?"

> "Show rental trends for the last year."

> "Which property generates maximum revenue?"

The AI Agent processes datasets and generates meaningful business insights.

---

## 📈 Dashboard & Analytics

Interactive dashboards provide:

* Rent Collection Reports
* Revenue Insights
* Tenant Statistics
* Occupancy Analytics
* Payment Trends
* Property Performance Metrics

---

## 💬 Real-Time Communication

Built-in communication system:

* Owner ↔ Tenant Chat
* Instant Notifications
* Payment Updates
* Rent Reminders
* Communication History

---

## 🔔 Smart Reminder System

Automated alerts for:

* Rent Due Dates
* Overdue Payments
* Agreement Renewals
* Important Notifications

---

# 🤖 AI Architecture

RENTIVA.ai integrates multiple AI systems to automate decision-making and document workflows.

```text
User Request
      │
      ▼
Intent Processing
      │
      ▼
AI Routing Layer
      │
 ┌────┼────┐
 │    │    │
 ▼    ▼    ▼
Gemini  Groq  OpenAI
 │
 ▼
Python Analytics Engine
 │
 ▼
Charts + Insights + Reports
 │
 ▼
Dashboard Visualization
```

---

# 🧠 Agentic AI Workflow

```text
Dataset Upload
      │
      ▼
Data Validation
      │
      ▼
Automated Processing
      │
      ▼
AI Insight Generation
      │
      ▼
Visualization Engine
      │
      ▼
Business Recommendations
```

---

# 🏗️ System Architecture

```text
Frontend (Next.js)
        │
        ▼
Express Backend
        │
 ┌──────┼─────────┐
 │      │         │
 ▼      ▼         ▼
Firebase  AI APIs  Payment Gateways
 │        │          │
 ▼        ▼          ▼
Firestore Gemini  Razorpay
           Groq    Cashfree
           OpenAI
```

---

# 🛠️ Tech Stack

## Frontend

* Next.js 14
* React 18
* TypeScript
* JavaScript
* HTML5
* Tailwind CSS

## Backend

* Node.js
* Express.js
* REST APIs
* Socket.IO

## AI & Data Analytics

* Google Gemini
* OpenAI
* Groq Llama 3.3 70b
* Python 3
* Flask
* Numpy, Scipy, Statsmodels
* Pandas
* Streamlit
* Scikit-Learn
* Matplotlib & Seaborne

## Database & Cloud

* Firebase Authentication
* Firestore Database and Redis
* Firebase Services

## Payment Gateways

* Razorpay
* Cashfree

## Deployment & DevOps

* Vercel
* GitHub
* Git
* npm

## Development Tools

* VS Code
* Postman
* Firebase Console

---

# 📂 Project Structure

```bash
RENTIVA.ai
│
├── app/
├── routes/
├── services/
├── middleware/
├── socket/
├── public/
├── context/
├── lib/
│
├── server.js
├── backend_server.py
├── package.json
├── firebase.json
└── vercel.json
```

---

# ⚙️ Installation

Clone the repository:

```bash
git clone https://github.com/adrika-mandal-tech/rentiva-ai.git
```

Move into project directory:

```bash
cd rentiva-ai
```

Install dependencies:

```bash
npm install
```

Run development server:

```bash
npm run dev
```

Build project:

```bash
npm run build
```

Start production server:

```bash
npm start
```

---

# 🔑 Environment Variables

Create a `.env` file and configure:

```env
FIREBASE_API_KEY=
FIREBASE_PROJECT_ID=
FIREBASE_AUTH_DOMAIN=

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=

CASHFREE_APP_ID=
CASHFREE_SECRET_KEY=

OPENAI_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=
```

---

# 🚀 Deployment

### Frontend

* Vercel

### Backend

* Express.js Server
* Python Analytics Engine

### Database

* Firebase Firestore

---

# 📌 Applications

RENTIVA.ai can be used by:

* Individual Landlords
* PG Owners
* Co-Living Spaces
* Student Accommodation Providers
* Property Managers
* Small Real Estate Businesses

---

# 🔮 Future Scope

Planned enhancements include:

* AI-Based Rental Forecasting
* Tenant Risk Scoring
* Mobile Application
* Multi-Language Support
* Tax Report Generation
* Blockchain Rental Agreements
* Enterprise Multi-Property Management
* Government Portal Integration

---

# 👩‍💻 Author

## Adrika Mandal

B.Tech CSE (Data Science & Artificial Intelligence)

SRM University Delhi-NCR

🔗 LinkedIn:
https://www.linkedin.com/in/adrika-mandal-753226246/

🔗 GitHub:
https://github.com/adrika-mandal-tech

---

# ⭐ Project Highlights

✅ AI-Powered Rent Management

✅ AI Data Analyst Agent

✅ Automated Document Generation

✅ Integrated Payment Gateways

✅ Real-Time Communication

✅ Intelligent Dashboard Analytics

✅ Secure Role-Based Access

✅ Cloud-Based Architecture

---

<div align="center">

### 🚀 Built to modernize rental management through AI, automation, and intelligent analytics.

**RENTIVA.ai — The Intelligent Operating System for Rental Management**

</div>
