import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Check, Heart } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { TAB_BAR_CLEARANCE } from '../../constants/tabBar';
import { VIBE_COLORS, vibeOption } from '../../data/weddingVibe';
import { t, LOCALE_TAG } from '../../i18n';

// "Building your plan" at the end of onboarding. Two layers: a slot reel of
// the build steps spinning in the background (real task titles fly past
// between the steps), and in front an invitation drawn from the answers. The
// old checklist ran in 2 s and felt like nothing happened; this runs ~10 s.

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const ROW = 46; // window band row
const BG_ROW = 58; // background reel row
const SPIN_MS = 800;
const HOLD_MS = 320;
const FIRST_SPIN_AT = 450;
const FILL_FIRST = 6;
const FILL_NEXT = 4;
const SEAL_AFTER_MS = 300;
const DONE_AFTER_SEAL_MS = 1500;
const CARD_RATIO = 1.32;
const PAPER = '#FFFDF9';

export interface InviteData {
  partnerA: string;
  partnerB: string;
  dateISO: string | null; // YYYY-MM-DD
  dateEstimated: boolean; // only month + year
  colorId: string | null;
  styleId: string | null;
  seasonId: string | null;
  typeLabel: string | null;
}

interface Props {
  steps: string[];
  fillers: string[];
  invite: InviteData;
  onDone: () => void;
}

// ---------- helpers ----------

// Light vibe colors (ivory) vanish on the paper: swap for a champagne ink.
function inkFor(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.75 ? '#B39B72' : hex;
}

function formatInviteDate(invite: InviteData): string | null {
  if (!invite.dateISO) return null;
  const [y, m, d] = invite.dateISO.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return invite.dateEstimated
    ? date.toLocaleDateString(LOCALE_TAG, { month: 'long', year: 'numeric' })
    : date.toLocaleDateString(LOCALE_TAG, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
}

function footerText(invite: InviteData): string | null {
  const style = vibeOption('style', invite.styleId)?.label;
  const season = vibeOption('season', invite.seasonId)?.label;
  if (style && season) return `${style} · ${season}`;
  return style ?? season ?? invite.typeLabel ?? null;
}

// Fillers shuffled with a fixed seed, so every run looks the same and no
// filler repeats right next to itself.
function buildReel(steps: string[], fillers: string[]) {
  const pool = [...fillers];
  let seed = 42;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const rows: string[] = [];
  const stepRows: number[] = [];
  let next = 0;
  steps.forEach((step, i) => {
    const count = pool.length ? (i === 0 ? FILL_FIRST : FILL_NEXT) : 0;
    for (let f = 0; f < count; f++) {
      rows.push(pool[next % pool.length]);
      next++;
    }
    stepRows.push(rows.length);
    rows.push(step);
  });
  // A few rows after the last step, so the reel never shows a blank tail.
  for (let f = 0; f < 4 && pool.length; f++) rows.push(pool[(next + f) % pool.length]);
  return { rows, stepRows };
}

// Which landed step reveals each invitation part. Part 0 (frame) draws on
// mount; the seal comes after the last step.
function partThresholds(stepCount: number): number[] {
  const last = Math.max(stepCount - 1, 1);
  return [
    -1, // frame
    0, // monogram
    Math.round(last * 0.3), // header + names
    Math.round(last * 0.6), // request + date
    Math.max(last - 1, 0), // footer
  ];
}

// ---------- invitation pieces ----------

function DrawnRect({
  inset,
  width,
  height,
  strokeWidth,
  color,
  active,
}: {
  inset: number;
  width: number;
  height: number;
  strokeWidth: number;
  color: string;
  active: boolean;
}) {
  const w = width - inset * 2;
  const h = height - inset * 2;
  const perimeter = 2 * (w + h);
  const offset = useSharedValue(perimeter);
  useEffect(() => {
    if (active) {
      offset.value = withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.cubic) });
    }
  }, [active, offset]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: offset.value }));
  return (
    <AnimatedRect
      x={inset}
      y={inset}
      width={w}
      height={h}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeDasharray={`${perimeter} ${perimeter}`}
      animatedProps={animatedProps}
    />
  );
}

