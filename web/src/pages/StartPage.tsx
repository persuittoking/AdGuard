import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, QrCode, Upload, ShieldCheck } from 'lucide-react';
import { BrandBackground } from '../components/BrandBackground';
import { useIsDark } from '../lib/theme';

/** Landing page: logo hero + two entry points. Works in dark and light theme. */
export function StartPage() {
  const dark = useIsDark();

  const root = dark ? 'bg-[#070F1D] text-white' : 'bg-[#F4F7FB] text-slate-900';
  const sub = dark ? 'text-slate-300' : 'text-slate-600';
  const muted = dark ? 'text-slate-500' : 'text-slate-500';
  const card = dark
    ? 'border-white/10 bg-white/[0.04] hover:border-sky-400/50 hover:bg-white/[0.07] hover:shadow-[0_0_40px_-10px_rgba(56,189,248,0.45)]'
    : 'border-[#d7dfeb] bg-[rgba(255,255,255,0.85)] hover:border-blue-400 hover:shadow-[0_10px_40px_-15px_rgba(37,99,235,0.45)]';
  const iconBox = dark ? 'border-sky-400/30 bg-sky-400/10 text-sky-300' : 'border-blue-200 bg-blue-50 text-blue-700';
  const link = dark ? 'text-sky-300' : 'text-blue-700';
  const cardText = dark ? 'text-slate-400' : 'text-slate-600';

  return (
    <div className={`relative min-h-[calc(100vh-56px)] overflow-hidden transition-colors duration-300 ${root}`}>
      <BrandBackground />

      {/* hero */}
      <section className="relative">
        {dark ? (
          <div className="relative max-w-4xl mx-auto">
            <img
              src="/hero.jpg"
              alt="AdGuard UZ"
              className="w-full h-auto block"
              style={{
                maskImage: 'radial-gradient(ellipse 62% 72% at 50% 46%, black 55%, transparent 100%)',
                WebkitMaskImage: 'radial-gradient(ellipse 62% 72% at 50% 46%, black 55%, transparent 100%)',
              }}
            />
          </div>
        ) : (
          <div className="relative max-w-4xl mx-auto pt-14 pb-6 flex flex-col items-center">
            <img src="/logo-mark.png" alt="AdGuard UZ" className="w-40 h-40 rounded-[28px] shadow-[0_20px_60px_-20px_rgba(15,43,91,0.6)]" />
            <div className="mt-6 text-4xl sm:text-5xl font-bold tracking-[0.16em] text-[#0F2B5B]">ADGUARD UZ</div>
            <div className="mt-2 text-xs sm:text-sm font-semibold tracking-[0.3em] text-slate-500">REKLAMA NAZORATI TIZIMI</div>
          </div>
        )}
        <p className={`relative max-w-2xl mx-auto px-4 pb-10 ${dark ? '-mt-2' : 'mt-2'} text-center text-sm sm:text-base ${sub}`}>
          Reklamani joylashtirishdan oldin «Reklama to‘g‘risida»gi Qonun (O‘RQ-776) bo‘yicha tekshirish va efirdagi reklamalar monitoringi
        </p>
      </section>

      {/* entries */}
      <section className="relative max-w-5xl mx-auto px-4 pb-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            { to: '/agency', icon: <Upload className="w-5 h-5" />, title: 'Reklama beruvchilar', text: 'Reklamani oldindan tekshirish uchun ariza yuborish' },
            { to: '/official', icon: <ShieldCheck className="w-5 h-5" />, title: 'Mas’ul xodimlar', text: 'Arizalarni ko‘rib chiqish, efir monitoringi va yakuniy qaror' },
          ].map((c) => (
            <Link key={c.to} to={c.to} className={`group relative rounded-xl border backdrop-blur-sm p-6 transition-all ${card}`}>
              <div className="flex items-center gap-3">
                <span className={`w-10 h-10 rounded-lg border flex items-center justify-center ${iconBox}`}>{c.icon}</span>
                <h2 className="text-lg font-semibold tracking-wide">{c.title}</h2>
              </div>
              <p className={`mt-3 text-sm ${cardText}`}>{c.text}</p>
              <span className={`mt-5 inline-flex items-center gap-1.5 text-sm font-medium group-hover:gap-2.5 transition-all ${link}`}>
                Kirish <ArrowRight className="w-4 h-4" />
              </span>
            </Link>
          ))}
        </div>

        <div className={`mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs ${muted}`}>
          <span>Sun’iy intellekt yordamida tekshiruv</span>
          <span className="hidden sm:inline">·</span>
          <span>Uch bosqichli rasmiy ko‘rib chiqish</span>
          <span className="hidden sm:inline">·</span>
          <span>QR-ruxsatnoma</span>
        </div>
        <div className="mt-6 text-center">
          <Link to="/verify" className={`inline-flex items-center gap-2 text-sm ${muted} ${dark ? 'hover:text-sky-300' : 'hover:text-blue-700'}`}>
            <QrCode className="w-4 h-4" /> Reklamani QR orqali tekshirish
          </Link>
        </div>
      </section>
    </div>
  );
}
