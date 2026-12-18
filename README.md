# Nemo AI – Personal Finance Companion

A full-stack mobile app prototype built with **React Native (Expo)**, **Node.js + Express**, **SQLite (`node:sqlite`)**, **PDF/CSV Bank Statement Extraction**, and a **context-aware AI companion (Nemo)**.

## Project Structure

- `backend/` — Node.js + Express REST API with built-in SQLite database (`data/nemo.db`), scrypt auth + JWT tokens, PDF/CSV statement parser, financial insights engine, voice onboarding parser, and optional Gemini / OpenAI integration.
- `mobile/` — Expo SDK 52 React Native app (runs on Android, iOS, Expo Go, Web, and builds directly to an Android APK via EAS).
- `sample-statement.csv` — Ready-to-upload bank statement file for demo walkthroughs.

## Quick Start

### 1. Start the Backend API

```bash
cd backend
npm install
npm start
```

Runs at `http://localhost:4000` (with demo user `maya@nemo.app` / `demo1234` pre-seeded automatically).

**Optional live LLM mode:** copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY` or `OPENAI_API_KEY`. When blank, Nemo uses its built-in **Nemo Financial Reasoning Engine**, which performs exact affordability math, subscription audits, paycheck splits, category deep-dives, and multi-turn follow-ups directly from your database with zero external keys required.

### 2. Start the Mobile App

```bash
cd mobile
npm install --legacy-peer-deps
npm start
```

- Press `w` to open the phone-framed web preview (`http://localhost:8081`).
- Scan the QR code with **Expo Go** on Android/iOS (set your machine's LAN IP under **Profile → Backend API URL**).
- Note: Android emulator defaults to `http://10.0.2.2:4000`.

### 3. Deploy Backend to Cloud (Render) & Rebuild APK for All Users

So the installed Android APK works on **any phone from anywhere** (not just your laptop's Wi-Fi):

1. Push `nemo-ai` to a GitHub repo.
2. On [Render](https://render.com), choose **New → Blueprint** (uses [render.yaml](render.yaml)) or **New → Web Service** with:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Env Vars:** `NODE_VERSION=22.14.0` (required for built-in `node:sqlite`), `CORS_ORIGIN=*`, `JWT_SECRET` (auto-generated), optional `GEMINI_API_KEY` / `OPENAI_API_KEY`.
   - *(Optional for permanent data across redeploys)*: attach a Render Persistent Disk mounted at `/var/data` and set `DB_PATH=/var/data/nemo.db`.
3. Copy your deployed HTTPS URL (e.g., `https://nemo-ai-backend.onrender.com`).
4. Point the mobile app build at it via `EXPO_PUBLIC_API_URL` and rebuild the APK:

```bash
cd mobile
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://nemo-ai-backend.onrender.com --environment preview --visibility plaintext
npx eas-cli build -p android --profile preview
```

Alternatively, set `EXPO_PUBLIC_API_URL` inside `mobile/.env` for local runs (`mobile/.env.example`) or inside the `env` block of `preview` / `production` in `mobile/eas.json`.

`mobile/eas.json` is preconfigured with `"buildType": "apk"` for both `preview` and `production` profiles.

## Highlights

- **Animated Nemo Companion**: 4 cohesive mascot poses (`wave`, `savings`, `celebrate`, `check`) with breathing, floating, waving sway, pulsing listening halo, tap bounce + haptics, and dynamic mood transitions.
- **Voice & Manual Onboarding**: Toggle between Manual and Voice Mode on every step — real Web Speech API mic + editable transcript + smart NLP auto-fill + `expo-speech` read-aloud.
- **Bank Statement Upload & Review**: Upload PDF/CSV statements (or tap *Try a sample bank statement*), preview processing status, inspect extracted transactions, edit descriptions/amounts/types/categories, and import directly into SQLite.
- **Dashboard & Provenance Honesty**: Available balance, daily safe-to-spend, SVG donut chart, monthly budget meter, savings goals carousel, personalized insights, and explicit `STATEMENT DATA` / `LOGGED ACTUAL` / `ESTIMATE · YOUR INPUT` badges.
- **Full CRUD Management**: Income streams, expenses with period/category filters & search, monthly & per-category budgets, paycheck split visualizer, and savings goals with deposit celebrations.
- **Context-Aware Nemo Chat + History**: Embedded rich financial cards inside chat (`metrics`, `affordability`, `bars`, `split`, `list`), multi-turn history drawer (create, continue, delete), voice input, and read-aloud toggle.
- **Notifications & Settings**: Toggle budget reminders, savings nudges, spending alerts, and monthly summaries; send test local reminders; update profile/currency (`USD`, `INR`, `EUR`, `GBP`); manage chat history & account.
