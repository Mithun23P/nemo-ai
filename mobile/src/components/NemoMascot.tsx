import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, fonts } from '../theme';
import { NemoMood } from '../types';

const ASSETS = {
  wave: require('../../assets/images/nemo-wave.png'),
  savings: require('../../assets/images/nemo-savings.png'),
  celebrate: require('../../assets/images/nemo-celebrate.png'),
  check: require('../../assets/images/nemo-check.png'),
};

interface NemoMascotProps {
  mood?: NemoMood;
  size?: number;
  showHalo?: boolean;
  showMoodChip?: boolean;
  onPress?: () => void;
  /** Increment this number to imperatively trigger Nemo's playful bounce + wiggle animation */
  bounceKey?: number;
  style?: ViewStyle;
  badgeText?: string;
}

export function NemoMascot({
  mood = 'wave',
  size = 140,
  showHalo = true,
  showMoodChip = true,
  onPress,
  bounceKey,
  style,
  badgeText,
}: NemoMascotProps) {
  // Continuous idle loops (all transform/opacity so useNativeDriver: true works smoothly)
  const floatAnim = useRef(new Animated.Value(0)).current;
  const breatheAnim = useRef(new Animated.Value(1)).current;
  const swayAnim = useRef(new Animated.Value(0)).current;
  const haloAnim = useRef(new Animated.Value(0)).current;
  const sparkleAnim = useRef(new Animated.Value(0)).current;

  // One-shot playful tap animation layered on top of idle animations
  const tapScaleAnim = useRef(new Animated.Value(1)).current;
  const tapWiggleAnim = useRef(new Animated.Value(0)).current;
  const tapHopAnim = useRef(new Animated.Value(0)).current;
  const lastBounceKey = useRef<number | undefined>(bounceKey);

  useEffect(() => {
    const isCelebrate = mood === 'celebrate';
    const isListening = mood === 'listening';
    const isThinking = mood === 'thinking';

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: isCelebrate ? -9 : isListening ? -7 : -5,
          duration: isCelebrate ? 650 : isThinking ? 1100 : 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: isCelebrate ? 650 : isThinking ? 1100 : 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, {
          toValue: isCelebrate ? 1.05 : isListening ? 1.04 : 1.03,
          duration: isCelebrate ? 700 : isThinking ? 1150 : 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breatheAnim, {
          toValue: 1,
          duration: isCelebrate ? 700 : isThinking ? 1150 : 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(swayAnim, {
          toValue: isThinking ? 1.15 : isCelebrate ? 1.4 : 0.65,
          duration: isCelebrate ? 580 : 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(swayAnim, {
          toValue: isThinking ? -1.15 : isCelebrate ? -1.4 : -0.65,
          duration: isCelebrate ? 580 : 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const haloLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(haloAnim, {
          toValue: 1,
          duration: isListening ? 900 : 2200,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(haloAnim, {
          toValue: 0,
          duration: isListening ? 900 : 2200,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const sparkleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sparkleAnim, {
          toValue: 1,
          duration: 1300,
          useNativeDriver: true,
        }),
        Animated.timing(sparkleAnim, {
          toValue: 0.25,
          duration: 1300,
          useNativeDriver: true,
        }),
      ])
    );

    floatLoop.start();
    breatheLoop.start();
    swayLoop.start();
    haloLoop.start();
    sparkleLoop.start();

    return () => {
      floatLoop.stop();
      breatheLoop.stop();
      swayLoop.stop();
      haloLoop.stop();
      sparkleLoop.stop();
    };
  }, [mood, floatAnim, breatheAnim, swayAnim, haloAnim, sparkleAnim]);

  const playFriendlyBounce = useCallback(() => {
    tapScaleAnim.setValue(1);
    tapWiggleAnim.setValue(0);
    tapHopAnim.setValue(0);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(tapScaleAnim, { toValue: 0.87, duration: 85, useNativeDriver: true }),
        Animated.spring(tapScaleAnim, { toValue: 1.14, friction: 3.5, tension: 160, useNativeDriver: true }),
        Animated.spring(tapScaleAnim, { toValue: 0.96, friction: 5, tension: 140, useNativeDriver: true }),
        Animated.spring(tapScaleAnim, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.timing(tapWiggleAnim, { toValue: -1, duration: 75, useNativeDriver: true }),
        Animated.timing(tapWiggleAnim, { toValue: 1, duration: 110, useNativeDriver: true }),
        Animated.timing(tapWiggleAnim, { toValue: -0.6, duration: 95, useNativeDriver: true }),
        Animated.timing(tapWiggleAnim, { toValue: 0.35, duration: 85, useNativeDriver: true }),
        Animated.spring(tapWiggleAnim, { toValue: 0, friction: 5, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.timing(tapHopAnim, { toValue: -10, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(tapHopAnim, { toValue: 0, friction: 4, tension: 120, useNativeDriver: true }),
      ]),
    ]).start();
  }, [tapScaleAnim, tapWiggleAnim, tapHopAnim]);

  useEffect(() => {
    if (bounceKey !== undefined && bounceKey !== lastBounceKey.current) {
      lastBounceKey.current = bounceKey;
      playFriendlyBounce();
    }
  }, [bounceKey, playFriendlyBounce]);

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    playFriendlyBounce();
    onPress?.();
  };

  const idleRotate = swayAnim.interpolate({
    inputRange: [-2, 2],
    outputRange: ['-5deg', '5deg'],
  });

  const tapRotate = tapWiggleAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-13deg', '13deg'],
  });

  const haloScale = haloAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, mood === 'listening' ? 1.22 : 1.09],
  });

  const haloOpacity = haloAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [mood === 'listening' ? 0.55 : 0.28, 0.08],
  });

  const source =
    mood === 'savings'
      ? ASSETS.savings
      : mood === 'celebrate'
        ? ASSETS.celebrate
        : mood === 'check' || mood === 'thinking'
          ? ASSETS.check
          : ASSETS.wave;

  const haloColor =
    mood === 'celebrate'
      ? '#FFE7A3'
      : mood === 'listening'
        ? colors.mintBright
        : mood === 'check' || mood === 'thinking'
          ? '#D6F5F0'
          : '#C5F5EC';

  const circleSize = Math.round(size * 0.96);

  const inner = (
    <View style={[styles.wrap, { width: size * 1.12, height: size * 1.12 }, style]}>
      {showHalo && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.halo,
            {
              width: circleSize * 1.08,
              height: circleSize * 1.08,
              borderRadius: circleSize,
              backgroundColor: haloColor,
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        />
      )}

      <Animated.View
        style={{
          transform: [
            { translateY: tapHopAnim },
            { rotate: tapRotate },
            { scale: tapScaleAnim },
          ],
        }}
      >
        <Animated.View
          style={[
            styles.avatarFrame,
            {
              width: circleSize,
              height: circleSize,
              borderRadius: circleSize / 2,
              transform: [
                { translateY: floatAnim },
                { rotate: idleRotate },
                { scale: breatheAnim },
              ],
            },
          ]}
        >
          <Image
            source={source}
            style={{ width: circleSize * 1.06, height: circleSize * 1.06 }}
            resizeMode="cover"
          />
        </Animated.View>
      </Animated.View>

      {showMoodChip && size >= 64 && (mood === 'thinking' || mood === 'listening' || mood === 'celebrate') && (
        <Animated.View
          style={[
            styles.moodChip,
            {
              opacity: sparkleAnim,
              backgroundColor:
                mood === 'listening'
                  ? colors.mintDeep
                  : mood === 'celebrate'
                    ? colors.gold
                    : colors.lavender,
            },
          ]}
        >
          <Text style={styles.moodChipText}>
            {mood === 'listening' ? '● Listening' : mood === 'celebrate' ? '✦ Yay!' : '•••'}
          </Text>
        </Animated.View>
      )}

      {badgeText ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeText}</Text>
        </View>
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={handlePress} accessibilityLabel="Nemo AI Companion">
        {inner}
      </Pressable>
    );
  }
  return inner;
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
  },
  avatarFrame: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF8F0',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#0A8B7C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 4,
  },
  moodChip: {
    position: 'absolute',
    top: 4,
    right: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  moodChipText: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 10,
  },
  badge: {
    position: 'absolute',
    bottom: 2,
    backgroundColor: colors.ink,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 99,
  },
  badgeText: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 10,
  },
});
