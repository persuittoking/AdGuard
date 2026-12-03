# AdGuard UZ — Architecture & Design Decisions (`DECISIONS.md`)

This file records every technical default, scope decision, and assumption made while building the AdGuard UZ hackathon demo.

## 1. Legal Authority & Rule Decisions
- **Single Law Loaded for Demo:** Only Uzbekistan's Law "On Advertising" (`OʻRQ-776`, 07.06.2022, consolidated to `OʻRQ-1187`, 10.11.2026) is loaded from `law_sources/reklama_togrisida_uz.txt`. The law loader (`server/src/services/lawLoader.ts`) is generic and automatically parses any additional UTF-8 `.txt` law files placed in `law_sources/`. No rules reference the consumer-protection law yet.
- **Uzbek Text as Legal Authority:** Because the Russian file is current only to 12.03.2025, Gemini is instructed to quote verbatim **only from the Uzbek text**, and the automated citation guard verifies quotes strictly against `reklama_togrisida_uz.txt` (after normalizing whitespace, quotes, and Uzbek apostrophe variants `ʻ ʼ ‘ ’ '`). Russian text is stored for display-only reference.
- **No Fines / Sanctions by AI:** Articles 47 and 49 (financial sanctions) are explicitly excluded from the AI law context and post-processing strips them if ever emitted. AI never clears ads and never proposes fines.
- **Warning & Disclosure Area Thresholds:** Article 39's **10% minimum warning area/time** for beer/wine (`R-WARN-ALCOHOL-01`) and Article 44's **10% minimum phonogram-use disclosure area** on outdoor concert ads (`R-CONCERT-02`) are treated as verified (`min_warning_area_ratio: 0.10`) and enforced deterministically from `box_2d`. For energy drinks (Art. 37), medicines (Art. 34), and supplements/BAD (Art. 35), the law mandates a warning without specifying a fixed percentage; therefore the system checks presence and legibility only, with no unverified-threshold banner.
- **0% / Non-Alcoholic Beer Rule:** Because `OʻRQ-776` has no explicit clause governing alcohol-free beer variants under beer brands, `live_rules.yaml` flags them as `NEEDS_HUMAN_ATTENTION` (never an automatic violation).
- **Effective-Date Versioning:** `live_rules.yaml` stores `effective_from` per rule, including the Art. 43 update effective `2027-02-11`, so the engine applies the rule active on the slot's airing date.

