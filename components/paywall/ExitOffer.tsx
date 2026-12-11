/**
 * Shown once when someone closes the soft paywall: the `premium_exit` annual
 * plan with its free trial. Since 11/12/2026 that is a discounted product
 * (com.get.everly.premium.annual.exit), shown with the main annual price struck
 * through and a "% off" badge; with the full-price product it shows neither.
 *
 * Price hierarchy (guideline 3.1.2(c)): the billed amount ("$19.99/year") is
 * the largest price on screen. The struck-through price, the badge and the
 * trial copy are smaller and lighter.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { X } from 'lucide-react-native';
import type { PurchasesPackage } from 'react-native-purchases';

import { Button } from '../Button';
import { colors as Colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { t, LOCALE_TAG } from '../../i18n';
import { TrialTimeline } from './TrialTimeline';
import { PaywallLinks } from './PaywallLinks';

type Props = {
  pkg: PurchasesPackage;
  /** The main annual plan: its price is shown struck through when the offer is cheaper. */
  fullPricePkg: PurchasesPackage | null;
  trialDays: number;
  busy: null | 'purchase' | 'restore';
  onStart: () => void;
  onClose: () => void;
  onRestore: () => void;
};

export function ExitOffer({
  pkg,
  fullPricePkg,
  trialDays,
  busy,
  onStart,
  onClose,
  onRestore,
}: Props) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const price = pkg.product.priceString;
  // Discount vs the main annual plan, only when both are in the same currency
  // and the offer is really cheaper (premium_exit may point at the full product).
  const fullPrice = fullPricePkg?.product;
  const discount =
    fullPrice &&
    fullPrice.currencyCode === pkg.product.currencyCode &&
    fullPrice.price > pkg.product.price
      ? Math.round((1 - pkg.product.price / fullPrice.price) * 100)
      : 0;

  const chargeDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() + trialDays);
    return new Intl.DateTimeFormat(LOCALE_TAG, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  })();

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(220)}
      style={styles.overlay}
    >
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('paywall.close')}
          style={styles.closeButton}
        >
          <X size={26} color={Colors.textPrimary} strokeWidth={1.5} />
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.title}>
          {discount > 0
            ? t('paywallExit.titleDiscount', { percent: discount })
            : t('paywallExit.title')}
        </Text>
        <Text style={styles.subtitle}>
          {t('paywallExit.subtitle', { count: trialDays, days: trialDays })}
        </Text>

        <View style={styles.priceBlock}>
          {discount > 0 && fullPrice ? (
            <View style={styles.discountRow}>
              <Text style={styles.fullPrice}>
                {t('paywallExit.pricePerYear', { price: fullPrice.priceString })}
              </Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {t('paywallExit.badge', { percent: discount })}
                </Text>
              </View>
            </View>
          ) : null}
          <Text style={styles.price}>
            {t('paywallExit.pricePerYear', { price })}
          </Text>
          <Text style={styles.priceNote}>
            {t('paywallExit.priceNote', { count: trialDays, days: trialDays, price })}
          </Text>
        </View>

        <TrialTimeline trialDays={trialDays} price={price} date={chargeDate} />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Button
          title={t('paywall.ctaStartTrial', { count: trialDays, days: trialDays })}
          onPress={onStart}
          isLoading={busy === 'purchase'}
          disabled={!!busy}
        />
        <PaywallLinks restoreLoading={busy === 'restore'} onRestore={onRestore} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 10,
    backgroundColor: Colors.backgroundPrimary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 24,
    paddingBottom: 8,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 20,
  },
  title: {
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h1,
    lineHeight: 36,
    color: Colors.textPrimary,
  },
  subtitle: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    lineHeight: 22,
    color: Colors.textSecondary,
  },
  priceBlock: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  discountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  // The old price: smaller and grey, so the billed amount stays the biggest.
  fullPrice: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: Colors.textTertiary,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },
  badge: {
    backgroundColor: Colors.accent,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.caption,
    color: Colors.textPrimary,
    letterSpacing: 0.4,
  },
  // The billed amount: the biggest price on this screen.
  price: {
    fontFamily: typography.fonts.extraBold,
    fontSize: 36,
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  priceNote: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption + 1,
    lineHeight: 18,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  footer: {
    backgroundColor: Colors.backgroundPrimary,
    paddingTop: 8,
    paddingHorizontal: 24,
    gap: 8,
  },
});