function CornerDiamonds({ color, inset }: { color: string; inset: number }) {
  const at = inset - 3;
  const corners = [
    { top: at, left: at },
    { top: at, right: at },
    { bottom: at, left: at },
    { bottom: at, right: at },
  ];
  return (
    <>
      {corners.map((pos, i) => (
        <Animated.View
          key={i}
          entering={FadeIn.delay(1300).duration(500)}
          style={[styles.diamond, { backgroundColor: color }, pos]}
        />
      ))}
    </>
  );
}

function Monogram({
  active,
  color,
  partnerA,
  partnerB,
}: {
  active: boolean;
  color: string;
  partnerA: string;
  partnerB: string;
}) {
  const size = 52;
  const r = 22;
  const circumference = 2 * Math.PI * r;
  const offset = useSharedValue(circumference);
  const text = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    offset.value = withTiming(0, { duration: 900, easing: Easing.inOut(Easing.cubic) });
    text.value = withDelay(450, withSpring(1, { damping: 12, stiffness: 140 }));
  }, [active, offset, text]);
  const circleProps = useAnimatedProps(() => ({ strokeDashoffset: offset.value }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: text.value,
    transform: [{ scale: 0.6 + 0.4 * text.value }],
  }));
  const initials = `${partnerA.charAt(0).toUpperCase()}${partnerB.charAt(0).toUpperCase()}`;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={1.2}
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={circleProps}
          // Start the stroke at 12 o'clock.
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, textStyle]}>
        <Text style={[styles.monogram, { color }]}>{initials}</Text>
      </Animated.View>
    </View>
  );
}

// A line of text written left to right, like ink: a clip that grows to the
// measured width. The wrapper keeps the final width so the text never slides.
function InkLine({
  text,
  style,
  active,
  delay = 0,
  maxWidth,
}: {
  text: string;
  style: StyleProp<TextStyle>;
  active: boolean;
  delay?: number;
  maxWidth: number;
}) {
  const [natural, setNatural] = useState(0);
  const width = Math.min(natural, maxWidth);
  const clip = useSharedValue(0);
  useEffect(() => {
    if (active && width > 0) {
      clip.value = withDelay(
        delay,
        withTiming(width, { duration: 850, easing: Easing.inOut(Easing.quad) }),
      );
    }
  }, [active, width, delay, clip]);
  const clipStyle = useAnimatedStyle(() => ({ width: clip.value }));
  const onMeasure = (e: LayoutChangeEvent) => {
    const w = Math.ceil(e.nativeEvent.layout.width);
    if (w !== natural) setNatural(w);
  };
  return (
    <View style={{ width: width || undefined, alignSelf: 'center' }}>
      {/* Measured in a wide invisible box, so the reading is the text's own
          width and not the (still empty) wrapper's. */}
      <View style={styles.measureBox} pointerEvents="none">
        <Text style={[style, styles.measureText]} numberOfLines={1} onLayout={onMeasure}>
          {text}
        </Text>
      </View>
      <Animated.View style={[styles.clip, clipStyle]}>
        <Text
          style={[style, { width }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

function FadeUp({
  active,
  delay = 0,
  children,
}: {
  active: boolean;
  delay?: number;
  children: React.ReactNode;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (active) p.value = withDelay(delay, withTiming(1, { duration: 550, easing: Easing.out(Easing.cubic) }));
  }, [active, delay, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 8 }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Divider({ active, color }: { active: boolean; color: string }) {
  const length = 110;
  const offset = useSharedValue(length);
  useEffect(() => {
    if (active) {
      offset.value = withDelay(250, withTiming(0, { duration: 800, easing: Easing.inOut(Easing.cubic) }));
    }
  }, [active, offset]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: offset.value }));
  return (
    <Svg width={108} height={12} viewBox="0 0 108 12">
      <AnimatedPath
        d="M 0 6 L 44 6 L 54 1 L 64 6 L 108 6"
        fill="none"
        stroke={color}
        strokeWidth={1}
        strokeDasharray={`${length} ${length}`}
        animatedProps={animatedProps}
      />
    </Svg>
  );
}

function Seal({ active, color }: { active: boolean; color: string }) {
  const s = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    s.value = withSpring(1, { damping: 9, stiffness: 180 });
  }, [active, s]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(s.value * 2, 1),
    transform: [{ scale: s.value }, { rotate: `${(1 - s.value) * -25 - 8}deg` }] as const,
  }));
  return (
    <Animated.View style={[styles.seal, { backgroundColor: color }, style]}>
      <View style={styles.sealRing} />
      <Heart size={18} color={colors.white} fill={colors.white} />
    </Animated.View>
  );
}

