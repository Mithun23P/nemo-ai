import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { apiRequest } from '../api';
import {
  AGE_RANGES,
  CHALLENGE_OPTIONS,
  CURRENCIES,
  EMPLOYMENT_OPTIONS,
  EXPENSE_CATEGORIES,
  GOAL_OPTIONS,
  INCOME_SOURCES,
  PAY_FREQUENCIES,
  formatMoney,
  toMonthly,
} from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius, shadow } from '../theme';
import { NemoMascot } from '../components/NemoMascot';
import { StatementUploadPanel } from '../components/StatementModal';
import { Badge, Card, InputField, PillButton, ProvenancePill } from '../components/UI';

const STEP_TITLES = [
  'Tell me a bit about you',
  'What do you usually take home?',
  'What does a normal month need?',
  'Savings & regular commitments',
  'What would you like help with?',
  'What feels hardest right now?',
  'Optional: scan a bank statement',
  'Here’s your money picture',
];

const VOICE_PROMPTS = [
  'Tell me your name, age, and what kind of work you do.',
  'How much do you take home, how often, and from what sources?',
  'Roughly what do you spend monthly on rent, groceries, bills, and fun?',
  'How much do you have saved right now, and do you have any debt?',
  'What financial goals matter most to you right now?',
  'What feels hardest about managing your money today?',
  'You can upload a bank statement PDF or CSV here, or say skip to finish.',
  'Review everything below and jump to your dashboard when ready!',
];

const SAMPLE_VOICE_SCRIPTS = [
  "I'm Maya, 27, working as a product designer. I earn $4,800 a month and spend around $1,450 on rent, $420 on groceries, $160 on utilities, $65 on subscriptions, and $220 on shopping. I have $5,200 saved and my goal is to build savings.",
  'I make $2,400 every two weeks, rent is $1,500, groceries $380, transport $120, dining $180, debt $3,000.',
];

