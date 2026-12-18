import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../api';
import { CURRENCIES, GOAL_ICONS, formatMoney, getCategoryMeta, getGoalIconName } from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius } from '../theme';
import { CategoryBudget, SavingsGoal } from '../types';
import { ProgressBar, ProgressRing, SegmentedBar } from '../components/Charts';
import { NemoMascot } from '../components/NemoMascot';
import { Badge, Card, EmptyState, InputField, PillButton, SectionHeader, SheetModal } from '../components/UI';

export function PlanScreen() {
  const { snapshot, currency, applySnapshot, showToast } = useApp();
  const sym = CURRENCIES[currency].symbol;

  // Budget editor
  const [budModalOpen, setBudModalOpen] = useState(false);
  const [editBudCat, setEditBudCat] = useState<string>('__overall__');
  const [editBudLabel, setEditBudLabel] = useState<string>('Monthly overall budget');
  const [editBudValue, setEditBudValue] = useState<string>('');

  // Goal create/edit
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [gTitle, setGTitle] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('');
  const [gDeadline, setGDeadline] = useState('');
  const [gIcon, setGIcon] = useState('shield');
  const [gColor, setGColor] = useState('#0FB8A3');

  // Contribute modal
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribAmt, setContribAmt] = useState('100');
  const [celebrating, setCelebrating] = useState(false);
  const [saving, setSaving] = useState(false);

  const summary = snapshot?.summary;
  const budgets = snapshot?.categoryBudgets || [];
  const goals = snapshot?.goals || [];

  const openBudgetEdit = (cat: string, label: string, currentLimit: number) => {
    setEditBudCat(cat);
    setEditBudLabel(label);
    setEditBudValue(currentLimit > 0 ? String(currentLimit) : '');
    setBudModalOpen(true);
  };

  const saveBudget = async () => {
    const val = Math.max(0, parseFloat(editBudValue) || 0);
    setSaving(true);
    try {
      const payload = editBudCat === '__overall__'
        ? { overallLimit: val }
        : { categories: { [editBudCat]: val } };
      const res = await apiRequest('/api/budgets', { method: 'PUT', body: JSON.stringify(payload) });
      if (res.snapshot) applySnapshot(res.snapshot);
      setBudModalOpen(false);
      showToast('Budget updated!', 'mint');
    } catch (err: any) {
      showToast(err?.message || 'Could not update budget', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const openNewGoal = () => {
    setEditingGoal(null);
    setGTitle('');
    setGTarget('');
    setGCurrent('');
    setGDeadline('');
    setGIcon('shield');
    setGColor('#0FB8A3');
    setGoalModalOpen(true);
  };

  const openEditGoal = (g: SavingsGoal) => {
    setEditingGoal(g);
    setGTitle(g.title);
    setGTarget(String(g.targetAmount));
    setGCurrent(String(g.currentAmount));
    setGDeadline(g.deadline || '');
    setGIcon(g.icon || 'shield');
    setGColor(g.color || '#0FB8A3');
    setGoalModalOpen(true);
  };

  const saveGoal = async () => {
    const target = parseFloat(gTarget);
    if (gTitle.trim().length < 2) {
      showToast('Give your goal a short title', 'coral');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      showToast('Enter a target amount greater than 0', 'coral');
      return;
    }
    setSaving(true);
    try {
      const body = JSON.stringify({
        title: gTitle.trim(),
        targetAmount: target,
        currentAmount: Math.max(0, parseFloat(gCurrent) || 0),
        deadline: gDeadline.trim() || null,
        icon: gIcon,
        color: gColor,
      });
      const res = editingGoal
        ? await apiRequest(`/api/goals/${editingGoal.id}`, { method: 'PUT', body })
        : await apiRequest('/api/goals', { method: 'POST', body });
      if (res.snapshot) applySnapshot(res.snapshot);
      setGoalModalOpen(false);
      showToast(editingGoal ? 'Goal updated' : 'Goal created!', 'mint');
    } catch (err: any) {
      showToast(err?.message || 'Could not save goal', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const deleteGoal = async () => {
    if (!editingGoal) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/goals/${editingGoal.id}`, { method: 'DELETE' });
      if (res.snapshot) applySnapshot(res.snapshot);
      setGoalModalOpen(false);
      showToast('Goal deleted', 'ink');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const submitContribution = async () => {
    if (!contribGoal) return;
    const amt = parseFloat(contribAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid amount', 'coral');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest(`/api/goals/${contribGoal.id}/contribute`, {
        method: 'POST',
        body: JSON.stringify({ amount: amt }),
      });
      if (res.snapshot) applySnapshot(res.snapshot);
      setContribGoal(null);
      setCelebrating(true);
      showToast(res.reached ? '🎉 Goal reached! Nemo is cheering!' : `Added ${formatMoney(amt, currency)} to goal!`, 'mint');
      setTimeout(() => setCelebrating(false), 3200);
    } catch (err: any) {
      showToast(err?.message || 'Could not add funds', 'coral');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>Plan</Text>
        <Text style={styles.pageSub}>Budgets, paycheck split & savings goals</Text>

        {celebrating ? (
          <Card style={styles.celebBanner}>
            <NemoMascot mood="celebrate" size={76} showHalo={false} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.celebTitle}>Woohoo! Deposit added!</Text>
              <Text style={styles.celebSub}>Every step builds your calm cushion.</Text>
            </View>
          </Card>
        ) : null}

        {/* Paycheck Split Visualizer */}
        <Card style={styles.splitCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <View>
              <Text style={styles.splitLabel}>Your paycheck split</Text>
              <Text style={styles.splitTitle}>
                {formatMoney(summary?.monthlyIncome ?? 0, currency)} / month
              </Text>
            </View>
            <PillButton
              label="Edit cap"
              variant="secondary"
              small
              onPress={() => openBudgetEdit('__overall__', 'Monthly overall budget', summary?.overallBudgetLimit ?? 0)}
            />
          </View>

          <SegmentedBar
            height={16}
            segments={[
              { value: summary?.essentialsTotal ?? 0, color: colors.mint },
              { value: summary?.wantsTotal ?? 0, color: colors.gold },
              { value: summary?.savingsPotential ?? 0, color: colors.lavender },
            ]}
          />

          <View style={styles.splitLegend}>
            <View style={styles.splitItem}>
              <View style={[styles.dot, { backgroundColor: colors.mint }]} />
              <View>
                <Text style={styles.slName}>Essentials</Text>
                <Text style={styles.slVal}>{formatMoney(summary?.essentialsTotal ?? 0, currency, true)}</Text>
              </View>
            </View>
            <View style={styles.splitItem}>
              <View style={[styles.dot, { backgroundColor: colors.gold }]} />
              <View>
                <Text style={styles.slName}>Wants</Text>
                <Text style={styles.slVal}>{formatMoney(summary?.wantsTotal ?? 0, currency, true)}</Text>
              </View>
            </View>
            <View style={styles.splitItem}>
              <View style={[styles.dot, { backgroundColor: colors.lavender }]} />
              <View>
                <Text style={styles.slName}>Savings</Text>
                <Text style={styles.slVal}>{formatMoney(summary?.savingsPotential ?? 0, currency, true)}</Text>
              </View>
            </View>
          </View>
        </Card>

        {/* Savings Goals */}
        <SectionHeader title="Savings goals" actionLabel="+ New goal" onAction={openNewGoal} />
        {goals.length > 0 ? (
          <View style={{ gap: 10, marginBottom: 18 }}>
            {goals.map((g) => (
              <Card key={g.id} style={styles.goalCard}>
                <Pressable onPress={() => openEditGoal(g)} style={styles.goalTop}>
                  <View style={[styles.goalIcon, { backgroundColor: `${g.color}1C` }]}>
                    <Ionicons name={getGoalIconName(g.icon) as any} size={20} color={g.color} />
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text style={styles.goalTitle}>{g.title}</Text>
                    <Text style={styles.goalMeta}>
                      {formatMoney(g.currentAmount, currency)} of {formatMoney(g.targetAmount, currency)}
                      {g.deadline ? ` · by ${g.deadline}` : ''}
                    </Text>
                  </View>
                  <ProgressRing pct={g.pct} size={50} strokeWidth={5} color={g.color} />
                </Pressable>
                <View style={styles.goalActions}>
                  <Text style={styles.goalRem}>
                    {g.remaining > 0 ? `${formatMoney(g.remaining, currency)} left to go` : 'Goal reached! 🎉'}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setContribAmt('100');
                      setContribGoal(g);
                    }}
                    style={styles.topUpBtn}
                  >
                    <Ionicons name="add" size={14} color={colors.mintDeep} />
                    <Text style={styles.topUpText}>Add funds</Text>
                  </Pressable>
                </View>
              </Card>
            ))}
          </View>
        ) : (
          <Card style={{ marginBottom: 18 }}>
            <EmptyState
              icon="flag-outline"
              title="Set your first savings goal"
              body="Give your leftover paycheck a clear, motivating destination."
              actionLabel="Create goal"
              onAction={openNewGoal}
            />
          </Card>
        )}

        {/* Category Budgets */}
        <SectionHeader title="Category budgets" subtitle="Tap any category to set or adjust its monthly limit" />
        <View style={{ gap: 10 }}>
          {budgets.map((b: CategoryBudget) => {
            const cat = getCategoryMeta(b.category);
            const barColor =
              b.status === 'over' ? colors.coral : b.status === 'warning' ? colors.gold : cat.color;
            return (
              <Card
                key={b.category}
                onPress={() => openBudgetEdit(b.category, `${b.label} monthly budget`, b.limit)}
                style={styles.budRow}
              >
                <View style={styles.budHead}>
                  <View style={[styles.budIcon, { backgroundColor: cat.softBg }]}>
                    <Ionicons name={cat.icon as any} size={18} color={cat.color} />
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text style={styles.budName}>{b.label}</Text>
                    <Text style={styles.budMeta}>
                      {b.limit > 0
                        ? `${formatMoney(b.spent, currency)} of ${formatMoney(b.limit, currency)}`
                        : `${formatMoney(b.spent, currency)} spent · no limit set`}
                    </Text>
                  </View>
                  {b.status === 'over' ? (
                    <Badge label="Over" tone="coral" />
                  ) : b.status === 'warning' ? (
                    <Badge label={`${b.pct}%`} tone="gold" />
                  ) : b.limit > 0 ? (
                    <Badge label={`${formatMoney(b.remaining, currency, true)} left`} tone="mint" />
                  ) : (
                    <Text style={styles.setHint}>Set limit</Text>
                  )}
                </View>
                {b.limit > 0 ? (
                  <View style={{ marginTop: 10 }}>
                    <ProgressBar pct={b.pct} color={barColor} height={8} />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      </ScrollView>

      {/* Edit Budget Modal */}
      <SheetModal visible={budModalOpen} title={editBudLabel} onClose={() => setBudModalOpen(false)}>
        <InputField
          label="Monthly limit"
          prefix={sym}
          keyboardType="decimal-pad"
          placeholder="0"
          value={editBudValue}
          onChangeText={setEditBudValue}
        />
        <PillButton label="Save budget" loading={saving} onPress={saveBudget} />
      </SheetModal>

      {/* Create/Edit Goal Modal */}
      <SheetModal
        visible={goalModalOpen}
        title={editingGoal ? 'Edit Savings Goal' : 'New Savings Goal'}
        onClose={() => setGoalModalOpen(false)}
      >
        <InputField label="Goal name" placeholder="e.g., Emergency Fund, Japan Trip" value={gTitle} onChangeText={setGTitle} />
        <InputField label="Target amount" prefix={sym} keyboardType="decimal-pad" placeholder="2000" value={gTarget} onChangeText={setGTarget} />
        <InputField label="Saved so far" prefix={sym} keyboardType="decimal-pad" placeholder="0" value={gCurrent} onChangeText={setGCurrent} />
        <InputField label="Target date (optional)" placeholder="YYYY-MM-DD" value={gDeadline} onChangeText={setGDeadline} />

        <Text style={styles.pickLabel}>Icon & color</Text>
        <View style={styles.iconGrid}>
          {GOAL_ICONS.map((opt) => {
            const active = gIcon === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  setGIcon(opt.id);
                  setGColor(opt.color);
                }}
                style={[styles.iconChoice, active && { borderColor: opt.color, backgroundColor: `${opt.color}1C` }]}
              >
                <Ionicons name={opt.icon as any} size={20} color={opt.color} />
              </Pressable>
            );
          })}
        </View>

        <PillButton label={editingGoal ? 'Save goal' : 'Create goal'} loading={saving} onPress={saveGoal} style={{ marginTop: 12 }} />
        {editingGoal ? (
          <PillButton label="Delete goal" variant="danger" small onPress={deleteGoal} style={{ marginTop: 10 }} />
        ) : null}
      </SheetModal>

      {/* Contribute to Goal Modal */}
      <SheetModal
        visible={Boolean(contribGoal)}
        title={`Add to ${contribGoal?.title || 'goal'}`}
        onClose={() => setContribGoal(null)}
      >
        <InputField
          label="Contribution amount"
          prefix={sym}
          keyboardType="decimal-pad"
          value={contribAmt}
          onChangeText={setContribAmt}
        />
        <View style={styles.quickAmtRow}>
          {['50', '100', '250', '500'].map((v) => (
            <Pressable key={v} onPress={() => setContribAmt(v)} style={styles.quickAmtChip}>
              <Text style={styles.quickAmtText}>+{sym}{v}</Text>
            </Pressable>
          ))}
        </View>
        <PillButton label="Confirm deposit" icon="sparkles" loading={saving} onPress={submitContribution} style={{ marginTop: 14 }} />
      </SheetModal>
    </SafeAreaView>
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
  },
  pageSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.muted,
    marginBottom: 14,
  },
  celebBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.goldSoft,
    borderColor: '#F5DA8D',
    marginBottom: 12,
    paddingVertical: 10,
  },
  celebTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.ink,
  },
  celebSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  splitCard: {
    marginBottom: 18,
    padding: 18,
  },
  splitLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
  },
  splitTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.ink,
    marginTop: 1,
  },
  splitLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  splitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  slName: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: colors.muted,
  },
  slVal: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.ink,
  },
  goalCard: {
    padding: 14,
  },
  goalTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  goalIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.ink,
  },
  goalMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  goalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.borderLight,
  },
  goalRem: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  topUpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    gap: 3,
  },
  topUpText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    color: colors.mintDeep,
  },
  budRow: {
    padding: 14,
  },
  budHead: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  budIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budName: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.ink,
  },
  budMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  setHint: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.mintDeep,
  },
  pickLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.inkSoft,
    marginBottom: 8,
  },
  iconGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  iconChoice: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  quickAmtRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickAmtChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
  },
  quickAmtText: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.mintDeep,
  },
});
