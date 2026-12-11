/**
 * Full-screen Instagram-Stories-style template picker for the digital wedding
 * invitation. The parent owns the Modal; this component only renders the black
 * stage: full-bleed invitation covers, auto-advancing progress, top chrome,
 * tap-to-navigate zones, and the bottom action panel.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  FlatList,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors as Colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { LOCALE_TAG, t } from '../../i18n';
import type { InvitationTheme } from '../../zustand/invitation';

const STORY_MS = 5000;
const THEMES: InvitationTheme[] = ['rose', 'burgundy', 'ivory'];

const HEROES: Record<InvitationTheme, ImageSourcePropType> = {
  rose: require('../../assets/invite/hero_rose.jpg'),
  burgundy: require('../../assets/invite/hero_burgundy.jpg'),
  ivory: require('../../assets/invite/hero_ivory.jpg'),
};

const HERO_TEXT_COLORS: Record<InvitationTheme, string> = {
  rose: '#7A4A3A',
  burgundy: '#6E1F2C',
  ivory: '#7A6440',
};

type Props = {
  partnerA: string;
  partnerB: string;
  dateISO: string | null;
  dateEstimated: boolean;
  initialTheme: InvitationTheme;
  stepLabel: string;
  onBack: () => void;
  onChoose: (
    theme: InvitationTheme,
    meta: { viewed: InvitationTheme[]; interactions: number },
  ) => void;
};

export function InviteStories({
  partnerA,
  partnerB,
  dateISO,
  dateEstimated,
  initialTheme,
  stepLabel,
  onBack,
  onChoose,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const flatListRef = useRef<FlatList<InvitationTheme>>(null);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const autoplayRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const interactionsRef = useRef(0);

  const initialIndex = THEMES.indexOf(initialTheme);
  const [index, setIndex] = useState(initialIndex);
  const [viewed, setViewed] = useState<InvitationTheme[]>([THEMES[initialIndex]]);

  const dateLabel = useMemo(() => {
    if (!dateISO) return null;

    const [year, month, day] = dateISO.split('-').map(Number);
    const parsed = new Date(year, month - 1, day, 12);
    if (Number.isNaN(parsed.getTime())) return null;

    return new Intl.DateTimeFormat(
      LOCALE_TAG,
      dateEstimated
        ? { month: 'long', year: 'numeric' }
        : { day: 'numeric', month: 'long', year: 'numeric' },
    ).format(parsed);
  }, [dateISO, dateEstimated]);

  const stopAutoplay = () => {
    autoplayRef.current = false;
    progressAnim.stopAnimation();
    progressAnim.setValue(1);
  };

  const recordInteraction = () => {
    interactionsRef.current += 1;
  };

  const goToPrevious = () => {
    const nextIndex = (index - 1 + THEMES.length) % THEMES.length;

    stopAutoplay();
    recordInteraction();
    void Haptics.selectionAsync();
    programmaticScrollRef.current = true;
    setIndex(nextIndex);
    flatListRef.current?.scrollToIndex({ index: nextIndex, animated: true });
  };

  const goToNext = () => {
    const nextIndex = (index + 1) % THEMES.length;

    stopAutoplay();
    recordInteraction();
    void Haptics.selectionAsync();
    programmaticScrollRef.current = true;
    setIndex(nextIndex);
    flatListRef.current?.scrollToIndex({ index: nextIndex, animated: true });
  };

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!active) return;

      if (reduced) {
        autoplayRef.current = false;
        progressAnim.stopAnimation();
        progressAnim.setValue(1);
      }
    });

    return () => {
      active = false;
    };
  }, [progressAnim]);

  useEffect(() => {
    setViewed((prev) =>
      prev.includes(THEMES[index]) ? prev : [...prev, THEMES[index]],
    );

    if (!autoplayRef.current) {
      progressAnim.stopAnimation();
      progressAnim.setValue(1);
      return;
    }

    progressAnim.stopAnimation();
    progressAnim.setValue(0);

    const animation = Animated.timing(progressAnim, {
      toValue: 1,
      duration: STORY_MS,
      useNativeDriver: false,
    });

    animation.start(({ finished }) => {
      if (!finished || !autoplayRef.current) return;

      const nextIndex = (index + 1) % THEMES.length;
      programmaticScrollRef.current = true;
      setIndex(nextIndex);
      flatListRef.current?.scrollToIndex({ index: nextIndex, animated: true });
    });

    return () => animation.stop();
  }, [index, progressAnim]);

  const currentTheme = THEMES[index];
  const themeLabel = t(`invitation.themes.${currentTheme}`);

  const handleChoose = () => {
    const finalViewed = viewed.includes(currentTheme)
      ? viewed
      : [...viewed, currentTheme];

    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onChoose(currentTheme, {
      viewed: finalViewed,
      interactions: interactionsRef.current,
    });
  };

  return (
    <View style={styles.container}>
      <FlatList<InvitationTheme>
        ref={flatListRef}
        data={THEMES}
        keyExtractor={(item) => item}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        initialScrollIndex={initialIndex}
        extraData={index}
        getItemLayout={(_, itemIndex) => ({
          length: width,
          offset: width * itemIndex,
          index: itemIndex,
        })}
        onScrollBeginDrag={() => {
          programmaticScrollRef.current = false;
          stopAutoplay();
        }}
        onMomentumScrollEnd={(event) => {
          if (programmaticScrollRef.current) {
            programmaticScrollRef.current = false;
            return;
          }

          const nextIndex = Math.round(
            event.nativeEvent.contentOffset.x / width,
          );

          if (nextIndex >= 0 && nextIndex < THEMES.length && nextIndex !== index) {
            stopAutoplay();
            recordInteraction();
            void Haptics.selectionAsync();
            setIndex(nextIndex);
          }
        }}
        onScrollToIndexFailed={({ index: failedIndex }) => {
          setTimeout(() => {
            flatListRef.current?.scrollToIndex({
              index: failedIndex,
              animated: true,
            });
          }, 400);
        }}
        renderItem={({ item }) => {
          const heroTextColor = HERO_TEXT_COLORS[item];
          const displayA = partnerA || t('plan.invite.sampleA');
          const displayB = partnerB || t('plan.invite.sampleB');

          return (
            <View style={[styles.page, { width, height }]}>
              <ImageBackground
                source={HEROES[item]}
                style={styles.hero}
                resizeMode="cover"
              >
                <View
                  style={[
                    styles.heroTextWrap,
                    { top: insets.top + height * 0.22 },
                  ]}
                >
                  {dateLabel ? (
                    <Text style={[styles.dateLine, { color: heroTextColor }]}>
                      {dateLabel}
                    </Text>
                  ) : null}

                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={[
                      styles.name,
                      { color: heroTextColor, maxWidth: width * 0.8 },
                    ]}
                  >
                    {displayA}
                  </Text>

                  <Text style={[styles.ampersand, { color: heroTextColor }]}>
                    &
                  </Text>

                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={[
                      styles.name,
                      { color: heroTextColor, maxWidth: width * 0.8 },
                    ]}
                  >
                    {displayB}
                  </Text>
                </View>

                <View
                  pointerEvents="box-none"
                  style={[styles.tapZones, { top: insets.top + 90 }]}
                >
                  <Pressable onPress={goToPrevious} style={styles.zoneLeft} />
                  <Pressable onPress={goToNext} style={styles.zoneRight} />
                </View>
              </ImageBackground>
            </View>
          );
        }}
      />

      <View
        pointerEvents="none"
        style={[styles.topScrim, { height: insets.top + 90 }]}
      />

      <View style={[styles.topOverlay, { paddingTop: insets.top + 8 }]}>
        <View style={styles.progressRow}>
          {THEMES.map((theme, progressIndex) => (
            <View key={theme} style={styles.progressTrack}>
              {progressIndex < index ? (
                <View style={styles.progressCompleted} />
              ) : null}

              {progressIndex === index ? (
                <Animated.View
                  style={[
                    styles.progressFill,
                    {
                      width: progressAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0%', '100%'],
                      }),
                    },
                  ]}
                />
              ) : null}
            </View>
          ))}
        </View>

        <View style={styles.topRow}>
          <Pressable
            onPress={onBack}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('paywall.back')}
            style={styles.backButton}
          >
            <ChevronLeft size={26} color={Colors.white} />
          </Pressable>

          <View style={styles.topTitleGroup}>
            <Text style={styles.title}>{t('plan.invite.title')}</Text>
            <Text style={styles.stepLabel}>{stepLabel}</Text>
          </View>

          <View style={styles.topSpacer} />
        </View>
      </View>

      <View style={[styles.bottomPanel, { paddingBottom: insets.bottom + 16 }]}>
        <Text style={styles.themeName}>{themeLabel}</Text>
        <Text style={styles.hint}>{t('plan.invite.hint')}</Text>

        <Pressable
          onPress={handleChoose}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.chooseButton,
            pressed && styles.chooseButtonPressed,
          ]}
        >
          <Text style={styles.chooseText}>{t('plan.invite.choose')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  page: {
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  hero: {
    flex: 1,
  },
  heroTextWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  dateLine: {
    fontFamily: 'Cormorant-Medium',
    fontSize: 16,
    letterSpacing: 3,
    lineHeight: 22,
    textAlign: 'center',
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  name: {
    fontFamily: 'Cormorant-SemiBoldItalic',
    fontSize: 46,
    lineHeight: 50,
    textAlign: 'center',
  },
  ampersand: {
    fontFamily: 'Cormorant-LightItalic',
    fontSize: 34,
    lineHeight: 38,
    textAlign: 'center',
    marginVertical: 2,
  },
  tapZones: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  zoneLeft: {
    width: '30%',
    height: '100%',
  },
  zoneRight: {
    width: '70%',
    height: '100%',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 4,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.4)',
    overflow: 'hidden',
  },
  progressCompleted: {
    width: '100%',
    height: '100%',
    backgroundColor: Colors.white,
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: Colors.white,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleGroup: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSpacer: {
    width: 44,
  },
  title: {
    fontFamily: typography.fonts.semibold,
    fontSize: 15,
    color: Colors.white,
  },
  stepLabel: {
    fontFamily: typography.fonts.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  bottomPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.28)',
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  themeName: {
    fontFamily: typography.fonts.title,
    fontSize: 22,
    color: Colors.white,
    textAlign: 'center',
  },
  hint: {
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    marginTop: 4,
  },
  chooseButton: {
    marginTop: 16,
    height: 54,
    borderRadius: 999,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chooseButtonPressed: {
    opacity: 0.85,
  },
  chooseText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: Colors.textPrimary,
  },
});