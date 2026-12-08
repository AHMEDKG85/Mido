import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Glasses, LogIn, LogOut, Moon, Sun } from 'lucide-react';
import { signInWithGoogle, signOutUser } from '../lib/firebase';
import { InventoryShell } from './components/InventoryShell';
import { useInventoryStore } from './hooks/useInventoryStore';
import { getInvDict } from './i18n';

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('mido_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage error
  }
  return 'light';
}

export function InventoryApp() {
  const store = useInventoryStore('inventory_website');
  const lang = store.settings.language;
  const dict = getInvDict(lang);

  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('mido_theme', theme);
    } catch {
      // ignore storage error
    }
  }, [theme]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast(lang === 'en' ? 'Signed in and syncing...' : 'تم تسجيل الدخول وجاري المزامنة...');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in failed');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    showToast(lang === 'en' ? 'Signed out' : 'تم تسجيل الخروج');
  };

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen flex flex-col bg-[#f3f9fd] dark:bg-[#0d1722] text-[#1d2733] dark:text-[#eef3f8]"
    >
      {/* Standalone Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-[#101c28]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#e8cf8b] via-[#c9a24b] to-[#a8832f] text-white grid place-items-center shadow-sm shrink-0">
              <Glasses className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-base font-extrabold truncate">
                {dict.brandName}
                <span className="hidden sm:inline"> · {lang === 'en' ? 'Inventory' : 'المخزون'}</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {store.user?.email || (lang === 'en' ? 'Standalone Inventory Portal' : 'بوابة المخزون المستقلة')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href="/#inventory"
              aria-label={dict.backToOps}
              title={dict.backToOps}
              className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#c9a24b]"
            >
              <ArrowRight className="w-3.5 h-3.5 text-[#c9a24b]" />
              <span className="hidden sm:inline">{dict.backToOps}</span>
            </a>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle theme"
              className="min-h-[38px] w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] grid place-items-center cursor-pointer hover:border-[#c9a24b]"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#e8cf8b]" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            {store.user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{lang === 'en' ? 'Sign out' : 'خروج'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="min-h-[38px] px-2.5 sm:px-3.5 rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Google Sign-In' : 'دخول Google'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
        <InventoryShell store={store} mode="standalone" onToast={showToast} />
      </main>

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs sm:text-sm font-semibold shadow-lg text-center"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
