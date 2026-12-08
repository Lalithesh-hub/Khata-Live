import { useEffect, useRef } from 'react';

const LAST_SEEN_KEY = 'khata_last_seen_at';

/** Away this long: reload all shop data (and the session) from the server. */
const DATA_STALE_MS = 30 * 60 * 1000;
/** Away this long: also fetch the newest app version and clear old cached files. */
const APP_STALE_MS = 6 * 60 * 60 * 1000;

function readLastSeen(): number {
  try {
    return Number(window.localStorage.getItem(LAST_SEEN_KEY) || 0);
  } catch {
    return 0;
  }
}

function writeLastSeen(): void {
  try {
    window.localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
  } catch {
    /* storage unavailable */
  }
}

/** Removes cached files that are not part of the app's own precache (fonts etc.). */
async function clearStaleRuntimeCaches(): Promise<void> {
  if (!('caches' in window)) return;
  const keys = await window.caches.keys();
  await Promise.all(
    keys.filter((key) => !key.includes('precache')).map((key) => window.caches.delete(key)),
  );
}

/** Returns true when a newer service worker (new app version) was found. */
async function checkForNewAppVersion(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return false;
  await registration.update();
  return Boolean(registration.installing || registration.waiting);
}

/**
 * When the app is opened (or brought back) after a long break, throw away the
 * stale screen state and load fresh data. Server data is never deleted, and
 * unsynced offline entries stay in localStorage until they upload.
 */
export function useResumeRefresh(options: {
  enabled: boolean;
  refreshData: () => Promise<void>;
}): void {
  const { enabled, refreshData } = options;
  const refreshRef = useRef(refreshData);
  const busyRef = useRef(false);

  useEffect(() => {
    refreshRef.current = refreshData;
  }, [refreshData]);

  useEffect(() => {
    if (!enabled) return undefined;

    const handleResume = async (coldStart: boolean) => {
      if (busyRef.current) return;
      const lastSeen = readLastSeen();
      const away = lastSeen ? Date.now() - lastSeen : 0;
      writeLastSeen();
      if (away < DATA_STALE_MS) return;

      busyRef.current = true;
      try {
        if (away >= APP_STALE_MS) {
          const hasNewVersion = await checkForNewAppVersion().catch(() => false);
          await clearStaleRuntimeCaches().catch(() => undefined);
          if (hasNewVersion) {
            // Let the new version take over, then reload so no old code keeps running.
            await new Promise<void>((resolve) => {
              navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
                once: true,
              });
              window.setTimeout(resolve, 5000);
            });
            window.location.reload();
            return;
          }
        }
        // A cold start has just loaded fresh data, so only refetch on resume.
        if (!coldStart) await refreshRef.current();
      } finally {
        busyRef.current = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') writeLastSeen();
      else void handleResume(false);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void handleResume(false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', writeLastSeen);
    // Keeps the timestamp fresh while the app is open, in case the phone kills it.
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') writeLastSeen();
    }, 60_000);

    void handleResume(true);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pagehide', writeLastSeen);
      window.clearInterval(heartbeat);
    };
  }, [enabled]);
}
