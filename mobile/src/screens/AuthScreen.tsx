import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CURRENCIES } from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius } from '../theme';
import { CurrencyCode } from '../types';
import { NemoMascot } from '../components/NemoMascot';
import { Card, InputField, PillButton } from '../components/UI';

export function AuthScreen() {
  const { authMode, setAuthMode, setRoute, login, register, loginDemo } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('USD');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSignup = authMode === 'signup';

  const handleSubmit = async () => {
    setError('');
    if (isSignup && name.trim().length < 2) {
      setError('Please enter your name so Nemo knows how to greet you.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Please use a password with at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        await register(name.trim(), email.trim(), password, selectedCurrency);
      } else {
        await login(email.trim(), password);
      }
    } catch (err: any) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setSubmitting(true);
    try {
      await loginDemo();
    } catch (err: any) {
      setError(err?.message || 'Could not reach Nemo backend server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          <View style={styles.topBar}>
            <Pressable onPress={() => setRoute('splash')} style={styles.backBtn} hitSlop={8}>
              <Ionicons name="arrow-back" size={20} color={colors.ink} />
            </Pressable>
            <View style={styles.modeSwitch}>
              <Pressable
                onPress={() => { setAuthMode('signup'); setError(''); }}
                style={[styles.modePill, isSignup && styles.modePillActive]}
              >
                <Text style={[styles.modeText, isSignup && styles.modeTextActive]}>Sign up</Text>
              </Pressable>
              <Pressable
                onPress={() => { setAuthMode('login'); setError(''); }}
                style={[styles.modePill, !isSignup && styles.modePillActive]}
              >
                <Text style={[styles.modeText, !isSignup && styles.modeTextActive]}>Log in</Text>
              </Pressable>
            </View>
            <View style={{ width: 38 }} />
          </View>

          <View style={styles.mascotWrap}>
            <NemoMascot mood={isSignup ? 'wave' : 'savings'} size={112} />
            <Text style={styles.heading}>
              {isSignup ? 'Create your space' : 'Welcome back'}
            </Text>
            <Text style={styles.subheading}>
              {isSignup
                ? 'Simple, private, and ready in 2 minutes. No bank login required.'
                : 'Pick up right where you and Nemo left off.'}
            </Text>
          </View>

          <Card style={styles.formCard}>
            {isSignup ? (
              <InputField
                label="Your name"
                placeholder="e.g., Aarav Sharma"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
              />
            ) : null}

            <InputField
              label="Email address"
              placeholder="you@email.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <InputField
              label="Password"
              placeholder="At least 6 characters"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
              rightIcon={showPass ? 'eye-off-outline' : 'eye-outline'}
              onRightPress={() => setShowPass(!showPass)}
            />

            {isSignup ? (
              <View style={{ marginBottom: 14 }}>
                <Text style={styles.currLabel}>Preferred currency</Text>
                <View style={styles.currRow}>
                  {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => {
                    const active = selectedCurrency === code;
                    return (
                      <Pressable
                        key={code}
                        onPress={() => setSelectedCurrency(code)}
                        style={[styles.currChip, active && styles.currChipActive]}
                      >
                        <Text style={[styles.currText, active && styles.currTextActive]}>
                          {CURRENCIES[code].symbol} {code}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errBox}>
                <Ionicons name="alert-circle" size={16} color={colors.coral} style={{ marginRight: 6 }} />
                <Text style={styles.errText}>{error}</Text>
              </View>
            ) : null}

            <PillButton
              label={isSignup ? 'Create my free account' : 'Sign in to Nemo'}
              loading={submitting}
              onPress={handleSubmit}
              style={{ marginTop: 4 }}
            />
          </Card>

          <View style={styles.noteBox}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.mintDeep} style={{ marginRight: 8 }} />
            <Text style={styles.noteText}>
              Your financial profile stays in your local prototype database — no real card or bank credentials needed.
            </Text>
          </View>

          <Pressable onPress={handleDemo} style={styles.demoLink}>
            <Text style={styles.demoLinkText}>Quick test? Sign in as demo user (Maya Chen) →</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  modePill: {
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  modePillActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  modeText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.muted,
  },
  modeTextActive: {
    color: colors.ink,
  },
  mascotWrap: {
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 18,
  },
  heading: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.ink,
    marginTop: 6,
  },
  subheading: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
    lineHeight: 19,
  },
  formCard: {
    padding: 20,
  },
  currLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.inkSoft,
    marginBottom: 8,
  },
  currRow: {
    flexDirection: 'row',
    gap: 8,
  },
  currChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  currChipActive: {
    borderColor: colors.mint,
    backgroundColor: colors.mintSoft,
  },
  currText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  currTextActive: {
    color: colors.mintDeep,
  },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.coralSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    marginBottom: 10,
  },
  errText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.coral,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mintSoft,
    borderRadius: radius.lg,
    padding: 13,
    marginTop: 14,
  },
  noteText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.mintDeep,
    lineHeight: 17,
  },
  demoLink: {
    marginTop: 16,
    alignItems: 'center',
  },
  demoLinkText: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.mintDeep,
  },
});
