import React, { useEffect, useRef } from 'react';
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
  style?: ViewStyle;
  badgeText?: string;
}

export function NemoMascot({
  mood = 'wave',
  size = 140,
  showHalo = true,
  showMoodChip = true,
  onPress,
  style,
  badgeText,
}: NemoMascotProps) {
  const floatAnim = useRef(new Animated.Value(0)).current;
  const swayAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const haloAnim = useRef(new Animated.Value(0)).current;
  const sparkleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    const isCelebrate = mood === 'celebrate';
    const isListening = mood === 'listening';
    const isThinking = mood === 'thinking';

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: isCelebrate ? -10 : isListening ? -7 : -5,
          duration: isCelebrate ? 650 : isThinking ? 1100 : 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: isCelebrate ? 650 : isThinking ? 1100 : 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(swayAnim, {
          toValue: isThinking ? 1.2 : isCelebrate ? 1.5 : 0.7,
          duration: isCelebrate ? 550 : 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: useNative,
        }),
        Animated.timing(swayAnim, {
          toValue: isThinking ? -1.2 : isCelebrate ? -1.5 : -0.7,
          duration: isCelebrate ? 550 : 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: useNative,
        }),
      ])
    );

    const haloLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(haloAnim, {
          toValue: 1,
          duration: isListening ? 900 : 2200,
          easing: Easing.out(Easing.ease),
          useNativeDriver: useNative,
        }),
        Animated.timing(haloAnim, {
          toValue: 0,
          duration: isListening ? 900 : 2200,
          easing: Easing.in(Easing.ease),
          useNativeDriver: useNative,
        }),
      ])
    );

    const sparkleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sparkleAnim, {
          toValue: 1,
          duration: 1400,
          useNativeDriver: useNative,
        }),
        Animated.timing(sparkleAnim, {
          toValue: 0.2,
          duration: 1400,
          useNativeDriver: useNative,
        }),
      ])
    );

    floatLoop.start();
    swayLoop.start();
    haloLoop.start();
    sparkleLoop.start();

    return () => {
      floatLoop.stop();
      swayLoop.stop();
      haloLoop.stop();
      sparkleLoop.stop();
    };
  }, [mood, floatAnim, swayAnim, haloAnim, sparkleAnim]);

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.9, duration: 90, useNativeDriver: Platform.OS !== 'web' }),
      Animated.spring(scaleAnim, { toValue: 1.08, friction: 3, tension: 120, useNativeDriver: Platform.OS !== 'web' }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 5, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
    onPress?.();
  };

  const rotate = swayAnim.interpolate({
    inputRange: [-2, 2],
    outputRange: ['-6deg', '6deg'],
  });

  const haloScale = haloAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, mood === 'listening' ? 1.2 : 1.08],
  });

  const haloOpacity = haloAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [mood === 'listening' ? 0.55 : 0.26, 0.08],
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
        style={[
          styles.avatarFrame,
          {
            width: circleSize,
            height: circleSize,
            borderRadius: circleSize / 2,
            transform: [
              { translateY: floatAnim },
              { rotate },
              { scale: scaleAnim },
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
