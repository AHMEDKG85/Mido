import React, { useEffect, useState } from 'react';
import { Glasses, Moon, Search, ShoppingBag, Sun } from 'lucide-react';
import { CustomerTrackView } from './CustomerTrackView';
import {
  isEditorPreviewHost,
  parsePublicTrackingTarget,
  parseUserTrackingInput,
  PublicTrackingTarget,
} from '../utils/appRoutes';

function readInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('mido_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

function readCurrentTarget(): PublicTrackingTarget {
  if (typeof window === 'undefined') {
    return { mode: 'customer', token: null, hasExplicitToken: false };
  }
  return parsePublicTrackingTarget({
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
  });
}

function hasPartialTrackingHash(): boolean {
  if (typeof window === 'undefined') return false;
  const raw = String(window.location.hash || '').replace(/^#/, '').trim();
  if (!raw) return false;
  return raw === 'track' || raw === 'rtrack' || raw.startsWith('track-') || raw.startsWith('rtrack-');
}

export const PublicTrackingPortal: React.FC = () => {
  const [theme, setTheme] = useState<'light' | 'dark'>(readInitialTheme);
  const [target, setTarget] = useState<PublicTrackingTarget>(readCurrentTarget);
  const [lookupValue, setLookupValue] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(() =>
    hasPartialTrackingHash() && !readCurrentTarget().token
      ? 'رمز المتابعة في الرابط غير مكتمل. يرجى لصق الرابط الكامل أو إدخال رمز المتابعة.'
      : null
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('mido_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const syncFromLocation = () => {
      const next = readCurrentTarget();
      setTarget(next);
      if (!next.token && hasPartialTrackingHash()) {
        setLookupError('رمز المتابعة في الرابط غير مكتمل. يرجى لصق الرابط الكامل أو إدخال رمز المتابعة.');
      } else {
        setLookupError(null);
      }
    };
    window.addEventListener('hashchange', syncFromLocation);
    window.addEventListener('popstate', syncFromLocation);
    return () => {
      window.removeEventListener('hashchange', syncFromLocation);
      window.removeEventListener('popstate', syncFromLocation);
    };
  }, []);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseUserTrackingInput(lookupValue);
    if (!parsed?.token) {
      setLookupError('يرجى إدخال رمز متابعة صحيح (8 أحرف على الأقل) أو لصق رابط المتابعة الكامل.');
      return;
    }
    setLookupError(null);
    const nextHash = parsed.mode === 'repair' ? `#rtrack-${parsed.token}` : `#track-${parsed.token}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setTarget(parsed);
  };

  const handleRetryLookup = () => {
    setLookupError(null);
    setLookupValue('');
    if (window.location.hash) {
      window.history.replaceState(null, '', '/tracking');
    }
    setTarget({ mode: 'customer', token: null, hasExplicitToken: false });
  };

  if (target.token) {
    return (
      <CustomerTrackView
        token={target.token}
        mode={target.mode}
        allowAdminBack={false}
        onRetryLookup={handleRetryLookup}
      />
    );
  }

  const showEditorShortcut =
    typeof window !== 'undefined' && isEditorPreviewHost(window.location.hostname);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#f3f9fd] dark:bg-[#0d1722] text-[#1d2733] dark:text-[#eef3f8]">
      <main className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15232f] p-6 sm:p-7 shadow-sm space-y-5 text-center">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold tracking-wide text-[#a8832f] dark:text-[#e8cf8b]">
            Mido Optics · متابعة الطلبات
          </span>
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن'}
            className="min-h-[38px] w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#1b3042] grid place-items-center cursor-pointer hover:border-[#c9a24b]"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#e8cf8b]" />
            ) : (
              <Moon className="w-4 h-4 text-[#8f6c1e]" />
            )}
          </button>
        </div>

        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#e8cf8b] via-[#c9a24b] to-[#a8832f] text-white grid place-items-center mx-auto shadow-sm">
          <Glasses className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <h1 className="text-lg sm:text-xl font-extrabold">متابعة حالة النظارة والطلبات</h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            افتح رابط المتابعة المُرسل لك عبر الواتساب أو الفاتورة، أو أدخل رمز المتابعة الخاص بطلبك هنا.
          </p>
        </div>

        <form onSubmit={handleLookupSubmit} className="space-y-3 text-right">
          <div className="space-y-1.5">
            <label
              htmlFor="public-tracking-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              رمز المتابعة أو رابط الطلب
            </label>
            <input
              id="public-tracking-input"
              type="text"
              dir="ltr"
              value={lookupValue}
              onChange={(e) => {
                setLookupValue(e.target.value);
                if (lookupError) setLookupError(null);
              }}
              placeholder="مثال: ax2reya57t أو #track-ax2reya57t"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#0d1722] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-sm font-mono-num focus:outline-none focus:border-[#c9a24b]"
            />
          </div>

          {lookupError && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              {lookupError}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] hover:from-[#e3c26e] hover:to-[#977427] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>عرض حالة الطلب</span>
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
          <a
            href="/shop"
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#1b3042] text-slate-700 dark:text-slate-200 hover:border-[#c9a24b] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <ShoppingBag className="w-4 h-4 text-[#a8832f] dark:text-[#e8cf8b]" />
            <span>تصفح المتجر الإلكتروني</span>
          </a>

          {showEditorShortcut && (
            <a
              href="/admin"
              className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 hover:text-[#a8832f] dark:hover:text-[#e8cf8b] py-1"
            >
              معاينة المطور: فتح برنامج إدارة المحل (/admin)
            </a>
          )}
        </div>
      </main>
    </div>
  );
};
