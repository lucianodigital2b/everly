import React, { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

export const TYPEWRITER_CHAR_MS = 55;

/** How long `text` takes to type out, start delay included. */
export function typewriterDuration(text: string, delay = 0) {
  return delay + Array.from(text).length * TYPEWRITER_CHAR_MS;
}

/**
 * Types `text` out one character at a time. The untyped rest is laid out but
 * transparent, so the line breaks and centring are final from the first frame
 * and nothing shifts as the letters land. Reduced motion shows it whole.
 */
export function TypewriterText({
  text,
  style,
  delay = 0,
  maxFontSizeMultiplier,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  delay?: number;
  maxFontSizeMultiplier?: number;
}) {
  const reduced = useReducedMotion();
  const chars = Array.from(text);
  const [count, setCount] = useState(reduced ? chars.length : 0);

  useEffect(() => {
    if (reduced) {
      setCount(chars.length);
      return;
    }
    setCount(0);
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      interval = setInterval(() => {
        setCount((c) => {
          if (c + 1 >= chars.length && interval) clearInterval(interval);
          return Math.min(c + 1, chars.length);
        });
      }, TYPEWRITER_CHAR_MS);
    }, delay);
    return () => {
      clearTimeout(start);
      if (interval) clearInterval(interval);
    };
  }, [text, delay, reduced]);

  return (
    <Text style={style} maxFontSizeMultiplier={maxFontSizeMultiplier} accessibilityLabel={text}>
      {chars.slice(0, count).join('')}
      <Text style={{ color: 'transparent', textShadowColor: 'transparent' }}>
        {chars.slice(count).join('')}
      </Text>
    </Text>
  );
}
