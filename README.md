# AdGuard UZ — Advertising Pre-Clearance & Live Monitoring Demo

AdGuard UZ is a working hackathon prototype for Uzbekistan's **Competition Committee (Raqobatni rivojlantirish qo‘mitasi)**. Advertising agencies submit banners, social posts, videos, or audio **before publication**; Gemini (`gemini-3.5-flash-lite`) performs an advisory section-by-section legal pre-screen against Uzbekistan's Law "On Advertising" (`OʻRQ-776`), followed by a strict **3-level official review** (`Inspector → Senior Inspector → Head / delegated Deputy`), hash-bound QR clearance certificates (`/verify`), a **Failed Ads Registry**, and a **Live Monitor** for TV/radio airing logs, online posts, and outdoor billboards.

> **Core Principle:** AI is strictly advisory — it never clears ads and never proposes fines. Only the Head of Advertising Monitoring (or a delegated Deputy Head) grants final clearance.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Web App (React + Vite + Tailwind + i18next UZ/EN)"]
      A1[Agency Portal\nSubmit & 3-Yr History]
      O1[Officials Portal\nQueue, Checklist, Failed Registry,\nLive Monitor, Head Dashboard]
      P1[Public /verify\nQR & File SHA-256]
      AD[Admin\nRules, Law & /admin/eval]
    end

    subgraph Server["API Server (Node 20 + Express + TypeScript + Prisma SQLite)"]
      AUTH[Auth / RBAC / Tenant 404\nAppend-Only AuditLog]
      WF[Strict State Machine\nL1 -> L2 -> Head + Delegation\nCertificate + QR]
      AI[AI Pipeline\nMockProvider | GeminiProvider\n2-Pass + Citation Guard + Post-Processor]
      LM[Live Monitor Engine\nAsia/Tashkent Time & Airtime Rules\nClearance Matcher]
      DB[(SQLite via Prisma)]
      LAW[(law_sources/\nreklama_togrisida_uz.txt)]
    end

    GAPI[Google Gemini API\ngemini-3.5-flash-lite]

    Client -- "/api proxy (httpOnly cookies)" --> Server
    AI --> LAW
    AI -- "AI_PROVIDER=gemini" --> GAPI
    AUTH & WF & AI & LM --> DB
```

---

## Quick Start (Fresh Clone)

**Requirements:** Node.js 20+ (tested on Node 24 / Windows PowerShell).

```bash
# 1. Install all workspace dependencies
npm install

# 2. Configure environment (copy template; keep AI_PROVIDER=mock for offline demo,
#    or set AI_PROVIDER=gemini + your GEMINI_API_KEY for real Gemini checks)
copy .env.example .env

# 3. Generate Prisma client, push SQLite schema, generate synthetic demo_ads, and seed data
npm run db:generate
npm run db:push
npm run demo:ads
npm run seed

# 4. Run backend (port 4000) and frontend (port 5173) together
npm run dev
```

Open **http://localhost:5173** in Chrome.

### Useful Commands
| Command | Purpose |
|---|---|
| `npm run dev` | Start `/server` (`:4000`) and `/web` (`:5173`) together |
| `npm run seed` | Load 53 official law articles, 19 rules, 3 agencies, 9 users, 20 3-year submissions, 2 certificates, and 3-channel × 7-day Live Monitor logs |
| `npm run demo:ads` | Regenerate the 11 synthetic PNGs + `04_no_label_post.txt` + `labels.csv` in `demo_ads/` |
| `npm test` | Run all Vitest integration & unit tests |
| `npm run build` | Type-check and build both `/server` and `/web` |

---

## Demo Accounts (Password: `demo1234`)

All demo accounts are also listed as one-click buttons on the `/login` page:

| Role | Email | Scope |
|---|---|---|
| `agency_user` | `agency@mediapro.uz` | Media Pro (Submit & 3-yr history) |
| `agency_admin` | `admin@mediapro.uz` | Media Pro Admin |
| `agency_user` | `agency@reklamaplus.uz` | Reklama Plus (Repeat-violator agency) |
| `agency_user` | `agency@brightads.uz` | Bright Ads |
| `inspector` (L1) | `inspector@committee.uz` | Monitoring Queue L1, Failed Registry, Live Monitor |
| `senior_inspector` (L2) | `senior@committee.uz` | Monitoring Queue L2, Failed Registry, Live Monitor |
| `head` (L3) | `head@committee.uz` | Final Clearance, Delegation, Dashboard, `/admin/eval` |
| `deputy_head` (L3) | `deputy@committee.uz` | Final Clearance (only when Head delegates) |
| `system_admin` | `sysadmin@committee.uz` | Rules & Law Editor, `/admin/eval` (cannot review ads) |

Seeded Certificates for `/verify`:
- **Valid:** `AG-UZ-2026-000001` (Choyxona Gold — `CLEARED`)
- **Void (hash mismatch):** `AG-UZ-2026-000002` (EduHub UZ — `CERT_VOID`)

---

## 3-Minute Demo Script
1. **(20 s) Hard-rule pre-check fail:** Sign in as `agency@mediapro.uz` → upload `demo_ads/02_gambling.png` (or title `"fail test"` in mock mode) → shows `AI_FAILED` with bounding box, verbatim Art. 46 quote, how-to-fix, and automatically appears in the officials' **Failed Ads Registry**.
2. **(20 s) Clean submission:** Upload `demo_ads/01_clean_food.png` → shows *"Eligible for official review"* and enters L1 Inspector queue.
3. **(60 s) Three-level approval & certificate:** Sign in as `inspector@committee.uz` (show Forward disabled until checklist ticked and amber notes entered) → Forward → `senior@committee.uz` → Forward → `head@committee.uz` (show one-glance summary + delegation panel) → **Final Clearance** → QR certificate issued.
4. **(20 s) Public `/verify`:** Open `/verify?c=AG-UZ-2026-000001` → *"Cleared ✔"*. Upload the exact file → match; upload any edited file → *"No matching clearance ✖"*.
5. **(40 s) Live Monitor:** Sign in as `inspector@committee.uz` → **Live Monitor** → show 24h heatmap flagging 18:30 energy drink (Art. 37), 21:00 beer (Art. 39), >20% ad hour (Art. 27), 0% beer as `NEEDS_HUMAN_ATTENTION`, and Banking Ads without QR; click **Confirm Violation** → enters Failed Ads Registry with `source = LIVE`.
6. **(20 s) Honest Evaluation & Prompt Injection:** Open `/admin/eval` as `head@committee.uz` or `sysadmin@committee.uz` to show accuracy, latency, cost per ad, and prompt-injection rejection (`08_injection.png`).

---

## Known Limits (Hackathon Demo)
- Uses SQLite and local disk uploads (`server/uploads/`).
- Uses Google Gemini API (`gemini-3.5-flash-lite`) when `AI_PROVIDER=gemini`; production requires an on-premise model (see in-app `/roadmap`).
- Video & audio analysis via Gemini Files API is marked **beta** (≤ 60 s clips).
- Broadcast/online/outdoor Live Monitor uses uploaded CSV/JSON logs and inspector-submitted posts/photos rather than live crawlers or stream capture.
- See [DECISIONS.md](./DECISIONS.md) for full technical defaults.
