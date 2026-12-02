import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogOut, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from './ThemeToggle';
import { BrandBackground } from './BrandBackground';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, health, logout } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {health?.lawIsMock && (
        <div className="no-print bg-red-700 text-white text-center text-xs sm:text-sm font-semibold py-1.5 px-4 flex items-center justify-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{t('mockLawBanner')}</span>
        </div>
      )}

      <header className="no-print text-white border-b border-white/10 bg-gradient-to-r from-[#070F1D] via-[#0D1B31] to-[#12284A] shadow-[0_1px_0_rgba(56,189,248,0.15)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14 gap-4">
            <Link to="/" className="flex items-center gap-2.5 shrink-0">
              <img src="/logo-mark.png" alt="AdGuard UZ" className="w-10 h-10 rounded-lg ring-1 ring-white/15 shadow-[0_0_18px_rgba(56,189,248,0.25)]" />
              <div>
                <div className="font-bold tracking-[0.18em] text-[15px] leading-tight">ADGUARD UZ</div>
                <div className="text-[11px] text-slate-300/80 leading-tight hidden sm:block tracking-wide">{t('appSubtitle')}</div>
              </div>
            </Link>

            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle />

              {user && (
                <div className="flex items-center gap-2.5 pl-2 border-l border-blue-800">
                  <div className="text-right hidden md:block">
                    <div className="text-xs font-semibold leading-tight">{user.name}</div>
                    <div className="text-[11px] text-blue-200 leading-tight">
                      {t(`roles.${user.role}`)}
                      {user.agencyName ? ` · ${user.agencyName}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title={t('logout')}
                    className="p-2 rounded-md text-blue-100 hover:bg-white/10 hover:text-white"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="relative flex-1 w-full">
        {/* subtle brand background on inner pages */}
        <BrandBackground intensity={0.45} />
        <div className="relative">{children}</div>
      </main>

      <footer className="no-print border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
        {t('committee')} · AI: <span className="font-mono">{health?.aiProvider ?? '...'}</span> (
        <span className="font-mono">{health?.geminiModel ?? '...'}</span>) ·{' '}
        <Link to="/verify" className="underline hover:text-slate-700">
          QR tekshirish
        </Link>
      </footer>
    </div>
  );
}
