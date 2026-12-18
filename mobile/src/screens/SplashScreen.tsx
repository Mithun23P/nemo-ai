import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius, shadow } from '../theme';
import { NemoMood } from '../types';
import { NemoMascot } from '../components/NemoMascot';
import { PillButton } from '../components/UI';

const SLIDES: { mood: NemoMood; tag: string; title: string; body: string; chips: string[] }[] = [
  {
    mood: 'wave',
    tag: 'MEET NEMO',
    title: 'Your calm money buddy for every paycheck.',
    body: 'See what you earn, where it goes, and how much you can comfortably spend — without spreadsheets or guilt.',
    chips: ['Clear cash flow', 'Friendly tone', 'Voice or manual'],
  },
  {
    mood: 'savings',
    tag: 'SMART SNAPSHOT',
    title: 'Scan a bank statement in seconds.',
    body: 'Upload a PDF or CSV and Nemo organizes transactions, detects subscriptions, and tracks savings goals automatically.',
    chips: ['PDF & CSV extraction', 'Subscription alerts', 'Actual vs estimate'],
  },
  {
    mood: 'celebrate',
    tag: 'CONTEXT-AWARE AI',
    title: 'Ask Nemo before you spend.',
    body: '“Can I afford a $250 weekend trip?” Nemo answers with your real numbers, budget status, and goal impact.',
    chips: ['Live balance math', 'Budget coaching', 'Saved chat history'],
  },
];

export function SplashScreen() {
  const { setRoute, setAuthMode, loginDemo, showToast } = useApp();
  const [slideIdx, setSlideIdx] = useState(0);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const slide = SLIDES[slideIdx];

  const handleDemo = async () => {
    setLoadingDemo(true);
    try {
      await loginDemo();
    } catch (err: any) {
      showToast(err?.message || 'Backend not reachable yet', 'coral');
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <LinearGradient colors={['#FFF8EE', '#F1FCF9', '#FFF9F1']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          <View style={styles.brandRow}>
            <View style={styles.brandDot}>
              <Ionicons name="sparkles" size={14} color="#FFFFFF" />
            </View>
            <Text style={styles.brandName}>nemo</Text>
            <View style={styles.betaPill}>
              <Text style={styles.betaText}>AI COMPANION</Text>
            </View>
          </View>

          <View style={styles.heroCenter}>
            <NemoMascot
              mood={slide.mood}
              size={146}
              onPress={() => setSlideIdx((slideIdx + 1) % SLIDES.length)}
            />
            <Text style={styles.tapHint}>Tap Nemo to say hi</Text>
          </View>

          <View style={styles.copyCard}>
            <Text style={styles.tag}>{slide.tag}</Text>
            <Text style={styles.title}>{slide.title}</Text>
            <Text style={styles.body}>{slide.body}</Text>

            <View style={styles.chipRow}>
              {slide.chips.map((c) => (
                <View key={c} style={styles.chip}>
                  <Ionicons name="checkmark-circle" size={13} color={colors.mintDeep} style={{ marginRight: 4 }} />
                  <Text style={styles.chipText}>{c}</Text>
                </View>
              ))}
            </View>

            <View style={styles.dots}>
              {SLIDES.map((_, i) => (
                <Pressable key={i} onPress={() => setSlideIdx(i)} hitSlop={8}>
                  <View style={[styles.dot, i === slideIdx && styles.dotActive]} />
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.ctaStack}>
            <PillButton
              label="Get started free"
              icon="arrow-forward"
              onPress={() => {
                setAuthMode('signup');
                setRoute('auth');
              }}
            />
            <PillButton
              label="I already have an account"
              variant="outline"
              onPress={() => {
                setAuthMode('login');
                setRoute('auth');
              }}
            />
            <Pressable onPress={handleDemo} disabled={loadingDemo} style={styles.demoBtn}>
              <Ionicons name="play-circle-outline" size={17} color={colors.mintDeep} style={{ marginRight: 6 }} />
              <Text style={styles.demoText}>
                {loadingDemo ? 'Opening Maya’s demo workspace…' : 'Explore live demo workspace'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandDot: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  brandName: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  betaPill: {
    marginLeft: 10,
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  betaText: {
    fontFamily: fonts.extraBold,
    fontSize: 9.5,
    color: colors.mintDeep,
    letterSpacing: 0.6,
  },
  heroCenter: {
    alignItems: 'center',
    marginVertical: 4,
  },
  tapHint: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 2,
  },
  copyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xxl,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadow.card,
  },
  tag: {
    fontFamily: fonts.extraBold,
    fontSize: 10.5,
    color: colors.mintDeep,
    letterSpacing: 1,
    marginBottom: 5,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    lineHeight: 27,
    color: colors.ink,
  },
  body: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.inkSoft,
    marginTop: 6,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 11,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  chipText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.mintDeep,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    gap: 7,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.mint,
  },
  ctaStack: {
    marginTop: 12,
    gap: 8,
  },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  demoText: {
    fontFamily: fonts.extraBold,
    fontSize: 13.5,
    color: colors.mintDeep,
  },
});
