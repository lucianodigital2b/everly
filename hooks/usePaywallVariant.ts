import { useEffect, useRef, useState } from 'react';
import { useFeatureFlag, usePostHog } from 'posthog-react-native';

export type PaywallVariant = 'control' | 'sunset';

/**
 * A/B test variant for the paywall. Returns null while the flag is loading,
 * then resolves to 'control' or 'sunset'. The first non-null value wins, so
 * a flag that arrives after the 1500 ms fallback will not override 'control'.
 */
export function usePaywallVariant(): PaywallVariant | null {
  const flag = useFeatureFlag('paywall-variant');
  const posthog = usePostHog();
  const [variant, setVariant] = useState<PaywallVariant | null>(null);
  const registeredRef = useRef(false);

  useEffect(() => {
    if (variant !== null && !registeredRef.current) {
      registeredRef.current = true;
      posthog?.register({ paywall_variant: variant });
    }
  }, [variant, posthog]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setVariant(prev => (prev === null ? 'control' : prev));
    }, 1500);
    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (flag !== undefined && flag !== null) {
      setVariant(prev => prev ?? (flag === 'sunset' ? 'sunset' : 'control'));
    } else if (flag === null) {
      setVariant(prev => prev ?? 'control');
    }
  }, [flag]);

  return variant;
}
