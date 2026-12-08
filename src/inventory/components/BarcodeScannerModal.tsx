import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, X } from 'lucide-react';
import { InvLanguage } from '../types';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  lang: InvLanguage;
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  lang,
  onDetected,
  onClose,
}) => {
  const regionId = useId().replace(/:/g, '_');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const html5Qr = new Html5Qrcode(`qr-reader-${regionId}`);
    scannerRef.current = html5Qr;
    setCameraError(null);

    void html5Qr
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 260, height: 140 } },
        (decodedText) => {
          if (cancelled) return;
          const clean = decodedText.trim().toUpperCase();
          if (clean) {
            onDetected(clean);
          }
        },
        () => {
          // ignore per-frame miss
        }
      )
      .then(() => {
        if (!cancelled) setCameraActive(true);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setCameraError(
          lang === 'en'
            ? `Camera unavailable (${msg}). Enter barcode manually or use USB scanner.`
            : `تعذر تشغيل الكاميرا (${msg}). يمكنك إدخال الباركود يدوياً أو استخدام ماسح USB.`
        );
      });

    return () => {
      cancelled = true;
      setCameraActive(false);
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        try {
          if (instance.isScanning) {
            void instance.stop().then(() => instance.clear()).catch(() => {});
          } else {
            instance.clear();
          }
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [isOpen, lang, onDetected, regionId]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim().toUpperCase();
    if (!clean) return;
    onDetected(clean);
    setManualCode('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Barcode Scanner' : 'ماسح الباركود'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-[#15232f] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Camera className="w-5 h-5" />
            <span>{lang === 'en' ? 'Scan Code 128 Barcode' : 'مسح باركود Code 128 بالكاميرا'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg bg-white/20 hover:bg-white/30 grid place-items-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div
            id={`qr-reader-${regionId}`}
            className="w-full min-h-[200px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-700 grid place-items-center text-xs text-slate-300"
          >
            {!cameraActive && !cameraError && (
              <span>{lang === 'en' ? 'Starting camera...' : 'جاري تشغيل الكاميرا...'}</span>
            )}
          </div>

          {cameraError && (
            <p className="text-xs rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 px-3 py-2">
              {cameraError}
            </p>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5 text-[#c9a24b]" />
              <span>
                {lang === 'en' ? 'Or enter / USB scan barcode' : 'أو أدخل / امسح الباركود يدوياً'}
              </span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="MO00000001"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm font-mono-num focus:outline-none focus:border-[#c9a24b]"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'en' ? 'Apply' : 'تطبيق'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
