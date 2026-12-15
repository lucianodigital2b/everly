import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { StatusBar } from 'expo-status-bar';
import { type PurchasesPackage } from 'react-native-purchases';

import { Button } from '../Button';
import { PaywallPlans } from './PaywallPlans';
import { PaywallLinks } from './PaywallLinks';
import { colors as Colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { t, LOCALE_TAG } from '../../i18n';
import { PAYWALL_TESTIMONIALS, type PaywallTestimonial } from '../../constants/paywallTestimonials';

const SUNSET_IMAGE = require('../../assets/images/paywall-sunset.jpg');

type Props = {
  packages: PurchasesPackage[] | null;
  selectedId: string | null;
  onSelect: (pkg: PurchasesPackage) => void;
  ctaLabel: string;
  onPurchase: () => void;
  busy: null | 'purchase' | 'restore';
  onRestore: () => void;
  onClose: () => void;
  closeReady: boolean;
  loadFailed: boolean;
  retry: () => void;
  getTrialDays: (pkg: PurchasesPackage) => number | null;
  /** False on the hard paywall: no close button at all. */
  canClose: boolean;
};

export function PaywallSunset({
  packages,
  selectedId,
  onSelect,
  ctaLabel,
  onPurchase,
  busy,
  onRestore,
  onClose,
  closeReady,
  loadFailed,
  retry,
  getTrialDays,
  canClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const heroHeight = Math.round(height * 0.48);

  const isPortuguese = LOCALE_TAG.toLowerCase().startsWith('pt');
  const testimonials = PAYWALL_TESTIMONIALS[isPortuguese ? 'pt' : 'en'];

  const selected = packages?.find(p => p.identifier === selectedId) ?? null;

  if (loadFailed) {
    return (
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.stateBlock}>
          <Text style={styles.stateTitle}>{t('paywall.loadFailedTitle')}</Text>
          <Text style={styles.stateText}>{t('paywall.checkConnection')}</Text>
          <Button title={t('paywall.tryAgain')} variant="secondary" onPress={retry} />
        </View>
        {canClose && (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('paywall.close')}
            style={[styles.closeButton, { top: insets.top + 8 }]}
          >
            <X size={24} color={Colors.white} strokeWidth={2} />
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Light icons over the photo. */}
      <StatusBar style="light" />

      {/* Full-bleed hero */}
      <View style={[styles.hero, { height: heroHeight }]}>
        <Image source={SUNSET_IMAGE} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <LinearGradient
          colors={['transparent', Colors.backgroundPrimary]}
          locations={[0.6, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* Close X */}
      {canClose && closeReady && (
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('paywall.close')}
          style={[styles.closeButton, { top: insets.top + 8 }]}
        >
          <X size={24} color={Colors.white} strokeWidth={2} />
        </Pressable>
      )}

      {/* Scrollable content below hero */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.round(heroHeight * 0.82), paddingBottom: 16 },
        ]}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
      >
        <View style={styles.headlineBlock}>
          <Text style={styles.title}>{t('paywall.sunsetTitle')}</Text>
          <Text style={styles.subtitle}>{t('paywall.sunsetSubtitle')}</Text>
        </View>

        {testimonials.length > 0 && (
          <TestimonialsCarousel testimonials={testimonials} itemWidth={width - 48} />
        )}

        <PaywallPlans
          packages={packages ?? []}
          selectedId={selectedId}
          selected={selected}
          loading={packages === null}
          onSelect={onSelect}
          getTrialDays={getTrialDays}
        />
      </ScrollView>

      {/* Pinned bottom CTA + links */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Button
          title={ctaLabel}
          onPress={onPurchase}
          isLoading={busy === 'purchase'}
          disabled={!selected || !!busy}
        />
        <PaywallLinks restoreLoading={busy === 'restore'} onRestore={onRestore} />
      </View>
    </View>
  );
}

function TestimonialsCarousel({
  testimonials,
  itemWidth,
}: {
  testimonials: PaywallTestimonial[];
  itemWidth: number;
}) {
  const listRef = useRef<FlatList<PaywallTestimonial>>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!autoPlay || testimonials.length <= 1) return;

    const interval = setInterval(() => {
      const next = (currentIndex + 1) % testimonials.length;
      listRef.current?.scrollToIndex({ index: next, animated: true });
    }, 4000);

    return () => clearInterval(interval);
  }, [autoPlay, currentIndex, testimonials.length]);

  function handleScrollBeginDrag() {
    setAutoPlay(false);
  }

  function handleMomentumScrollEnd(e: any) {
    const index = Math.round(e.nativeEvent.contentOffset.x / itemWidth);
    if (index >= 0 && index < testimonials.length) {
      setCurrentIndex(index);
    }
  }

  return (
    <View style={styles.carousel}>
      <FlatList
        ref={listRef}
        data={testimonials}
        keyExtractor={(_, index) => `testimonial-${index}`}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        renderItem={({ item }) => (
          <View style={[styles.testimonialCard, { width: itemWidth }]}>
            <Text style={styles.quote}>“{item.quote}”</Text>
            <Text style={styles.name}>{item.name}</Text>
            {item.detail ? <Text style={styles.detail}>{item.detail}</Text> : null}
          </View>
        )}
      />
      <View style={styles.dots}>
        {testimonials.map((_, index) => (
          <View
            key={index}
            style={[styles.dot, index === currentIndex && styles.dotActive]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.backgroundPrimary,
  },
  hero: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
  },
  closeButton: {
    position: 'absolute',
    right: 20,
    zIndex: 4,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
    zIndex: 2,
  },
  scrollContent: {
    paddingHorizontal: 24,
    gap: 24,
  },
  headlineBlock: {
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h1,
    lineHeight: 36,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    lineHeight: 22,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  carousel: {
    gap: 12,
  },
  testimonialCard: {
    minHeight: 120,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundSecondary,
    padding: 16,
    justifyContent: 'center',
    gap: 8,
  },
  quote: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    lineHeight: 22,
    color: Colors.textPrimary,
  },
  name: {
    fontFamily: typography.fonts.bold,
    fontSize: typography.sizes.caption,
    color: Colors.textPrimary,
  },
  detail: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: Colors.textSecondary,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.textTertiary,
  },
  dotActive: {
    backgroundColor: Colors.accentDeep,
  },
  footer: {
    backgroundColor: Colors.backgroundPrimary,
    paddingTop: 8,
    paddingHorizontal: 24,
    gap: 8,
    zIndex: 3,
  },
  stateBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
  },
  stateTitle: {
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  stateText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
