import React from 'react';
import { Map, KeyRound, Server, Languages, Radar, Webhook, Archive, Film } from 'lucide-react';

const ROADMAP_ITEMS = [
  {
    icon: KeyRound,
    title: 'Yakuniy tasdiq uchun E-IMZO raqamli imzosi',
    phase: 'Phase 2 — Production Legal Binding',
    description:
      'Replace demo password-authenticated Head/Deputy sign-off with qualified Uzbek E-IMZO PKI signatures on every clearance certificate and delegation record.',
  },
  {
    icon: Server,
    title: 'Mahalliy serverdagi AI model',
    phase: 'Phase 2 — Data Sovereignty',
    description:
      'Swap the demo Gemini API adapter behind the AIProvider interface for a government-hosted on-premise multimodal LLM so confidential pre-launch campaigns never leave Uzbekistan.',
  },
  {
    icon: Languages,
    title: 'Rus tili va iste’molchilar huquqlari qonuni',
    phase: 'Phase 2 — Multi-Law & Multilingual',
    description:
      'Add full Russian interface translations alongside Uzbek Latin & English, and drop the official Consumer Protection Law text into law_sources/ via the generic law loader.',
  },
  {
    icon: Radar,
    title: 'Ijtimoiy tarmoq va TV/radio efirini avtomatik kuzatish',
    phase: 'Phase 3 — Continuous Live Monitoring',
    description:
      'Replace uploaded airing CSVs and manual screenshots with automated Telegram/Instagram channel monitors and real-time TV/radio broadcast stream ingestion with audio/video fingerprinting.',
  },
  {
    icon: Webhook,
    title: 'Reklama platformalari uchun tekshiruv API',
    phase: 'Phase 3 — Ecosystem Integration',
    description:
      'Provide a high-throughput REST/webhook API for Uzbek media networks, billboard operators, and ad platforms to automatically verify certificate QR/SHA-256 hashes before publishing.',
  },
  {
    icon: Archive,
    title: '3 yillik arxiv va PostgreSQL',
    phase: 'Phase 3 — Operations & Scale',
    description:
      'Migrate SQLite Prisma datastore to PostgreSQL + S3-compatible object storage with scheduled retention archiving jobs after the 3-year mandatory retention window.',
  },
  {
    icon: Film,
    title: 'Video va audioni to‘liq tahlil qilish',
    phase: 'Beta in Demo → Hardened in Phase 2',
    description:
      'Currently supported in beta via Gemini Files API (≤60s) with clickable evidence timestamps; production will add broadcast-length streams, frame-exact QR decoding, and spoken-duration ratios.',
  },
];

export function RoadmapPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F2B5B] flex items-center gap-2">
          <Map className="w-6 h-6" /> Rivojlanish rejasi
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          AdGuard UZ is a working hackathon prototype demonstrating the complete pre-clearance and live monitoring architecture. The items below represent the planned production rollout.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ROADMAP_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0F2B5B] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {item.phase}
                </span>
              </div>
              <h2 className="text-base font-bold text-[#0F2B5B]">{item.title}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
