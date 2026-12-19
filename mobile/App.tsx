import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import {
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/nunito';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/context/AppContext';
import { colors, fonts, radius, shadow } from './src/theme';
import { TabKey } from './src/types';
import { NemoMascot } from './src/components/NemoMascot';
import { StatementModal } from './src/components/StatementModal';
import { ToastBar } from './src/components/UI';
import { SplashScreen } from './src/screens/SplashScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { MoneyScreen } from './src/screens/MoneyScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

function BottomTabBar() {
  const { activeTab, setActiveTab } = useApp();
  const insets = useSafeAreaInsets();
  const [nemoTapCount, setNemoTapCount] = useState(0);

  const items: { key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
    { key: 'money', label: 'Money', icon: 'wallet-outline', activeIcon: 'wallet' },
    { key: 'chat', label: 'Nemo', icon: 'sparkles-outline', activeIcon: 'sparkles' },
    { key: 'plan', label: 'Plan', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
    { key: 'settings', label: 'Profile', icon: 'person-outline', activeIcon: 'person' },
  ];

  return (
    <View style={[styles.tabOuter, { bottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.tabBar}>
        {items.map((item) => {
          const active = activeTab === item.key;
          if (item.key === 'chat') {
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  if (Platform.OS !== 'web') {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  }
                  setNemoTapCount((n) => n + 1);
                  setActiveTab('chat');
                }}
                style={[styles.centerTabBtn, active && styles.centerTabActive]}
                accessibilityLabel="Ask Nemo AI"
              >
                <NemoMascot
                  mood={active ? 'celebrate' : 'wave'}
                  size={44}
                  showHalo={false}
                  showMoodChip={false}
                  bounceKey={nemoTapCount}
                />
              </Pressable>
            );
          }
          return (
            <Pressable
              key={item.key}
              onPress={() => setActiveTab(item.key)}
              style={styles.tabItem}
              hitSlop={6}
            >
              <Ionicons
                name={active ? item.activeIcon : item.icon}
                size={21}
                color={active ? colors.mintDeep : colors.faint}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function AppRouter() {
  const { route, activeTab, toast } = useApp();
  const { width } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && width > 560;

  let content: React.ReactNode;
  if (route === 'loading') {
    content = (
      <View style={styles.loadingWrap}>
        <NemoMascot mood="wave" size={140} />
        <Text style={styles.loadBrand}>nemo</Text>
        <ActivityIndicator color={colors.mint} style={{ marginTop: 14 }} />
      </View>
    );
  } else if (route === 'splash') {
    content = <SplashScreen />;
  } else if (route === 'auth') {
    content = <AuthScreen />;
  } else if (route === 'onboarding') {
    content = <OnboardingScreen />;
  } else {
    content = (
      <View style={{ flex: 1 }}>
        {activeTab === 'home' ? <DashboardScreen /> : null}
        {activeTab === 'money' ? <MoneyScreen /> : null}
        {activeTab === 'chat' ? <ChatScreen /> : null}
        {activeTab === 'plan' ? <PlanScreen /> : null}
        {activeTab === 'settings' ? <SettingsScreen /> : null}
        <BottomTabBar />
        <StatementModal />
      </View>
    );
  }

  return (
    <View style={[styles.outerBg, isWideWeb && styles.outerBgWeb]}>
      <View style={[styles.phoneShell, isWideWeb && styles.phoneShellWeb]}>
        {content}
        {toast ? <ToastBar message={toast.message} tone={toast.tone} /> : null}
      </View>
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Nunito_400Regular,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });

  if (!fontsLoaded) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator color={colors.mint} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" backgroundColor={colors.bg} />
      <AppProvider>
        <AppRouter />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  outerBg: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  outerBgWeb: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F6F5',
    paddingVertical: 18,
  },
  phoneShell: {
    flex: 1,
    width: '100%',
    backgroundColor: colors.bg,
  },
  phoneShellWeb: {
    maxWidth: 430,
    maxHeight: 880,
    borderRadius: 34,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E1ECE9',
    ...shadow.card,
  },
  loadingWrap: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadBrand: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    color: colors.ink,
    marginTop: 8,
  },
  tabOuter: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    width: '100%',
    height: 64,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadow.card,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  tabLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    color: colors.faint,
    marginTop: 2,
  },
  tabLabelActive: {
    color: colors.mintDeep,
  },
  centerTabBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginTop: -22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.mintBorder,
    ...shadow.mint,
  },
  centerTabActive: {
    borderColor: colors.mint,
    transform: [{ scale: 1.05 }],
  },
});
