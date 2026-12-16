import React, { useEffect } from 'react';
import { Dimensions, Image, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';
import { t } from '../i18n';
import { SourceLogo } from './SourceLogo';
import { TypewriterText, typewriterDuration } from './TypewriterText';

/**
 * "Imagine waking up to this the day after": the wedding the plan gets them,
 * told as lock-screen notifications that land one by one. Modelled on Go
 * Viral's onboarding. A wizard step with no answer.
 */

const COMPACT = Dimensions.get('window').height < 750;
const ICON = COMPACT ? 40 : 48;
// The title types itself out first; the notifications start landing after it.
const TITLE_DELAY = 250;
const STAGGER = 550;

function Messages({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="msg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#5BF675" />
          <Stop offset="1" stopColor="#0CBD2A" />
        </LinearGradient>
      </Defs>
      <Rect width={24} height={24} rx={5.4} fill="url(#msg)" />
      <Ellipse cx={12} cy={11.2} rx={7.4} ry={6.1} fill="#FFFFFF" />
      <Path d="M6.6 15.2c-.1 1.6-.9 2.8-2 3.4 2.1.2 3.9-.5 5.1-1.7z" fill="#FFFFFF" />
    </Svg>
  );
}

const APP_ICON = require('../assets/icon-logo.png');

type Note = { key: string; icon: (size: number) => React.ReactNode; sender: string; message: string };

export function DreamNotifications() {
  const reduced = useReducedMotion();
  const title = t('plan.wizard.dreamTitle');
  const FIRST_AT = typewriterDuration(title, TITLE_DELAY) + 250;

  const notes: Note[] = [
    {
      key: 'everly',
      icon: (s) => <Image source={APP_ICON} style={{ width: s, height: s }} />,
      sender: 'Everly',
      message: t('plan.wizard.dreamEverlyMessage'),
    },
    {
      key: 'mom',
      icon: (s) => <Messages size={s} />,
      sender: t('plan.wizard.dreamMomSender'),
      message: t('plan.wizard.dreamMomMessage'),
    },
    {
      key: 'instagram',
      icon: (s) => <SourceLogo option="instagram" size={s} />,
      sender: 'Instagram',
      message: t('plan.wizard.dreamInstagramMessage'),
    },
    {
      key: 'friend',
      icon: (s) => <Messages size={s} />,
      sender: t('plan.wizard.dreamFriendSender'),
      message: t('plan.wizard.dreamFriendMessage'),
    },
  ];

  // A light tap as each one lands, like the phone buzzing on the nightstand.
  useEffect(() => {
    if (reduced) return;
    const timers = notes.map((_, i) =>
      setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), FIRST_AT + i * STAGGER + 120),
    );
    return () => timers.forEach(clearTimeout);
  }, [reduced, FIRST_AT]);

  const captionAt = FIRST_AT + notes.length * STAGGER + 150;

  return (
    <View>
      <TypewriterText
        text={title}
        delay={TITLE_DELAY}
        style={styles.title}
        maxFontSizeMultiplier={1.2}
      />

      <View style={styles.stack}>
        {notes.map((note, i) => (
          <Animated.View
            key={note.key}
            entering={
              reduced
                ? undefined
                : FadeInDown.delay(FIRST_AT + i * STAGGER).springify().damping(16).stiffness(140)
            }
            style={styles.card}
          >
            <View style={styles.icon}>{note.icon(ICON)}</View>
            <View style={styles.body}>
              <View style={styles.row}>
                <Text style={styles.sender} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {note.sender}
                </Text>
                <Text style={styles.time} maxFontSizeMultiplier={1.3}>
                  {t('plan.wizard.dreamNow')}
                </Text>
              </View>
              <Text style={styles.message} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                {note.message}
              </Text>
            </View>
          </Animated.View>
        ))}
      </View>

      <Animated.Text
        entering={reduced ? undefined : FadeIn.delay(captionAt).duration(500)}
        style={styles.caption}
        maxFontSizeMultiplier={1.2}
      >
        {t('plan.wizard.dreamCaption')}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: typography.fonts.title,
    fontSize: COMPACT ? 30 : 36,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: COMPACT ? 16 : 24,
    textShadowColor: 'rgba(230,169,180,0.55)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 14,
  },
  stack: { gap: COMPACT ? 10 : 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: COMPACT ? 12 : 14,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: colors.backgroundSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: colors.accentDeep,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 3,
  },
  icon: {
    width: ICON,
    height: ICON,
    borderRadius: ICON * 0.225,
    overflow: 'hidden',
  },
  body: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sender: {
    flex: 1,
    fontFamily: typography.fonts.bold,
    fontSize: COMPACT ? 15 : 16,
    color: colors.textPrimary,
  },
  time: {
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  message: {
    marginTop: 2,
    fontFamily: typography.fonts.regular,
    fontSize: COMPACT ? 14 : 15,
    lineHeight: COMPACT ? 19 : 21,
    color: colors.textPrimary,
  },
  caption: {
    marginTop: COMPACT ? 22 : 32,
    paddingHorizontal: 12,
    fontFamily: typography.fonts.title,
    fontSize: COMPACT ? 21 : 24,
    lineHeight: COMPACT ? 27 : 31,
    color: colors.textPrimary,
    textAlign: 'center',
  },
});