function Invitation({
  width,
  height,
  invite,
  landed,
  thresholds,
  ink,
  finished,
}: {
  width: number;
  height: number;
  invite: InviteData;
  landed: number;
  thresholds: number[];
  ink: string;
  finished: boolean;
}) {
  const shown = (part: number) => landed >= thresholds[part];
  const k = width / 340;
  const longName = Math.max(invite.partnerA.length, invite.partnerB.length) > 12;
  const nameSize = Math.round((longName ? 25 : 31) * Math.min(1, k + 0.05));
  const contentWidth = width - 64;
  const date = formatInviteDate(invite);
  const footer = footerText(invite);

  const enter = useSharedValue(0);
  const settle = useSharedValue(0);
  useEffect(() => {
    enter.value = withSpring(1, { damping: 16, stiffness: 120 });
  }, [enter]);
  useEffect(() => {
    if (!finished) return;
    settle.value = withSequence(
      withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }),
      withTiming(2, { duration: 320, easing: Easing.inOut(Easing.quad) }),
    );
  }, [finished, settle]);
  const cardStyle = useAnimatedStyle(() => {
    // settle: 0 → 1 (straighten + grow) → 2 (back to size)
    const grow = settle.value <= 1 ? settle.value : 2 - settle.value;
    const tilt = settle.value > 0 ? -1.5 * (1 - Math.min(settle.value, 1)) : -1.5 - (1 - enter.value) * 2;
    return {
      opacity: Math.min(enter.value * 1.5, 1),
      transform: [
        { translateY: (1 - enter.value) * 28 },
        { rotate: `${tilt}deg` },
        { scale: 1 + grow * 0.03 },
      ] as const,
    };
  });

  return (
    <Animated.View style={[styles.card, { width, height }, cardStyle]}>
      <View style={[StyleSheet.absoluteFill, styles.cardTint, { backgroundColor: `${ink}10` }]} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <DrawnRect inset={12} width={width} height={height} strokeWidth={1.2} color={ink} active />
        <DrawnRect inset={18} width={width} height={height} strokeWidth={0.6} color={ink} active />
      </Svg>
      <CornerDiamonds color={ink} inset={12} />

      <View style={styles.cardContent}>
        <View style={styles.center}>
          <Monogram
            active={shown(1)}
            color={ink}
            partnerA={invite.partnerA}
            partnerB={invite.partnerB}
          />
        </View>

        <View style={styles.center}>
          <FadeUp active={shown(2)}>
            <Text style={styles.inviteHeader} numberOfLines={1} adjustsFontSizeToFit>
              {t('plan.invite.header')}
            </Text>
          </FadeUp>
          <InkLine
            text={invite.partnerA}
            active={shown(2)}
            delay={250}
            maxWidth={contentWidth}
            style={[styles.name, { fontSize: nameSize, lineHeight: nameSize * 1.25 }]}
          />
          <InkLine
            text="&"
            active={shown(2)}
            delay={850}
            maxWidth={contentWidth}
            style={[styles.ampersand, { color: ink }]}
          />
          <InkLine
            text={invite.partnerB}
            active={shown(2)}
            delay={1050}
            maxWidth={contentWidth}
            style={[styles.name, { fontSize: nameSize, lineHeight: nameSize * 1.25 }]}
          />
        </View>

        <View style={[styles.center, styles.requestBlock]}>
          <FadeUp active={shown(3)}>
            <Text style={styles.request} numberOfLines={2}>
              {t('plan.invite.request')}
            </Text>
          </FadeUp>
          <Divider active={shown(3)} color={ink} />
          {date ? (
            <FadeUp active={shown(3)} delay={700}>
              <Text style={styles.date} numberOfLines={1} adjustsFontSizeToFit>
                {date}
              </Text>
            </FadeUp>
          ) : null}
        </View>

        <View style={styles.center}>
          {footer ? (
            <FadeUp active={shown(4)}>
              <Text style={styles.footer} numberOfLines={1}>
                {footer}
              </Text>
            </FadeUp>
          ) : null}
        </View>
      </View>

      <Seal active={finished} color={ink} />
    </Animated.View>
  );
}

