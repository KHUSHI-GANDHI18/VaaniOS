# VaaniOS

Multilingual voice-first business operations assistant (Android-compatible installable PWA) built for dairy shops, grocery stores, and local businesses.

## Key Capabilities

- **Multilingual Voice Commands (Hindi, Gujarati, English & Mixed)**: Accepts voice-typed input from Android keyboard voice typing, Wispr Flow dictation, or the built-in browser Speech Recognition mic, and replies in the user's detected language. Works 100% offline-from-cloud-AI using a deterministic rule-based parser, with optional Gemini structured parsing when `GEMINI_API_KEY` is provided.
- **Business Memory & Identity Resolution**: Permanent unique IDs (`CUST-1001`, `EMP-2001`), approved voice aliases (`Ramesh`, `Rameshbhai`, `Ramesh Patel`), strict multi-business isolation, and explicit clarification prompts when multiple people match a name.
- **Dairy & Store Ledgers**: Customer creation, product price/unit editing, daily deliveries with historical price snapshots preserved on past entries, payments, and on-demand monthly bill cycle calculation.
- **Staff Attendance & Payroll**: Full day, half day, leave, and holiday tracking plus monthly salary configuration, advances, deductions, and payment history.
- **Auto Mode**: Routine commands execute immediately; ambiguous matches trigger a candidate picker; destructive/sensitive actions (deactivation, salary payouts) ask confirmation first.

---

## Quick Start with Docker Compose (Recommended)

Runs PostgreSQL 16 (with persistent volume `vaanios_pgdata`), Node.js + Express backend, and Nginx frontend PWA without requiring any paid API keys:

```bash
cp .env.example .env
docker compose up --build
```

Then open **http://localhost:3000** in your browser.

To stop containers while keeping your PostgreSQL data volume:

```bash
docker compose down
```

---

## Local Development (Without Docker)

If `DATABASE_URL` is omitted or left unset, VaaniOS automatically runs embedded **PGlite** (real PostgreSQL WASM persisted to `./data/pglite`) and executes the exact same PostgreSQL migrations (`src/db/migrations/001_init.sql`) and seed data (`src/db/seed.ts`).

```bash
npm install
npm run dev
```

App listens on **http://localhost:3000**.

---

## Demo Account & Multi-Business Isolation

On startup, VaaniOS automatically opens the local Demo Workspace (`owner@vaanios.local` / `demo1234`) with two isolated businesses:
1. **Patel Dairy & Provisions** (Dairy shop with customers, aliases, products, historical deliveries, and staff)
2. **Shree Ganesh Kirana** (Grocery store with separate customers, products, and staff)

Tap the business name in the top bar (or left sidebar on desktop) to switch businesses, create a new isolated business, or register/sign in with another owner account.

---

## Sample Voice Commands to Test

- `"Naya customer khata banao Sureshbhai Patel."`
- `"Rameshbhai ko 2 litre Amul Gold de do."`
- `"Rameshbhai ne 500 rupaye de diye."`
- `"Rameshbhai ka November ka hisaab batao."`
- `"Kiran ko 1 litre Amul Gold de do."` *(Triggers ambiguity clarification between Kiran Shah and Kiran Desai)*
- `"Ramu kaka aaj chutti par hain."`
- `"Dinesh ki half day mark kar do."`
- `"Dinesh ko 2000 advance diya."`
- `"Rameshbhai ne 2 litre Amul Taaza aapo."` *(Gujarati reply)*

---

## Accessing VaaniOS from an Android Phone on the Same Wi-Fi

1. Start the app on your computer (`docker compose up --build` or `npm run dev`). Both bind to `0.0.0.0:3000`.
2. Find your computer's local Wi-Fi IP address:
   - **macOS**: `ipconfig getifaddr en0`
   - **Linux**: `hostname -I | awk '{print $1}'`
   - **Windows**: `ipconfig` (look for IPv4 Address under Wi-Fi adapter)
3. Ensure your phone and computer are on the same Wi-Fi network and port `3000` is allowed through the local firewall.
4. On your Android phone, open **Chrome** and visit `http://<YOUR_COMPUTER_IP>:3000` (for example `http://192.168.1.42:3000`).
5. **Voice Typing on Android**: Tap the command box and use the **Gboard microphone** or **Wispr Flow** keyboard dictation directly—then tap **Send**.
6. **Installing as a Home-Screen PWA over Wi-Fi**:
   - Tap Chrome's **⋮ menu -> Add to Home screen / Install app**, or
   - For full Chromium `beforeinstallprompt` + service worker over HTTP LAN IP, you can forward `localhost:3000` over USB (`adb reverse tcp:3000 tcp:3000`) and open `http://localhost:3000` on Android, or mark `http://<YOUR_COMPUTER_IP>:3000` in `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
