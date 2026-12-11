import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  AccessibilityInfo,
  useWindowDimensions,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  Keyframe,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  useFrameCallback,
  withTiming,
  withRepeat,
  useReducedMotion,
} from "react-native-reanimated";
import { Asset } from "expo-asset";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { posthog } from "../../services/posthog";
import { t } from "../../i18n";
import { markIntroSeen } from "../../utils/introSeen";

// One-time cinematic intro before the welcome screen: dark film stills,
// grain, editorial serif, one haptic per beat. Plays once (utils/introSeen).

const PHOTOS = [
  require("../../assets/intro/01.jpg"),
  require("../../assets/intro/02.jpg"),
  require("../../assets/intro/03.jpg"),
  require("../../assets/intro/04.jpg"),
  require("../../assets/intro/05.jpg"),
];
const GRAIN = require("../../assets/intro/grain.png");

const IVORY = "#F4EFE8";
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

// Staccato words jump around the center, like cuts in a trailer.
const STACC_OFFSETS = [
  { x: -18, y: -40 },
  { x: 22, y: 30 },
  { x: -10, y: 60 },
  { x: 0, y: -10 },
];

type Haptic = "soft" | "rigid" | "heavy" | "medium" | "success";

type Beat = {
  photo?: number;
  kind: "line" | "italic" | "stacc" | "big" | "end";
  key?: string;
  ms: number;
  haptic: Haptic;
  dim?: number;
  stacc?: number;
};

const BEATS: Beat[] = [
  { photo: 0, kind: "line", key: "intro.l1", ms: 2300, haptic: "soft" },
  { photo: 1, kind: "italic", key: "intro.l2", ms: 2000, haptic: "soft" },
  { kind: "stacc", key: "intro.s1", ms: 400, haptic: "rigid", stacc: 0 },
  { kind: "stacc", key: "intro.s2", ms: 400, haptic: "rigid", stacc: 1 },
  { kind: "stacc", key: "intro.s3", ms: 400, haptic: "rigid", stacc: 2 },
  { kind: "stacc", key: "intro.s4", ms: 550, haptic: "rigid", stacc: 3 },
  { photo: 2, kind: "line", key: "intro.l3", ms: 1700, haptic: "soft" },
  { photo: 2, kind: "big", key: "intro.big", ms: 1400, haptic: "heavy" },
  { photo: 3, kind: "italic", key: "intro.l4", ms: 2600, haptic: "medium" },
  { photo: 4, kind: "end", ms: 3000, haptic: "success", dim: 0.6 },
];

const LINE_ENTER = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 10 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: EASE_OUT },
}).duration(900);

const BIG_ENTER = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 1.06 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(500);

function fireHaptic(type: Haptic) {
  const done = () => {};
  switch (type) {
    case "soft":
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(done);
      break;
    case "rigid":
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(done);
      break;
    case "heavy":
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(done);
      break;
    case "medium":
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(done);
      break;
    case "success":
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(done);
      break;
  }
}

// A still with a slow Ken Burns; the "big" beat adds a push-in on top.
function PhotoLayer({ photo, push }: { photo: number; push: boolean }) {
  const reduced = useReducedMotion();
  const drift = useSharedValue(1);
  const pushIn = useSharedValue(1);

  useEffect(() => {
    if (reduced) return;
    drift.set(withTiming(1.09, { duration: 5000, easing: Easing.linear }));
  }, [reduced, drift]);

  useEffect(() => {
    if (reduced || !push) return;
    pushIn.set(withTiming(1.12, { duration: 1400, easing: EASE_OUT }));
  }, [push, reduced, pushIn]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: drift.get() * pushIn.get() }],
  }));

  return (
    <Animated.View
      entering={FadeIn.duration(700)}
      exiting={FadeOut.duration(700)}
      style={StyleSheet.absoluteFill}
    >
      <Animated.Image source={PHOTOS[photo]} style={[styles.photo, style]} resizeMode="cover" />
    </Animated.View>
  );
}

// Film grain: a noise tile that jumps to a random offset ~14 times a second,
// on the UI thread. Static with reduced motion.
function Grain({ reduced }: { reduced: boolean }) {
  const { width, height } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const elapsed = useSharedValue(0);

  useFrameCallback((frame) => {
    elapsed.set(elapsed.get() + (frame.timeSincePreviousFrame ?? 0));
    if (elapsed.get() < 70) return;
    elapsed.set(0);
    x.set(-Math.floor(Math.random() * 256));
    y.set(-Math.floor(Math.random() * 256));
  }, !reduced);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }] as [
      { translateX: number },
      { translateY: number },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.grain, { width: width + 512, height: height + 512 }, style]}
    >
      <Image source={GRAIN} style={styles.fill} resizeMode="repeat" />
    </Animated.View>
  );
}