// ---------- screen ----------

export function PlanBuilding({ steps, fillers, invite, onDone }: Props) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();

  const { rows, stepRows } = useMemo(() => buildReel(steps, fillers), [steps, fillers]);
  const thresholds = useMemo(() => partThresholds(steps.length), [steps.length]);
  const ink = useMemo(
    () => inkFor(VIBE_COLORS.find((c) => c.id === invite.colorId)?.hex ?? colors.accentDeep),
    [invite.colorId],
  );

  const [rootHeight, setRootHeight] = useState(0);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  const [landed, setLanded] = useState(-1);
  const [checkOn, setCheckOn] = useState(false);
  const [finished, setFinished] = useState(false);

  // The reel position, in rows (fractional while spinning). Both reels read it.
  const pos = useSharedValue(0);
  const check = useSharedValue(0);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // The whole sequence is scheduled once, on mount. Timers are cleared on
  // unmount, and onDone fires at most once.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    let done = false;

    stepRows.forEach((row, i) => {
      const spinAt = FIRST_SPIN_AT + i * (SPIN_MS + HOLD_MS);
      at(spinAt, () => {
        setCheckOn(false);
        pos.value = withTiming(row, {
          duration: reduceMotion ? 0 : SPIN_MS,
          easing: Easing.bezier(0.2, 0.7, 0.2, 1.08),
        });
      });
      at(spinAt + SPIN_MS, () => {
        Haptics.selectionAsync();
        setLanded(i);
        setCheckOn(true);
      });
    });

    const lastLand = FIRST_SPIN_AT + (stepRows.length - 1) * (SPIN_MS + HOLD_MS) + SPIN_MS;
    at(lastLand + SEAL_AFTER_MS, () => setFinished(true));
    at(lastLand + SEAL_AFTER_MS + DONE_AFTER_SEAL_MS, () => {
      if (done) return;
      done = true;
      onDoneRef.current();
    });

    return () => timers.forEach(clearTimeout);
  }, [stepRows, reduceMotion, pos]);

  useEffect(() => {
    check.value = checkOn
      ? withSpring(1, { damping: 11, stiffness: 220 })
      : withTiming(0, { duration: 120 });
  }, [checkOn, check]);

  const bgReelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: rootHeight / 2 - BG_ROW / 2 - pos.value * BG_ROW }],
  }));
  const windowReelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -pos.value * ROW }],
  }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: check.value,
    transform: [{ scale: 0.4 + 0.6 * check.value }],
  }));

  // The card keeps its proportions and shrinks on short phones (SE).
  const card = area
    ? (() => {
        const w = Math.min(screenWidth - 72, 330, (area.h - 36) / CARD_RATIO);
        return { w, h: w * CARD_RATIO };
      })()
    : null;

  const bottomClear = insets.bottom + TAB_BAR_CLEARANCE + 16;
  const title = t('plan.building.title');

  return (
    <View
      style={styles.root}
      onLayout={(e) => setRootHeight(e.nativeEvent.layout.height)}
      accessibilityLabel={title}
    >
      {/* Background reel: big, faint, behind everything. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Animated.View style={[styles.bgReel, { width: screenWidth + 160 }, bgReelStyle]}>
          {rows.map((row, i) => (
            <Text key={i} style={styles.bgRow} numberOfLines={1} ellipsizeMode="clip">
              {row}
            </Text>
          ))}
        </Animated.View>
        <LinearGradient
          colors={[colors.backgroundPrimary, `${colors.backgroundPrimary}00`]}
          style={[styles.fade, { top: 0, height: insets.top + 110 }]}
        />
        <LinearGradient
          colors={[`${colors.backgroundPrimary}00`, colors.backgroundPrimary]}
          style={[styles.fade, { bottom: 0, height: bottomClear + 60 }]}
        />
      </View>

      <Text style={[styles.title, { marginTop: insets.top + 12 }]}>{title}</Text>

      <View
        style={styles.cardArea}
        onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {card ? (
          <Invitation
            width={card.w}
            height={card.h}
            invite={invite}
            landed={landed}
            thresholds={thresholds}
            ink={ink}
            finished={finished}
          />
        ) : null}
      </View>

      {/* Slot window: the same reel, crisp, landing on each step. */}
      <View style={[styles.window, { marginBottom: bottomClear }]}>
        <View style={styles.windowClip}>
          <Animated.View style={windowReelStyle}>
            {rows.map((row, i) => (
              <Text
                key={i}
                style={styles.windowRow}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {row}
              </Text>
            ))}
          </Animated.View>
        </View>
        <Animated.View style={[styles.check, { backgroundColor: ink }, checkStyle]}>
          <Check size={14} color={colors.white} strokeWidth={3} />
        </Animated.View>
      </View>

      <Text style={styles.srOnly} accessibilityLiveRegion="polite">
        {landed >= 0 ? steps[landed] : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.backgroundPrimary,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h1,
    color: colors.textPrimary,
    paddingHorizontal: 20,
  },
  // Background reel
  bgReel: {
    position: 'absolute',
    top: 0,
    left: -80,
  },
  bgRow: {
    height: BG_ROW,
    lineHeight: BG_ROW,
    textAlign: 'center',
    fontFamily: typography.fonts.title,
    fontSize: 30,
    color: colors.textTertiary,
    opacity: 0.4,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  // Card
  cardArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 18, // room for the seal hanging off the card
  },
  card: {
    backgroundColor: PAPER,
    borderRadius: 6,
    shadowColor: colors.textPrimary,
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  cardTint: {
    borderRadius: 6,
  },
  cardContent: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 32,
    paddingTop: 30,
    paddingBottom: 34,
  },
  diamond: {
    position: 'absolute',
    width: 6,
    height: 6,
    transform: [{ rotate: '45deg' }],
  },
  monogram: {
    fontFamily: typography.fonts.title,
    fontSize: 17,
    letterSpacing: 1,
  },
  inviteHeader: {
    fontFamily: typography.fonts.semibold,
    fontSize: 10,
    letterSpacing: 2.4,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 6,
  },
  name: {
    fontFamily: typography.fonts.title,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  ampersand: {
    fontFamily: typography.fonts.title,
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
  },
  measureBox: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 2000,
    opacity: 0,
  },
  measureText: {
    alignSelf: 'flex-start',
  },
  clip: {
    overflow: 'hidden',
    alignSelf: 'flex-start',
  },
  requestBlock: {
    gap: 8,
  },
  request: {
    fontFamily: typography.fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 220,
  },
  date: {
    fontFamily: typography.fonts.semibold,
    fontSize: 12,
    letterSpacing: 1.6,
    color: colors.textPrimary,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  footer: {
    fontFamily: typography.fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  seal: {
    position: 'absolute',
    bottom: -22,
    alignSelf: 'center',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.textPrimary,
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  sealRing: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 4,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.14)',
  },
  // Slot window
  window: {
    height: ROW,
    marginHorizontal: 20,
    borderRadius: 14,
    backgroundColor: colors.backgroundSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: colors.textPrimary,
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  windowClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
    overflow: 'hidden',
  },
  windowRow: {
    height: ROW,
    lineHeight: ROW,
    paddingLeft: 48,
    paddingRight: 16,
    fontFamily: typography.fonts.semibold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  check: {
    position: 'absolute',
    left: 14,
    top: (ROW - 22) / 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
});