export function OnboardingScreen() {
  const {
    user,
    profile,
    currency,
    setRoute,
    setActiveTab,
    editingOnboarding,
    setEditingOnboarding,
    applySnapshot,
    updateUserProfile,
    showToast,
  } = useApp();

  const [step, setStep] = useState(editingOnboarding ? 0 : Math.min(profile?.onboardingStep || 0, 7));
  const [mode, setMode] = useState<'manual' | 'voice'>(profile?.onboardingMode || 'manual');
  const [saving, setSaving] = useState(false);

  // Personal
  const [name, setName] = useState(user?.name || '');
  const [ageRange, setAgeRange] = useState(profile?.ageRange || '');
  const [employmentStatus, setEmploymentStatus] = useState(profile?.employmentStatus || 'employed');
  const [occupation, setOccupation] = useState(profile?.occupation || '');

  // Income
  const [incomeAmount, setIncomeAmount] = useState(
    profile?.estimatedMonthlyIncome ? String(profile.estimatedMonthlyIncome) : ''
  );
  const [payFrequency, setPayFrequency] = useState(profile?.payFrequency || 'monthly');
  const [primarySource, setPrimarySource] = useState(profile?.primaryIncomeSource || 'salary');
  const [additionalSources, setAdditionalSources] = useState<string[]>(profile?.additionalIncomeSources || []);

  // Expenses (blank != 0)
  const [expenses, setExpenses] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(profile?.estimatedExpenses || {})) {
      if (v > 0) out[k] = String(v);
    }
    return out;
  });

  // Savings & debt
  const [currentSavings, setCurrentSavings] = useState(profile?.currentSavings ? String(profile.currentSavings) : '');
  const [existingDebt, setExistingDebt] = useState(profile?.existingDebt ? String(profile.existingDebt) : '');
  const [monthlyDebt, setMonthlyDebt] = useState(profile?.monthlyDebtRepayment ? String(profile.monthlyDebtRepayment) : '');
  const [otherCommitments, setOtherCommitments] = useState(profile?.otherCommitments ? String(profile.otherCommitments) : '');

  // Goals & challenges
  const [goals, setGoals] = useState<string[]>(profile?.goals || []);
  const [challenges, setChallenges] = useState<string[]>(profile?.challenges || []);

  // Statement import tracking
  const [importedStmtCount, setImportedStmtCount] = useState(0);
  const [importedSummary, setImportedSummary] = useState<{ totalIncome: number; totalExpenses: number } | null>(null);

  // Voice state
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);

  const sym = CURRENCIES[currency].symbol;

  useEffect(() => {
    if (mode === 'voice' && speakEnabled && Platform.OS !== 'web') {
      Speech.stop();
      Speech.speak(VOICE_PROMPTS[step], { rate: 1.0 });
    }
    return () => {
      if (Platform.OS !== 'web') Speech.stop();
    };
  }, [step, mode, speakEnabled]);

  const numericExpenses: Record<string, number> = {};
  let totalEstExpenses = 0;
  let filledExpenseCount = 0;
  for (const cat of EXPENSE_CATEGORIES.filter((c) => c.id !== 'debt')) {
    const val = parseFloat((expenses[cat.id] || '').replace(/[^0-9.]/g, ''));
    if (Number.isFinite(val) && val > 0) {
      numericExpenses[cat.id] = val;
      totalEstExpenses += val;
      filledExpenseCount++;
    }
  }
  const debtRepayNum = parseFloat(monthlyDebt) || 0;
  if (debtRepayNum > 0) {
    numericExpenses.debt = debtRepayNum;
    totalEstExpenses += debtRepayNum;
  }

  const monthlyIncomeNum = toMonthly(parseFloat(incomeAmount) || 0, payFrequency);
  const estLeft = monthlyIncomeNum - totalEstExpenses;

  const buildPayload = (completed = false, nextStep = step) => ({
    name: name.trim() || user?.name,
    ageRange,
    employmentStatus,
    occupation: occupation.trim(),
    primaryIncomeSource: primarySource,
    additionalIncomeSources: additionalSources,
    payFrequency,
    estimatedMonthlyIncome: monthlyIncomeNum > 0 ? monthlyIncomeNum : null,
    estimatedExpenses: numericExpenses,
    currentSavings: parseFloat(currentSavings) || 0,
    existingDebt: parseFloat(existingDebt) || 0,
    monthlyDebtRepayment: debtRepayNum,
    otherCommitments: parseFloat(otherCommitments) || 0,
    goals,
    challenges,
    onboardingStep: nextStep,
    onboardingMode: mode,
    completed,
  });

  const persistProgress = async (nextStep: number, completed = false) => {
    setSaving(true);
    try {
      const res = await apiRequest('/api/onboarding', {
        method: 'PUT',
        body: JSON.stringify(buildPayload(completed, nextStep)),
      });
      if (res.user && res.profile) updateUserProfile(res.user, res.profile);
      if (res.snapshot) applySnapshot(res.snapshot);
      if (completed) {
        setEditingOnboarding(false);
        setActiveTab('home');
        setRoute('main');
        showToast('Your Nemo workspace is ready!', 'mint');
      } else {
        setStep(nextStep);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not save progress', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const toggleMulti = (arr: string[], setter: (v: string[]) => void, item: string) => {
    setter(arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item]);
  };

  const startVoiceListen = () => {
    setVoiceFeedback('');
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SR) {
        const rec = new SR();
        rec.lang = 'en-US';
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        setListening(true);
        rec.onresult = (ev: any) => {
          const text = Array.from(ev.results).map((r: any) => r[0].transcript).join(' ');
          setTranscript(text);
        };
        rec.onerror = () => {
          setListening(false);
          setVoiceFeedback('Microphone unavailable — you can type or tap a sample spoken answer below.');
        };
        rec.onend = () => setListening(false);
        rec.start();
        return;
      }
    }
    setListening((prev) => !prev);
    if (!listening) {
      setVoiceFeedback('Speak naturally or tap a sample voice script below, then press “Fill my profile”.');
    }
  };

  const applyVoiceTranscript = async (textOverride?: string) => {
    const raw = (textOverride ?? transcript).trim();
    if (!raw) return;
    setTranscript(raw);
    setVoiceBusy(true);
    try {
      const res = await apiRequest<{
        extracted: any;
        detectedCount: number;
        summary: string;
      }>('/api/onboarding/voice-parse', {
        method: 'POST',
        body: JSON.stringify({ transcript: raw, currentStep: step }),
      });
      const e = res.extracted || {};
      if (e.name) setName(e.name);
      if (e.ageRange) setAgeRange(e.ageRange);
      if (e.employmentStatus) setEmploymentStatus(e.employmentStatus);
      if (e.occupation) setOccupation(e.occupation);
      if (e.incomeAmount) setIncomeAmount(String(e.incomeAmount));
      if (e.payFrequency) setPayFrequency(e.payFrequency);
      if (e.estimatedExpenses) {
        setExpenses((prev) => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(e.estimatedExpenses)) {
            next[k] = String(v);
          }
          return next;
        });
      }
      if (e.currentSavings !== undefined) setCurrentSavings(String(e.currentSavings));
      if (e.existingDebt !== undefined) setExistingDebt(String(e.existingDebt));
      if (e.goals?.length) setGoals((prev) => Array.from(new Set([...prev, ...e.goals])));
      if (e.challenges?.length) setChallenges((prev) => Array.from(new Set([...prev, ...e.challenges])));
      setVoiceFeedback(res.summary);
      if (res.detectedCount > 0) {
        showToast(`Filled ${res.detectedCount} fields from voice!`, 'mint');
      }
    } catch (err: any) {
      setVoiceFeedback(err?.message || 'Could not parse voice input.');
    } finally {
      setVoiceBusy(false);
    }
  };

  const progressPct = ((step + 1) / STEP_TITLES.length) * 100;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (step > 0) setStep(step - 1);
            else if (editingOnboarding) {
              setEditingOnboarding(false);
              setRoute('main');
            }
          }}
          style={styles.iconBtn}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </Pressable>

        <View style={styles.modeToggle}>
          <Pressable
            onPress={() => setMode('manual')}
            style={[styles.modePill, mode === 'manual' && styles.modePillActive]}
          >
            <Ionicons name="list-outline" size={14} color={mode === 'manual' ? colors.mintDeep : colors.muted} />
            <Text style={[styles.modeLabel, mode === 'manual' && styles.modeLabelActive]}>Manual</Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('voice')}
            style={[styles.modePill, mode === 'voice' && styles.modePillActive]}
          >
            <Ionicons name="mic-outline" size={14} color={mode === 'voice' ? colors.mintDeep : colors.muted} />
            <Text style={[styles.modeLabel, mode === 'voice' && styles.modeLabelActive]}>Voice</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => persistProgress(step, editingOnboarding)}
          hitSlop={8}
          style={styles.saveExitBtn}
        >
          <Text style={styles.saveExitText}>{editingOnboarding ? 'Done' : 'Save'}</Text>
        </Pressable>
      </View>

      <View style={styles.progWrap}>
        <View style={styles.progTrack}>
          <View style={[styles.progFill, { width: `${progressPct}%` }]} />
        </View>
        <Text style={styles.stepLabel}>
          Step {step + 1} of {STEP_TITLES.length}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {mode === 'voice' ? (
          <Card style={styles.voiceCard}>
            <View style={styles.voiceTop}>
              <NemoMascot mood={listening ? 'listening' : voiceBusy ? 'thinking' : 'wave'} size={94} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <View style={styles.voiceHeadRow}>
                  <Badge label="VOICE MODE" tone="mint" />
                  <Pressable onPress={() => setSpeakEnabled(!speakEnabled)} hitSlop={8}>
                    <Ionicons
                      name={speakEnabled ? 'volume-high' : 'volume-mute-outline'}
                      size={18}
                      color={speakEnabled ? colors.mintDeep : colors.muted}
                    />
                  </Pressable>
                </View>
                <Text style={styles.voicePrompt}>{VOICE_PROMPTS[step]}</Text>
              </View>
            </View>

            <Pressable
              onPress={startVoiceListen}
              style={[styles.micBtn, listening && styles.micBtnActive]}
            >
              <Ionicons name={listening ? 'stop' : 'mic'} size={22} color="#FFFFFF" />
              <Text style={styles.micBtnText}>
                {listening ? 'Listening… Tap to stop' : 'Tap to speak with Nemo'}
              </Text>
            </Pressable>

            <TextInput
              value={transcript}
              onChangeText={setTranscript}
              placeholder="Your spoken answer appears here — or type naturally (e.g. “I earn $4,500 a month and rent is $1,400”)."
              placeholderTextColor={colors.faint}
              multiline
              style={styles.transcriptBox}
            />

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <PillButton
                label="Fill my profile"
                icon="sparkles-outline"
                small
                loading={voiceBusy}
                disabled={!transcript.trim()}
                onPress={() => applyVoiceTranscript()}
                style={{ flex: 1 }}
              />
              <PillButton
                label="Try sample"
                variant="secondary"
                small
                onPress={() => applyVoiceTranscript(SAMPLE_VOICE_SCRIPTS[step % SAMPLE_VOICE_SCRIPTS.length])}
              />
            </View>

            {voiceFeedback ? (
              <Text style={styles.voiceFeedback}>{voiceFeedback}</Text>
            ) : null}
          </Card>
        ) : null}

        <Text style={styles.title}>{STEP_TITLES[step]}</Text>

        {/* STEP 0: PERSONAL */}
        {step === 0 ? (
          <View>
            <Text style={styles.subtitle}>This helps Nemo tailor suggestions — no labels, just context.</Text>
            <InputField label="First name" placeholder="What should Nemo call you?" value={name} onChangeText={setName} />

            <Text style={styles.fieldLabel}>Age range</Text>
            <View style={styles.chipWrap}>
              {AGE_RANGES.map((a) => (
                <Pressable key={a} onPress={() => setAgeRange(a)} style={[styles.chip, ageRange === a && styles.chipActive]}>
                  <Text style={[styles.chipText, ageRange === a && styles.chipTextActive]}>{a}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Employment status</Text>
            <View style={{ gap: 10 }}>
              {EMPLOYMENT_OPTIONS.map((opt) => {
                const active = employmentStatus === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setEmploymentStatus(opt.id)}
                    style={[styles.optionCard, active && styles.optionCardActive]}
                  >
                    <View style={[styles.optIcon, { backgroundColor: opt.bg }]}>
                      <Ionicons name={opt.icon as any} size={20} color={opt.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optTitle}>{opt.label}</Text>
                      <Text style={styles.optDesc}>{opt.desc}</Text>
                    </View>
                    {active ? <Ionicons name="checkmark-circle" size={22} color={colors.mint} /> : null}
                  </Pressable>
                );
              })}
            </View>

            <InputField
              label="Occupation (optional)"
              placeholder="e.g., Product designer, Nurse, Student"
              value={occupation}
              onChangeText={setOccupation}
              containerStyle={{ marginTop: 16 }}
            />
          </View>
        ) : null}

        {/* STEP 1: INCOME */}
        {step === 1 ? (
          <View>
            <Text style={styles.subtitle}>After tax is easiest. Nemo converts this to a monthly picture automatically.</Text>
            <Card style={{ padding: 20, marginBottom: 14 }}>
              <Text style={styles.fieldLabel}>Take-home amount</Text>
              <View style={styles.bigAmountRow}>
                <Text style={styles.bigSym}>{sym}</Text>
                <TextInput
                  value={incomeAmount}
                  onChangeText={setIncomeAmount}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.faint}
                  style={styles.bigAmountInput}
                />
              </View>

              <View style={styles.freqGrid}>
                {PAY_FREQUENCIES.map((f) => (
                  <Pressable
                    key={f.id}
                    onPress={() => setPayFrequency(f.id)}
                    style={[styles.freqPill, payFrequency === f.id && styles.freqPillActive]}
                  >
                    <Text style={[styles.freqText, payFrequency === f.id && styles.freqTextActive]}>{f.label}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.equivBox}>
                <Ionicons name="sparkles-outline" size={16} color={colors.mintDeep} style={{ marginRight: 6 }} />
                <Text style={styles.equivText}>
                  {monthlyIncomeNum > 0
                    ? `About ${formatMoney(monthlyIncomeNum, currency)} in a typical month`
                    : 'Enter an amount to see your monthly equivalent'}
                </Text>
              </View>
            </Card>

            <Text style={styles.fieldLabel}>Primary income source</Text>
            <View style={styles.chipWrap}>
              {INCOME_SOURCES.map((s) => (
                <Pressable key={s.id} onPress={() => setPrimarySource(s.id)} style={[styles.chip, primarySource === s.id && styles.chipActive]}>
                  <Text style={[styles.chipText, primarySource === s.id && styles.chipTextActive]}>{s.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Any additional income sources?</Text>
            <View style={styles.chipWrap}>
              {INCOME_SOURCES.filter((s) => s.id !== primarySource).map((s) => {
                const active = additionalSources.includes(s.id);
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => toggleMulti(additionalSources, setAdditionalSources, s.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* STEP 2: EXPENSES */}
        {step === 2 ? (
          <View>
            <Text style={styles.subtitle}>Blank lines aren’t treated as {sym}0 — just fill what you know and edit anytime.</Text>
            <View style={{ gap: 10 }}>
              {EXPENSE_CATEGORIES.filter((c) => c.id !== 'debt').map((cat) => (
                <Card key={cat.id} style={styles.expRow}>
                  <View style={[styles.optIcon, { backgroundColor: cat.softBg, width: 40, height: 40 }]}>
                    <Ionicons name={cat.icon as any} size={19} color={cat.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.expName}>{cat.label}</Text>
                    <Text style={styles.expSub}>Monthly estimate</Text>
                  </View>
                  <View style={styles.expInputWrap}>
                    <Text style={styles.expSym}>{sym}</Text>
                    <TextInput
                      value={expenses[cat.id] || ''}
                      onChangeText={(v) => setExpenses((prev) => ({ ...prev, [cat.id]: v }))}
                      keyboardType="decimal-pad"
                      placeholder="—"
                      placeholderTextColor={colors.faint}
                      style={styles.expInput}
                    />
                  </View>
                </Card>
              ))}
            </View>
            <Card style={styles.runningBar}>
              <Text style={styles.runningText}>
                Listed so far: <Text style={{ color: colors.ink, fontFamily: fonts.extraBold }}>{formatMoney(totalEstExpenses, currency)}</Text> · {filledExpenseCount} categories added
              </Text>
            </Card>
          </View>
        ) : null}

        {/* STEP 3: SAVINGS & COMMITMENTS */}
        {step === 3 ? (
          <View>
            <Text style={styles.subtitle}>Helps Nemo estimate your cushion and realistic savings pace.</Text>
            <Card style={{ padding: 18 }}>
              <InputField label="Current savings" prefix={sym} keyboardType="decimal-pad" placeholder="0" value={currentSavings} onChangeText={setCurrentSavings} />
              <InputField label="Existing debt (total balance)" prefix={sym} keyboardType="decimal-pad" placeholder="0" value={existingDebt} onChangeText={setExistingDebt} />
              <InputField label="Monthly debt repayments" prefix={sym} keyboardType="decimal-pad" placeholder="0" value={monthlyDebt} onChangeText={setMonthlyDebt} />
              <InputField label="Other regular commitments (optional)" prefix={sym} keyboardType="decimal-pad" placeholder="0" value={otherCommitments} onChangeText={setOtherCommitments} containerStyle={{ marginBottom: 0 }} />
            </Card>
          </View>
        ) : null}

        {/* STEP 4: GOALS */}
        {step === 4 ? (
          <View>
            <Text style={styles.subtitle}>Pick all that fit — you can update your goals anytime.</Text>
            <View style={styles.goalGrid}>
              {GOAL_OPTIONS.map((g) => {
                const active = goals.includes(g.id);
                return (
                  <Pressable
                    key={g.id}
                    onPress={() => toggleMulti(goals, setGoals, g.id)}
                    style={[styles.goalCard, active && styles.goalCardActive]}
                  >
                    <View style={[styles.optIcon, { backgroundColor: g.bg, marginBottom: 10 }]}>
                      <Ionicons name={g.icon as any} size={20} color={g.color} />
                    </View>
                    <Text style={styles.goalTitle}>{g.id}</Text>
                    <Text style={styles.goalDesc}>{g.desc}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* STEP 5: CHALLENGES */}
        {step === 5 ? (
          <View>
            <Text style={styles.subtitle}>Optional — helps Nemo focus on what matters most to you.</Text>
            <View style={{ gap: 10 }}>
              {CHALLENGE_OPTIONS.map((c) => {
                const active = challenges.includes(c.id);
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => toggleMulti(challenges, setChallenges, c.id)}
                    style={[styles.optionCard, active && styles.optionCardActive]}
                  >
                    <View style={[styles.optIcon, { backgroundColor: active ? colors.mintSoft : colors.surfaceSoft }]}>
                      <Ionicons name={c.icon as any} size={20} color={active ? colors.mintDeep : colors.muted} />
                    </View>
                    <Text style={[styles.optTitle, { flex: 1 }]}>{c.id}</Text>
                    {active ? <Ionicons name="checkmark-circle" size={22} color={colors.mint} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* STEP 6: BANK STATEMENT */}
        {step === 6 ? (
          <View>
            <Text style={styles.subtitle}>
              Upgrade estimates to actual transactions — or skip this and continue with what you entered.
            </Text>
            <StatementUploadPanel
              onImported={(count, summary) => {
                setImportedStmtCount(count);
                if (summary) setImportedSummary(summary);
                setStep(7);
              }}
            />
          </View>
        ) : null}

        {/* STEP 7: SUMMARY */}
        {step === 7 ? (
          <View>
            <View style={{ alignItems: 'center', marginBottom: 14 }}>
              <NemoMascot mood={importedStmtCount > 0 ? 'celebrate' : 'savings'} size={126} />
            </View>
            <Card style={{ padding: 20 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={styles.sumHeading}>{name || user?.name}, you’re set!</Text>
                <ProvenancePill type={importedStmtCount > 0 ? 'statement' : 'estimate'} />
              </View>

              <View style={styles.sumGrid}>
                <View style={styles.sumBox}>
                  <Text style={styles.sumBoxLabel}>Monthly income</Text>
                  <Text style={[styles.sumBoxVal, { color: colors.mintDeep }]}>
                    {formatMoney(importedSummary?.totalIncome || monthlyIncomeNum, currency)}
                  </Text>
                </View>
                <View style={styles.sumBox}>
                  <Text style={styles.sumBoxLabel}>Monthly expenses</Text>
                  <Text style={styles.sumBoxVal}>
                    {formatMoney(importedSummary?.totalExpenses || totalEstExpenses, currency)}
                  </Text>
                </View>
              </View>

              <View style={[styles.leftBox, (importedSummary ? importedSummary.totalIncome - importedSummary.totalExpenses : estLeft) < 0 && { backgroundColor: colors.coralSoft }]}>
                <Text style={styles.leftLabel}>Estimated left this month</Text>
                <Text style={[styles.leftVal, (importedSummary ? importedSummary.totalIncome - importedSummary.totalExpenses : estLeft) < 0 && { color: colors.coral }]}>
                  {formatMoney(importedSummary ? importedSummary.totalIncome - importedSummary.totalExpenses : estLeft, currency)}
                </Text>
              </View>

              <View style={styles.jumpRow}>
                {[
                  { label: 'Edit income', s: 1 },
                  { label: 'Edit expenses', s: 2 },
                  { label: 'Goals', s: 4 },
                  { label: 'Statement', s: 6 },
                ].map((j) => (
                  <Pressable key={j.label} onPress={() => setStep(j.s)} style={styles.jumpChip}>
                    <Text style={styles.jumpText}>{j.label}</Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {step === 6 ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PillButton label="Skip for now" variant="outline" onPress={() => persistProgress(7, false)} style={{ flex: 1 }} />
            <PillButton label="Continue" onPress={() => persistProgress(7, false)} style={{ flex: 1 }} />
          </View>
        ) : step === 7 ? (
          <PillButton
            label={editingOnboarding ? 'Save updates' : 'See my dashboard'}
            icon="sparkles"
            loading={saving}
            onPress={() => persistProgress(7, true)}
          />
        ) : (
          <PillButton
            label={step === 5 ? 'Continue to statement' : 'Continue'}
            loading={saving}
            onPress={() => persistProgress(step + 1, false)}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSoft,
    padding: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  modePillActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.mintBorder,
  },
  modeLabel: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.muted,
  },
  modeLabelActive: {
    color: colors.mintDeep,
  },
  saveExitBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  saveExitText: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.mintDeep,
  },
  progWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 8,
    gap: 10,
  },
  progTrack: {
    flex: 1,
    height: 6,
    borderRadius: 99,
    backgroundColor: colors.borderLight,
    overflow: 'hidden',
  },
  progFill: {
    height: 6,
    borderRadius: 99,
    backgroundColor: colors.mint,
  },
  stepLabel: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.muted,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 25,
    color: colors.ink,
    lineHeight: 31,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.muted,
    marginTop: 5,
    marginBottom: 16,
    lineHeight: 19,
  },
  fieldLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.inkSoft,
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.mint,
  },
  chipText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.inkSoft,
  },
  chipTextActive: {
    color: colors.mintDeep,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
    padding: 13,
    gap: 12,
    ...shadow.soft,
  },
  optionCardActive: {
    borderColor: colors.mint,
    backgroundColor: colors.surfaceTint,
  },
  optIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14.5,
    color: colors.ink,
  },
  optDesc: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  bigAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  bigSym: {
    fontFamily: fonts.extraBold,
    fontSize: 34,
    color: colors.mintDeep,
    marginRight: 4,
  },
  bigAmountInput: {
    flex: 1,
    fontFamily: fonts.extraBold,
    fontSize: 38,
    color: colors.ink,
    paddingVertical: 4,
  },
  freqGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  freqPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  freqPillActive: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.mint,
  },
  freqText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  freqTextActive: {
    color: colors.mintDeep,
  },
  equivBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mintSoft,
    borderRadius: radius.md,
    padding: 11,
    marginTop: 16,
  },
  equivText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.mintDeep,
    flex: 1,
  },
  expRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  expName: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.ink,
  },
  expSub: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: colors.muted,
  },
  expInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    width: 104,
    height: 42,
  },
  expSym: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.muted,
    marginRight: 3,
  },
  expInput: {
    flex: 1,
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.ink,
    textAlign: 'right',
  },
  runningBar: {
    marginTop: 12,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    paddingVertical: 11,
  },
  runningText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.muted,
  },
  goalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  goalCard: {
    width: '48.2%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
    padding: 14,
    ...shadow.soft,
  },
  goalCardActive: {
    borderColor: colors.mint,
    backgroundColor: colors.surfaceTint,
  },
  goalTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 13.5,
    color: colors.ink,
    lineHeight: 18,
  },
  goalDesc: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 4,
    lineHeight: 16,
  },
  voiceCard: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.mintBorder,
    marginBottom: 16,
  },
  voiceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  voiceHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  voicePrompt: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.ink,
    lineHeight: 18,
  },
  micBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.mint,
    borderRadius: radius.pill,
    paddingVertical: 12,
    gap: 8,
  },
  micBtnActive: {
    backgroundColor: colors.coral,
  },
  micBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  transcriptBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.mintBorder,
    padding: 11,
    minHeight: 62,
    marginTop: 10,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  voiceFeedback: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.mintDeep,
    marginTop: 8,
    lineHeight: 17,
  },
  sumHeading: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.ink,
  },
  sumGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  sumBox: {
    flex: 1,
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.md,
    padding: 12,
  },
  sumBoxLabel: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.muted,
  },
  sumBoxVal: {
    fontFamily: fonts.extraBold,
    fontSize: 19,
    color: colors.ink,
    marginTop: 3,
  },
  leftBox: {
    backgroundColor: colors.mintSoft,
    borderRadius: radius.md,
    padding: 14,
    alignItems: 'center',
    marginBottom: 14,
  },
  leftLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  leftVal: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    color: colors.mintDeep,
    marginTop: 2,
  },
  jumpRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  jumpChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  jumpText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderColor: colors.borderLight,
  },
});