export default function Intro() {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();

  const [ready, setReady] = useState(false);
  const [beat, setBeat] = useState(-1);
  const started = beat >= 0;

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beatRef = useRef(-1);
  const finished = useRef(false);

  const dim = useSharedValue(0);
  const flash = useSharedValue(0);
  const breath = useSharedValue(1);

  const finish = useCallback(async (skipped: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (timer.current) clearTimeout(timer.current);
    posthog.capture("intro_finished", { skipped, beat_index: beatRef.current });
    await markIntroSeen();
    router.replace("/(auth)/welcome");
  }, []);

  // Preload every still; the prompt shows when they're in, or after 1.5 s.
  useEffect(() => {
    let alive = true;
    const show = () => alive && setReady(true);
    Asset.loadAsync([...PHOTOS, GRAIN]).then(show).catch(show);
    const fallback = setTimeout(show, 1500);
    return () => {
      alive = false;
      clearTimeout(fallback);
    };
  }, []);

  useEffect(() => {
    posthog.capture("intro_viewed");
    // A timed sequence doesn't work with VoiceOver: go straight to welcome.
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => on && finish(true))
      .catch(() => {});
  }, [finish]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // The timeline: each beat fires its haptic with its visual, then schedules the next.
  useEffect(() => {
    beatRef.current = beat;
    if (beat < 0) return;
    const current = BEATS[beat];
    fireHaptic(current.haptic);

    dim.set(withTiming(current.dim ?? 0.38, { duration: 600, easing: EASE_IN_OUT }));
    if (current.kind === "big" && !reduced) {
      flash.set(0.55);
      flash.set(withTiming(0, { duration: 240, easing: EASE_OUT }));
    }

    timer.current = setTimeout(() => {
      if (beat + 1 < BEATS.length) setBeat(beat + 1);
      else finish(false);
    }, current.ms);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [beat, reduced, dim, flash, finish]);

  // "Ready?" breathes while it waits for the tap.
  useEffect(() => {
    if (started || reduced) {
      breath.set(1);
      return;
    }
    breath.set(withRepeat(withTiming(0.55, { duration: 1600, easing: EASE_IN_OUT }), -1, true));
  }, [started, reduced, breath]);

  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.get() }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.get() }));
  const breathStyle = useAnimatedStyle(() => ({ opacity: breath.get() }));

  const start = () => {
    if (started || !ready) return;
    setBeat(0);
  };

  const skip = () => {
    Haptics.selectionAsync().catch(() => {});
    finish(true);
  };

  const current = started ? BEATS[beat] : null;
  const enterLine = reduced ? FadeIn.duration(500) : LINE_ENTER;
  const exitLine = reduced ? FadeOut.duration(300) : FadeOut.duration(350);

  const renderText = (b: Beat, i: number) => {
    switch (b.kind) {
      case "line":
      case "italic":
        return (
          <Animated.Text
            key={i}
            entering={enterLine}
            exiting={exitLine}
            style={b.kind === "line" ? styles.line : styles.italic}
            maxFontSizeMultiplier={1.2}
          >
            {t(b.key!)}
          </Animated.Text>
        );
      case "stacc": {
        const o = STACC_OFFSETS[b.stacc ?? 0];
        return (
          <Text
            key={i}
            style={[styles.stacc, { transform: [{ translateX: o.x }, { translateY: o.y }] }]}
            maxFontSizeMultiplier={1.2}
          >
            {t(b.key!)}
          </Text>
        );
      }
      case "big":
        return (
          <Animated.Text
            key={i}
            entering={reduced ? FadeIn.duration(500) : BIG_ENTER}
            exiting={FadeOut.duration(300)}
            style={styles.big}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}
          >
            {t(b.key!)}
          </Animated.Text>
        );
      case "end":
        return (
          <View key={i} style={styles.end}>
            <Animated.Text entering={FadeIn.duration(1200)} style={styles.wordmark} maxFontSizeMultiplier={1.2}>
              everly
            </Animated.Text>
            <Animated.Text
              entering={FadeIn.duration(1000).delay(700)}
              style={styles.tagline}
              maxFontSizeMultiplier={1.2}
            >
              {t("intro.tagline")}
            </Animated.Text>
          </View>
        );
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />

      {current?.photo !== undefined && (
        <PhotoLayer key={current.photo} photo={current.photo} push={current.kind === "big"} />
      )}

      <Animated.View pointerEvents="none" style={[styles.fillAbs, styles.black, dimStyle]} />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(0,0,0,0.75)", "transparent"]}
        style={styles.vignetteTop}
      />
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", "rgba(0,0,0,0.85)"]}
        style={styles.vignetteBottom}
      />
      <Grain reduced={reduced} />

      <View pointerEvents="none" style={styles.textLayer}>
        {current && renderText(current, beat)}
      </View>

      <Animated.View pointerEvents="none" style={[styles.fillAbs, styles.white, flashStyle]} />

      {/* Gate: "Ready?" and the tap prompt; the whole screen is the button. */}
      {!started && (
        <Pressable
          style={styles.fillAbs}
          accessibilityRole="button"
          accessibilityLabel={t("intro.tapToBegin")}
          onPress={start}
        >
          {ready && (
            <Animated.View entering={FadeIn.duration(800)} style={styles.fillAbs}>
              <View style={styles.gateCenter}>
                <Animated.Text style={[styles.readyText, breathStyle]} maxFontSizeMultiplier={1.2}>
                  {t("intro.ready")}
                </Animated.Text>
              </View>
              <View style={[styles.pillWrap, { bottom: insets.bottom + 40 }]}>
                <View style={styles.pill}>
                  <Text style={styles.pillLabel} maxFontSizeMultiplier={1.2}>
                    {t("intro.tapToBegin")}
                  </Text>
                </View>
              </View>
            </Animated.View>
          )}
        </Pressable>
      )}

      {current?.kind !== "end" && (
        <Pressable
          style={[styles.skip, { top: insets.top + 10 }]}
          hitSlop={16}
          accessibilityRole="button"
          onPress={skip}
        >
          <Text style={styles.skipLabel} maxFontSizeMultiplier={1.2}>
            {t("intro.skip")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0A0908" },
  fill: { width: "100%", height: "100%" },
  fillAbs: { ...StyleSheet.absoluteFillObject },
  black: { backgroundColor: "#000" },
  white: { backgroundColor: "#fff", opacity: 0 },
  photo: { width: "100%", height: "100%" },
  vignetteTop: { position: "absolute", top: 0, left: 0, right: 0, height: "35%" },
  vignetteBottom: { position: "absolute", bottom: 0, left: 0, right: 0, height: "45%" },
  grain: {
    position: "absolute",
    left: 0,
    top: 0,
    opacity: 0.5,
    mixBlendMode: "overlay",
  },
  textLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  line: {
    fontFamily: "Cormorant-Light",
    fontSize: 31,
    lineHeight: 38,
    letterSpacing: 0.2,
    color: IVORY,
    textAlign: "center",
  },
  italic: {
    fontFamily: "Cormorant-LightItalic",
    fontSize: 52,
    lineHeight: 58,
    color: IVORY,
    textAlign: "center",
  },
  stacc: {
    fontFamily: "Cormorant-Medium",
    fontSize: 54,
    lineHeight: 60,
    letterSpacing: 1,
    color: IVORY,
    textAlign: "center",
    textTransform: "uppercase",
  },
  big: {
    width: "100%",
    fontFamily: "Cormorant-SemiBoldItalic",
    fontSize: 150,
    lineHeight: 170,
    letterSpacing: -4,
    color: IVORY,
    textAlign: "center",
    textTransform: "lowercase",
  },
  end: { alignItems: "center", gap: 10 },
  wordmark: { fontFamily: "Script", fontSize: 72, lineHeight: 90, color: IVORY },
  tagline: {
    fontFamily: "Cormorant-LightItalic",
    fontSize: 19,
    lineHeight: 24,
    color: "rgba(244,239,232,0.72)",
    textAlign: "center",
  },
  gateCenter: { flex: 1, justifyContent: "center", alignItems: "center" },
  readyText: {
    fontFamily: "Cormorant-LightItalic",
    fontSize: 38,
    lineHeight: 46,
    color: IVORY,
    textAlign: "center",
  },
  pillWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(244,239,232,0.35)",
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  pillLabel: {
    fontFamily: "Inter-Medium",
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 2.5,
    textTransform: "uppercase",
    color: "rgba(244,239,232,0.7)",
  },
  skip: { position: "absolute", right: 20 },
  skipLabel: {
    fontFamily: "Inter-Medium",
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 2,
    textTransform: "uppercase",
    color: "rgba(244,239,232,0.55)",
  },
});
