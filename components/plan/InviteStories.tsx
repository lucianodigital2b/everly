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
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { Check, ChevronLeft } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { VideoView, useVideoPlayer } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors as Colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { LOCALE_TAG, t } from '../../i18n';
import type { InvitationTheme } from '../../zustand/invitation';

const STORY_MS = 5000;
const CONFIRM_MS = 2200;
const THEMES: InvitationTheme[] = ['ruby', 'rose', 'burgundy', 'ivory'];

// Ruby's still is the closed curtain (the video's first frame); the video
// opens it while that story is on screen.
const HEROES: Record<InvitationTheme, ImageSourcePropType> = {
  ruby: require('../../assets/invite/stage_ruby_closed.jpg'),
  rose: require('../../assets/invite/hero_rose.jpg'),
  burgundy: require('../../assets/invite/hero_burgundy.jpg'),
  ivory: require('../../assets/invite/hero_ivory.jpg'),
};

const CURTAIN_VIDEO = require('../../assets/invite/curtain_ruby.mp4');

const HERO_TEXT_COLORS: Record<InvitationTheme, string> = {
  ruby: '#FFFFFF',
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
  /** Leaves the step without picking a model (the theme stays unset). */
  onSkip: (meta: { viewed: InvitationTheme[]; interactions: number }) => void;
  onChoose: (
    theme: InvitationTheme,
    meta: { viewed: InvitationTheme[]; interactions: number },
  ) => void;
};

/**
 * The ruby story's curtain: plays from the closed curtain each time the story
 * comes on screen and holds the last frame (the couple on stage). Hidden until
 * its first frame renders, so the still underneath never flickers.
 */
function RubyCurtain({ active }: { active: boolean }) {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(CURTAIN_VIDEO, (p) => {
    p.loop = false;
    p.muted = true;
    // Never pauses the music or podcast they are already listening to.
    p.audioMixingMode = 'mixWithOthers';
  });

  useEffect(() => {
    // A released player throws on any call.
    try {
      player.currentTime = 0;
      if (active) player.play();
      else player.pause();
    } catch {}
  }, [active, player]);

  return (
    <VideoView
      player={player}
      style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
      onFirstFrameRender={() => setReady(true)}
    />
  );
}

export function InviteStories({
  partnerA,
  partnerB,
  dateISO,
  dateEstimated,
  initialTheme,
  stepLabel,
  onBack,
  onSkip,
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
  const [reduceMotion, setReduceMotion] = useState(false);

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
        setReduceMotion(true);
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

  // "Great choice" box: slides up after the pick, then moves on by itself
  // (a tap anywhere moves on sooner).
  const [chosen, setChosen] = useState<InvitationTheme | null>(null);
  const confirmAnim = useRef(new Animated.Value(0)).current;
  const checkAnim = useRef(new Animated.Value(0)).current;
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishedRef = useRef(false);
  const chooseMetaRef = useRef<{ viewed: InvitationTheme[]; interactions: number } | null>(
    null,
  );

  useEffect(
    () => () => {
      if (finishTimer.current) clearTimeout(finishTimer.current);
    },
    [],
  );

  const finishChoose = () => {
    if (finishedRef.current || !chosen || !chooseMetaRef.current) return;
    finishedRef.current = true;
    if (finishTimer.current) clearTimeout(finishTimer.current);
    onChoose(chosen, chooseMetaRef.current);
  };

  // Keeps the timer's callback on the latest finishChoose (it needs `chosen`).
  const finishRef = useRef(finishChoose);
  finishRef.current = finishChoose;

  const handleSkip = () => {
    if (chosen || finishedRef.current) return;
    finishedRef.current = true;
    stopAutoplay();
    onSkip({
      viewed: viewed.includes(currentTheme) ? viewed : [...viewed, currentTheme],
      interactions: interactionsRef.current,
    });
  };

  const handleChoose = () => {
    if (chosen) return;
    const finalViewed = viewed.includes(currentTheme)
      ? viewed
      : [...viewed, currentTheme];

    stopAutoplay();
    chooseMetaRef.current = { viewed: finalViewed, interactions: interactionsRef.current };
    setChosen(currentTheme);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) {
        confirmAnim.setValue(1);
        checkAnim.setValue(1);
      } else {
        Animated.parallel([
          Animated.spring(confirmAnim, {
            toValue: 1,
            damping: 16,
            stiffness: 170,
            mass: 0.9,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.delay(180),
            Animated.spring(checkAnim, {
              toValue: 1,
              damping: 9,
              stiffness: 220,
              useNativeDriver: true,
            }),
          ]),
        ]).start();
      }
    });

    finishTimer.current = setTimeout(() => finishRef.current(), CONFIRM_MS);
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
                {item === 'ruby' && !reduceMotion ? (
                  <RubyCurtain active={THEMES[index] === 'ruby' && !chosen} />
                ) : null}
                {item === 'ruby' ? (
                  <LinearGradient
                    pointerEvents="none"
                    colors={['rgba(0,0,0,0.7)', 'rgba(0,0,0,0)']}
                    style={styles.rubyScrim}
                  />
                ) : null}
                <View
                  style={[
                    styles.heroTextWrap,
                    // Ruby's names sit on the dark valance, above the stage.
                    { top: insets.top + height * (item === 'ruby' ? 0.1 : 0.22) },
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

        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={handleSkip}
            accessibilityRole="button"
            activeOpacity={0.7}
            style={styles.skipButton}
          >
            <Text style={styles.skipText}>{t('plan.invite.skip')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleChoose}
            accessibilityRole="button"
            activeOpacity={0.85}
            style={styles.chooseButton}
          >
            <Text style={styles.chooseText}>{t('plan.invite.choose')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {chosen ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => finishRef.current()}
          accessibilityRole="button"
          accessibilityLabel={t('plan.wizard.continue')}
        >
          <Animated.View
            pointerEvents="none"
            style={[styles.confirmDim, { opacity: confirmAnim }]}
          />
          <Animated.View
            style={[
              styles.confirmBox,
              {
                marginBottom: insets.bottom + 16,
                opacity: confirmAnim.interpolate({
                  inputRange: [0, 0.4, 1],
                  outputRange: [0, 1, 1],
                }),
                transform: [
                  {
                    translateY: confirmAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [260, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.confirmCheck,
                {
                  opacity: checkAnim,
                  transform: [
                    {
                      scale: checkAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.4, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Check size={26} color={Colors.white} strokeWidth={2.5} />
            </Animated.View>
            <Text style={styles.confirmTitle}>{t('plan.invite.greatChoice')}</Text>
            <Text style={styles.confirmBody}>
              {t('plan.invite.greatChoiceBody', {
                theme: t(`invitation.themes.${chosen}`),
              })}
            </Text>
          </Animated.View>
        </Pressable>
      ) : null}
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
  rubyScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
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
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  skipButton: {
    height: 54,
    paddingHorizontal: 24,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: Colors.white,
  },
  chooseButton: {
    flex: 1,
    height: 54,
    borderRadius: 999,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  confirmBox: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
    backgroundColor: Colors.backgroundPrimary,
    borderRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 28,
    elevation: 10,
  },
  confirmCheck: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  confirmTitle: {
    fontFamily: typography.fonts.title,
    fontSize: 26,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  confirmBody: {
    fontFamily: typography.fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
  },
  chooseText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: Colors.textPrimary,
  },
});