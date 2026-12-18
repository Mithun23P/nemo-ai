import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest, getApiBaseUrl, getDefaultApiUrl } from '../api';
import { CURRENCIES } from '../constants';
import { useApp } from '../context/AppContext';
import { sendTestReminder } from '../notifications';
import { colors, fonts, radius } from '../theme';
import { CurrencyCode, NotificationPrefs } from '../types';
import { NemoMascot } from '../components/NemoMascot';
import { Badge, Card, InputField, PillButton, SectionHeader, SheetModal } from '../components/UI';

export function SettingsScreen() {
  const {
    user,
    profile,
    currency,
    setRoute,
    setEditingOnboarding,
    refreshDashboard,
    updateUserProfile,
    updateServerUrl,
    logout,
    showToast,
  } = useApp();

  const [prefs, setPrefs] = useState<NotificationPrefs>({
    budgetReminders: true,
    savingsReminders: true,
    spendingAlerts: true,
    monthlySummary: true,
    alertThresholdPct: 80,
    reminderHour: 9,
  });

  const [profileOpen, setProfileOpen] = useState(false);
  const [editName, setEditName] = useState(user?.name || '');
  const [editOcc, setEditOcc] = useState(profile?.occupation || '');
  const [editCurr, setEditCurr] = useState<CurrencyCode>(currency);

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [serverInput, setServerInput] = useState(getApiBaseUrl());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest<{ preferences: NotificationPrefs }>('/api/notifications/preferences');
        if (res.preferences) setPrefs(res.preferences);
      } catch {
        // ignore
      }
    })();
  }, []);

  const togglePref = async (key: keyof NotificationPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      await apiRequest('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      showToast('Reminder preference saved', 'mint');
    } catch (err: any) {
      showToast(err?.message || 'Could not save preference', 'coral');
    }
  };

  const saveProfile = async () => {
    if (editName.trim().length < 2) {
      showToast('Name must be at least 2 characters', 'coral');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: editName.trim(),
          occupation: editOcc.trim(),
          currency: editCurr,
        }),
      });
      if (res.user && res.profile) updateUserProfile(res.user, res.profile);
      await refreshDashboard();
      setProfileOpen(false);
      showToast('Profile updated!', 'mint');
    } catch (err: any) {
      showToast(err?.message || 'Could not update profile', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotification = async () => {
    const ok = await sendTestReminder(
      'Nemo budget check-in',
      'Your monthly snapshot is ready — tap to see how much you can safely spend today!',
      'home'
    );
    showToast(ok ? 'Reminder preview triggered!' : 'Allow notifications in device settings', ok ? 'mint' : 'gold');
  };

  const clearChats = async () => {
    try {
      await apiRequest('/api/chat/conversations', { method: 'DELETE' });
      showToast('Conversation history cleared', 'ink');
    } catch (err: any) {
      showToast(err?.message || 'Failed to clear chats', 'coral');
    }
  };

  const handleDeleteAccount = () => {
    const doDelete = async () => {
      try {
        await apiRequest('/api/account', { method: 'DELETE' });
        await logout();
        showToast('Account deleted', 'ink');
      } catch (err: any) {
        showToast(err?.message || 'Could not delete account', 'coral');
      }
    };
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm('Delete your Nemo account and local data?')) doDelete();
      return;
    }
    Alert.alert('Delete account?', 'This removes your profile, transactions, and chat history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: doDelete },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>Profile & Settings</Text>

        {/* User Card */}
        <Card style={styles.userCard}>
          <NemoMascot mood="savings" size={74} showHalo={false} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.userName}>{user?.name}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
              <Badge label={`${CURRENCIES[currency].symbol} ${currency}`} tone="mint" />
              {user?.is_demo ? <Badge label="DEMO" tone="gold" /> : null}
            </View>
          </View>
          <Pressable
            onPress={() => {
              setEditName(user?.name || '');
              setEditOcc(profile?.occupation || '');
              setEditCurr(currency);
              setProfileOpen(true);
            }}
            style={styles.editBtn}
          >
            <Ionicons name="pencil" size={16} color={colors.mintDeep} />
          </Pressable>
        </Card>

        {/* Financial Setup */}
        <SectionHeader title="Financial setup" />
        <Card style={styles.menuCard}>
          <MenuRow
            icon="options-outline"
            title="Update financial profile"
            subtitle="Income, expenses, goals & bank statement"
            onPress={() => {
              setEditingOnboarding(true);
              setRoute('onboarding');
            }}
          />
          <MenuRow
            icon="cash-outline"
            title="Display currency"
            subtitle={`${CURRENCIES[currency].name} (${CURRENCIES[currency].symbol})`}
            last
            onPress={() => {
              setEditName(user?.name || '');
              setEditOcc(profile?.occupation || '');
              setEditCurr(currency);
              setProfileOpen(true);
            }}
          />
        </Card>

        {/* Notifications */}
        <SectionHeader title="Notifications & reminders" />
        <Card style={styles.menuCard}>
          <ToggleRow
            title="Monthly budget reminders"
            subtitle="Friendly check-ins to stay balanced"
            value={prefs.budgetReminders}
            onToggle={() => togglePref('budgetReminders')}
          />
          <ToggleRow
            title="Savings goal nudges"
            subtitle="Celebrate milestones and momentum"
            value={prefs.savingsReminders}
            onToggle={() => togglePref('savingsReminders')}
          />
          <ToggleRow
            title="Spending limit alerts"
            subtitle={`Heads-up when categories hit ${prefs.alertThresholdPct}%`}
            value={prefs.spendingAlerts}
            onToggle={() => togglePref('spendingAlerts')}
          />
          <ToggleRow
            title="Monthly financial summary"
            subtitle="Recap of income, spend & savings"
            value={prefs.monthlySummary}
            onToggle={() => togglePref('monthlySummary')}
            last
          />
        </Card>
        <PillButton
          label="Send test reminder"
          variant="secondary"
          icon="notifications-outline"
          small
          onPress={handleTestNotification}
          style={{ marginTop: 10, marginBottom: 14 }}
        />

        {/* Privacy & Data */}
        <SectionHeader title="Data & account" />
        <Card style={styles.menuCard}>
          <MenuRow
            icon="trash-outline"
            title="Clear conversation history"
            subtitle="Remove all saved chats with Nemo"
            onPress={clearChats}
          />
          <MenuRow
            icon="shield-checkmark-outline"
            title="Privacy & AI transparency"
            subtitle="How Nemo stores and grounds your data"
            onPress={() => setPrivacyOpen(true)}
          />
          <MenuRow
            icon="server-outline"
            title="Backend API URL"
            subtitle={getApiBaseUrl()}
            last
            onPress={() => {
              setServerInput(getApiBaseUrl());
              setServerOpen(true);
            }}
          />
        </Card>

        <View style={{ gap: 10, marginTop: 16 }}>
          <PillButton label="Log out" variant="outline" icon="log-out-outline" onPress={logout} />
          <PillButton label="Delete account" variant="danger" small onPress={handleDeleteAccount} />
        </View>
      </ScrollView>

      {/* Profile Modal */}
      <SheetModal visible={profileOpen} title="Edit Profile" onClose={() => setProfileOpen(false)}>
        <InputField label="Name" value={editName} onChangeText={setEditName} />
        <InputField label="Occupation" placeholder="e.g., Designer, Engineer" value={editOcc} onChangeText={setEditOcc} />
        <Text style={styles.currLabel}>Currency</Text>
        <View style={styles.currRow}>
          {(Object.keys(CURRENCIES) as CurrencyCode[]).map((c) => (
            <Pressable
              key={c}
              onPress={() => setEditCurr(c)}
              style={[styles.currChip, editCurr === c && styles.currChipActive]}
            >
              <Text style={[styles.currText, editCurr === c && styles.currTextActive]}>
                {CURRENCIES[c].symbol} {c}
              </Text>
            </Pressable>
          ))}
        </View>
        <PillButton label="Save changes" loading={saving} onPress={saveProfile} style={{ marginTop: 14 }} />
      </SheetModal>

      {/* Privacy Modal */}
      <SheetModal visible={privacyOpen} title="Privacy & Transparency" onClose={() => setPrivacyOpen(false)}>
        <Card soft style={{ marginBottom: 12 }}>
          <Text style={styles.privTitle}>Your data stays in your prototype</Text>
          <Text style={styles.privBody}>
            All accounts, transactions, budgets, bank statement extracts, and conversation history are stored locally in the Node.js SQLite database. No real bank credentials are ever requested.
          </Text>
        </Card>
        <Card soft>
          <Text style={styles.privTitle}>Grounded AI answers</Text>
          <Text style={styles.privBody}>
            Nemo separates actual statement/manual transactions from onboarding estimates and never invents financial figures. Responses are educational guidance — not licensed financial advice.
          </Text>
        </Card>
      </SheetModal>

      {/* Server URL Modal (useful when testing on physical phone via LAN IP) */}
      <SheetModal visible={serverOpen} title="Backend API URL" onClose={() => setServerOpen(false)}>
        <InputField
          label="API Server Address"
          placeholder="https://nemo-ai-backend.onrender.com"
          value={serverInput}
          onChangeText={setServerInput}
          autoCapitalize="none"
        />
        <View style={{ gap: 10 }}>
          <PillButton
            label="Save & reconnect"
            onPress={async () => {
              await updateServerUrl(serverInput.trim());
              setServerOpen(false);
              refreshDashboard();
            }}
          />
          <PillButton
            label="Reset to build default"
            variant="outline"
            small
            onPress={async () => {
              const def = getDefaultApiUrl();
              setServerInput(def);
              await updateServerUrl(def);
              setServerOpen(false);
              refreshDashboard();
            }}
          />
        </View>
      </SheetModal>
    </SafeAreaView>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  last = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.row, !last && styles.rowDiv]}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={colors.mintDeep} />
      </View>
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub} numberOfLines={1}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

function ToggleRow({
  title,
  subtitle,
  value,
  onToggle,
  last = false,
}: {
  title: string;
  subtitle: string;
  value: boolean;
  onToggle: () => void;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, !last && styles.rowDiv]}>
      <View style={{ flex: 1, marginRight: 10 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ false: colors.border, true: colors.mintBorder }}
        thumbColor={value ? colors.mint : '#FFFFFF'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 112,
  },
  pageTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.ink,
    marginBottom: 14,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    marginBottom: 16,
  },
  userName: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.ink,
  },
  userEmail: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.muted,
    marginTop: 1,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCard: {
    paddingVertical: 4,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  rowDiv: {
    borderBottomWidth: 1,
    borderColor: colors.borderLight,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.ink,
  },
  rowSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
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
    alignItems: 'center',
  },
  currChipActive: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.mint,
  },
  currText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  currTextActive: {
    color: colors.mintDeep,
  },
  privTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14.5,
    color: colors.ink,
    marginBottom: 4,
  },
  privBody: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.inkSoft,
    lineHeight: 19,
  },
});
