# Rules for the coding agent (AdGuard UZ)
- The full spec is docs/MASTER_PROMPT.md. Re-read the relevant section before each task.
- The step-by-step plan and manual checks are in docs/BUILD_GUIDE.md.
- Law texts are in law_sources/ (Uzbek text is the authority). Article numbers: law_sources/ARTICLE_MAP.md. Never invent article numbers or law text.
- AI never clears ads and never proposes fines; only the Head (or a delegated Deputy) gives final clearance.
- Never put API keys in code or commit .env. Use .env only.
- Gemini model: gemini-3.5-flash-lite via @google/genai. No model training, no OCR libraries, no vector DB.
- Do ONE build step at a time. After each step: run the app, run tests, list what changed, what works, and what I should test manually. Do not start the next step until I say so.
- Windows machine: use cross-platform npm scripts (no bash-only commands); time zone for all time rules is Asia/Tashkent.
- Don't refactor working code unless asked.