## 2. Workflow & Security Decisions
- **Auto-Transition on AI Pass:** When all applicable hard rules pass, the AI report displays *"Eligible for official review"* and the submission automatically transitions immediately to `L1_REVIEW` (with any judgement-rule `NEEDS_HUMAN_ATTENTION` items carried into the official's checklist).
- **AI Error Fallback:** On Gemini timeout, network error, or schema-validation failure, the runner retries once; if the retry also fails, the submission moves to `L1_REVIEW` with tag `AI_UNAVAILABLE` (never silently passes).
- **Low-Risk Shortcut Default:** Configurable via `LOW_RISK_SHORTCUT` in `.env`, defaulting to `false` so all eligible ads go through `L1 → L2 → HEAD`.
- **Prompt Injection Defense:** Both the Pass 1 extraction prompt and Pass 2 compliance prompt instruct Gemini to treat all ad content strictly as untrusted data. Additionally, deterministic post-processing raises a hard-FAIL system security finding (`R-SECURITY-INJECTION`, section `"System integrity (not a law article)"`, `articleNo: null`, `articleQuote: null`) and tags the submission `SECURITY_ALERT` so it never passes and appears in the officials' Failed Ads Registry.
- **LAN / Mobile QR Verification:** QR codes encode `${PUBLIC_BASE_URL}/verify?c=...` (configured in `.env`), Vite binds to `host: true`, and CORS accepts `PUBLIC_BASE_URL` and private LAN origins so a phone on the same Wi-Fi can scan certificates directly.
- **Auth & Sessions:** Email + bcrypt password authentication with DB-backed `httpOnly`, `sameSite: 'lax'` session cookies (`adguard_session`) and login rate limiting. Vite proxies `/api` and `/uploads` to `http://localhost:4000` so frontend and backend share one origin on Windows.
- **Tenant Isolation:** Agency users (`agency_user`, `agency_admin`) can only view/query their own `agencyId`; requesting any other agency's submission returns HTTP `404` (never `403` to avoid ID enumeration).
- **Audit Trail:** `AuditLog` is strictly append-only; no update or delete endpoints or helpers exist.

## 3. Data, Media & AI Stack Defaults
- **Database:** SQLite via Prisma 5 (`server/prisma/dev.db`) for zero-setup demo portability; schema is Postgres-ready.
- **File Validation:** Uploaded files are saved under random filenames in `server/uploads/` and validated by magic bytes (JPG, PNG, WEBP, MP4, MP3, WAV) and per-type size limits rather than trusting browser MIME headers.
- **Gemini Configuration:** Uses `@google/genai` with `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_THINKING_LEVEL=low` (`ThinkingLevel.LOW`), `temperature: 0.1`, `responseSchema`, and server-side `zod` re-validation. Images are sent inline (base64); video/audio (≤60s, beta) use the Gemini Files API with `PROCESSING → ACTIVE` polling and temporary file cleanup.
- **Time Zone:** All Live Monitor broadcast time windows (`07:00–22:00` energy drinks, `23:00–07:00` beer/wine) and hourly/daily aggregates are computed explicitly in `Asia/Tashkent` (`Intl.DateTimeFormat`) regardless of host OS timezone.
- **Synthetic Demo Ads:** Generated programmatically via `npm run demo:ads` (SVG → PNG using `sharp`) with made-up brands only; stored in `demo_ads/` alongside `demo_ads/labels.csv`.

## UI simplification (2026-12-02)
- Start page with two windows: Agency (submit + my ads, one page) and Officials (email/password login, one workspace).
- Officials sidebar by role: Review queue, Live now, Failed ads, Head panel (head/deputy only); system_admin sees only Settings (rules/law + AI eval).
- Live Monitor opens on "On air now" (GET /api/live/now). Demo rotation: every 15 min per channel, 2 × 60 s spots, staggered by channel, generated lazily around the current time and evaluated by the same live rules (Art. 37/39/43 etc.), so the demo always shows ads on air. Real deployments would ingest broadcaster logs or stream capture instead.
- Dark/light mode: Tailwind darkMode 'class', toggle in the header, saved in localStorage, default = system preference; dark.css re-maps existing light utility classes.
- Old URLs redirect to the new ones. Backup of the previous UI: _backup_before_ui/.

## Uzbek-only UI, channel rules, agency visuals (2026-12-02)
- The whole interface is Uzbek (Latin). Language switch removed; i18n fixed to `uz`. Rule sections/titles, live-rule titles/descriptions, checklist labels, server error messages and article labels ("37-modda") are Uzbek.
- On startup `normalizeStoredTextsToUzbek()` updates records saved earlier in English (live alerts, rule results, failed-registry summaries). Idempotent.
- New channel-specific pre-check rules from Law O‘RQ-776: TV/radio energy drinks only 22:00–07:00 (Art. 37), beer/wine only 23:00–07:00 (Art. 39), TV overlay ≤10% of screen at the bottom (Art. 27), minors-prohibited goods on children's channels (Art. 17), no energy drinks or beer/wine on outdoor advertising (Art. 37, 39), no ads on passenger voice-announcement networks (Art. 33), no indoor ads in state/education buildings (Art. 32). New channels: transport, indoor.
- Agency window: one page — visual submit card (type tiles, drag & drop, channel chips) + live result ring; company's own 3-year history with outcome donut, 12-month bars, most-broken articles, filter chips and ad cards. No monitoring tools for agencies.

## Deployment (Railway, 2026-12-03)
- One service: `npm run build` (prisma generate + server tsc + web vite build), `npm start` (prisma db push, then the server, which also serves web/dist).
- SQLite database and uploaded files live on a Railway volume: DATABASE_URL=file:/data/adguard.db, UPLOADS_DIR=/data/uploads.
- A fresh database is seeded with the demo data automatically on first start.

## 2026-12-03 — Two-level review, ad description, law side panel
- Review is now **Inspector (L1) → Head**. The senior inspector (L2) step is removed; old L2 cases move to the Head on startup and the senior account is switched off.
- The Head/Deputy register shows only applications the inspector approved (HEAD_REVIEW and the Head's own outcomes).
- Agency form: required "Advertisement description" (stored as `Submission.description`, shown to officials, passed to Gemini as unverified context).
- Agency form: right-hand panel with the full official text of O‘RQ-776 (searchable, public endpoint `GET /api/law-articles`).
- Deterministic gambling guard (art. 46) on everything Gemini extracts; Gemini is the default provider whenever GEMINI_API_KEY is set.

## 2026-12-03 — Deputy Head removed
- The Deputy Head role and Head→Deputy signing delegation are removed. Only the Head gives final clearance.
- On startup the deputy account is switched off and any active delegations are ended; the delegation panel is gone from the Head dashboard.
