import { useEffect, useRef } from 'react';
import { usePathname } from 'expo-router';
import { posthog } from '../services/posthog';

/**
 * One `$screen` per route the user lands on, so PostHog can answer "where do
 * they stop using the app": the last screen before a person goes quiet, and
 * which tabs anyone opens at all.
 *
 * Mounted in the tab layout, which stays up under every modal (paywall, chat,
 * scanners, cronograma day), so those routes are caught too. The onboarding
 * has its own step events and is not covered here.
 */
export function useScreenTracking() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname === last.current) return;
    last.current = pathname;
    // Dynamic segments (product/123, cronograma/2026-11-10) collapse to one
    // name per screen type.
    const name = pathname
      .replace(/\/\d{4}-\d{2}-\d{2}(?=\/|$)/g, '/[date]')
      .replace(/\/\d+(?=\/|$)/g, '/[id]');
    posthog.screen(name === '/' ? '/home' : name);
  }, [pathname]);
}
