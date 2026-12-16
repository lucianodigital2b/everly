import React, { useRef } from 'react';
import { Dimensions, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { usePostHog } from 'posthog-react-native';
import { MessageCircleHeart, Sparkles, Store } from 'lucide-react-native';
import { t, LANGUAGE } from '../i18n';
import { communityLinkFor } from '../constants/community';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';

const COMPACT = Dimensions.get('window').height < 750;

const BENEFIT_COUNT = 3;
const JOIN_DELAY_MS = 450 + BENEFIT_COUNT * 180 + 120;
const JOIN_FADE_MS = 500;
// When the last piece (join button + footnote) has finished fading in. The
// wizard holds its Continue button back until then.
export const COMMUNITY_REVEAL_MS = JOIN_DELAY_MS + JOIN_FADE_MS;

export function WhatsAppGlyph({ size = 24, color = '#FFFFFF' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"
        fill={color}
      />
    </Svg>
  );
}

export function CommunityInvite({ onJoined }: { onJoined: () => void }) {
  const reduced = useReducedMotion();
  const posthog = usePostHog();
  const joiningRef = useRef(false);
  const url = communityLinkFor(LANGUAGE);

  if (!url) return null;

  const benefits = [
    {
      key: 'vendors',
      icon: <Store size={20} color={colors.accentDeep} />,
      text: t('plan.wizard.communityBenefitVendors'),
    },
    {
      key: 'ideas',
      icon: <Sparkles size={20} color={colors.accentDeep} />,
      text: t('plan.wizard.communityBenefitIdeas'),
    },
    {
      key: 'talk',
      icon: <MessageCircleHeart size={20} color={colors.accentDeep} />,
      text: t('plan.wizard.communityBenefitTalk'),
    },
  ];

  const handleJoin = async () => {
    if (joiningRef.current) return;
    joiningRef.current = true;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    posthog?.capture('community_join_tapped', { placement: 'onboarding', language: LANGUAGE });

    try {
      await Linking.openURL(url);
      onJoined();
    } catch {
      // Lets her tap again, or carry on with Continue.
      joiningRef.current = false;
      posthog?.capture('community_open_failed', { placement: 'onboarding' });
    }
  };

  return (
    <View>
      <Text style={styles.title} maxFontSizeMultiplier={1.2}>
        {t('plan.wizard.communityTitle')}
      </Text>

      <Text style={styles.subtitle} maxFontSizeMultiplier={1.3}>
        {t('plan.wizard.communitySubtitle')}
      </Text>

      <View style={styles.card}>
        <Animated.View
          entering={reduced ? undefined : FadeInDown.delay(250).springify().damping(16).stiffness(140)}
          style={styles.groupRow}
        >
          <View style={styles.avatar}>
            <WhatsAppGlyph size={COMPACT ? 24 : 26} />
          </View>
          <View style={styles.groupBody}>
            <Text style={styles.groupName} maxFontSizeMultiplier={1.2}>
              {t('plan.wizard.communityGroupName')}
            </Text>
            <Text style={styles.groupMeta} maxFontSizeMultiplier={1.3}>
              {t('plan.wizard.communityGroupMeta')}
            </Text>
          </View>
        </Animated.View>

        <View style={styles.separator} />

        {benefits.map((benefit, i) => (
          <Animated.View
            key={benefit.key}
            entering={reduced ? undefined : FadeInDown.delay(450 + i * 180).springify().damping(16).stiffness(140)}
            style={styles.benefitRow}
          >
            <View style={styles.benefitIcon}>{benefit.icon}</View>
            <Text style={styles.benefitText} maxFontSizeMultiplier={1.3}>
              {benefit.text}
            </Text>
          </Animated.View>
        ))}
      </View>

      <Animated.View entering={reduced ? undefined : FadeIn.delay(JOIN_DELAY_MS).duration(JOIN_FADE_MS)}>
        {/* TouchableOpacity, not Pressable: NativeWind's Pressable drops
            function styles and the button lost its background and layout. */}
        <TouchableOpacity
          onPress={handleJoin}
          activeOpacity={0.85}
          accessibilityRole="button"
          style={styles.joinButton}
        >
          <LinearGradient
            colors={['#4BE584', '#25D366', '#13B050']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.joinGradient}
          >
            <WhatsAppGlyph size={24} />
            <Text style={styles.joinLabel} maxFontSizeMultiplier={1.2}>
              {t('plan.wizard.communityJoin')}
            </Text>
          </LinearGradient>
        </TouchableOpacity>

        <Text style={styles.footnote} maxFontSizeMultiplier={1.2}>
          {t('plan.wizard.communityFootnote')}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: typography.fonts.title,
    fontSize: COMPACT ? 30 : 36,
    color: colors.textPrimary,
    textAlign: 'center',
    textShadowColor: 'rgba(230,169,180,0.55)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 14,
  },
  subtitle: {
    marginTop: COMPACT ? 8 : 12,
    marginBottom: COMPACT ? 14 : 20,
    paddingHorizontal: 8,
    fontFamily: typography.fonts.regular,
    fontSize: COMPACT ? 15 : 16,
    lineHeight: COMPACT ? 20 : 22,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  card: {
    paddingVertical: COMPACT ? 12 : 16,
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
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: COMPACT ? 44 : 52,
    height: COMPACT ? 44 : 52,
    borderRadius: COMPACT ? 22 : 26,
    backgroundColor: '#25D366',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupBody: { flex: 1 },
  groupName: {
    fontFamily: typography.fonts.bold,
    fontSize: 17,
    color: colors.textPrimary,
  },
  groupMeta: {
    marginTop: 2,
    fontFamily: typography.fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: COMPACT ? 12 : 14,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: COMPACT ? 8 : 10,
  },
  benefitIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.accentBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: {
    flex: 1,
    fontFamily: typography.fonts.regular,
    fontSize: COMPACT ? 14.5 : 15.5,
    lineHeight: COMPACT ? 19 : 21,
    color: colors.textPrimary,
  },
  joinButton: {
    width: '100%',
    height: 60,
    borderRadius: 30,
    marginTop: COMPACT ? 20 : 28,
    backgroundColor: '#25D366',
    shadowColor: '#13B050',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  joinGradient: {
    flex: 1,
    borderRadius: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  joinLabel: {
    fontFamily: typography.fonts.bold,
    fontSize: 18,
    color: '#FFFFFF',
  },
  footnote: {
    marginTop: COMPACT ? 12 : 14,
    paddingHorizontal: 8,
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    lineHeight: COMPACT ? 17 : 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
