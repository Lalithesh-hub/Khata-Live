import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { enablePush, isPushSupported } from '../lib/push.ts';

const DISMISSED_KEY = 'khata_push_prompt_dismissed_at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

const COPY = {
  en: {
    title: 'Get alerts on this phone',
    body: 'Credit approvals and low-stock alerts, even when the app is closed.',
    enable: 'Turn on',
    later: 'Not now',
    unavailable: 'Alerts are not set up on the server yet.',
    done: 'Alerts are on.',
  },
  ta: {
    title: 'இந்த போனில் அறிவிப்புகளைப் பெறுங்கள்',
    body: 'ஆப் மூடியிருந்தாலும் கடன் ஒப்புதல் மற்றும் குறைந்த இருப்பு எச்சரிக்கைகள் வரும்.',
    enable: 'இயக்கு',
    later: 'பிறகு',
    unavailable: 'சர்வரில் அறிவிப்புகள் இன்னும் அமைக்கப்படவில்லை.',
    done: 'அறிவிப்புகள் இயக்கப்பட்டன.',
  },
} as const;

function snooze(): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
  } catch {
    /* storage unavailable */
  }
}

export default function NotificationPrompt({ locale }: { locale: string }) {
  const text = locale === 'ta' ? COPY.ta : COPY.en;
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isPushSupported() || Notification.permission !== 'default') return undefined;
    // Phones and small tablets only (below the desktop sidebar breakpoint).
    if (!window.matchMedia('(max-width: 1023px)').matches) return undefined;
    try {
      const dismissedAt = Number(window.localStorage.getItem(DISMISSED_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < SNOOZE_MS) return undefined;
    } catch {
      /* storage unavailable */
    }
    const timer = window.setTimeout(() => setVisible(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  const handleEnable = async () => {
    setBusy(true);
    try {
      const result = await enablePush();
      if (result === 'granted') {
        setMessage(text.done);
        window.setTimeout(() => setVisible(false), 2000);
      } else if (result === 'unavailable') {
        setMessage(text.unavailable);
      } else {
        snooze();
        setVisible(false);
      }
    } catch {
      setMessage(text.unavailable);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label={text.title}
      className="fixed inset-x-3 bottom-20 z-50 rounded-2xl border border-teal-200 bg-white p-4 shadow-xl sm:left-auto sm:right-4 sm:w-96 dark:border-teal-900 dark:bg-slate-900"
    >
      <button
        type="button"
        onClick={() => {
          snooze();
          setVisible(false);
        }}
        aria-label={text.later}
        className="absolute right-2 top-2 rounded-full p-1.5 text-slate-400 hover:text-slate-600"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-6">
        <div className="mt-0.5 rounded-xl bg-teal-50 p-2 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
          <Bell className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{text.title}</p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{message ?? text.body}</p>
        </div>
      </div>
      {!message && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleEnable}
            className="min-h-[40px] flex-1 rounded-lg bg-teal-600 px-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {text.enable}
          </button>
          <button
            type="button"
            onClick={() => {
              snooze();
              setVisible(false);
            }}
            className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
          >
            {text.later}
          </button>
        </div>
      )}
    </div>
  );
}
