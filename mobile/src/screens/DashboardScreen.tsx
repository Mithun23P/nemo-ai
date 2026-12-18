import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { formatMoney, getCategoryMeta, getGoalIconName, shortDate } from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius, shadow } from '../theme';
import { DonutChart, ProgressBar, ProgressRing } from '../components/Charts';
import { NemoMascot } from '../components/NemoMascot';
import { Badge, Card, EmptyState, ProvenancePill, SectionHeader, SheetModal } from '../components/UI';

export function DashboardScreen() {
  const {
    user,
    snapshot,
    currency,
    loadingSnapshot,
    refreshDashboard,
    setActiveTab,
    openChatWithPrompt,
    setStatementModalOpen,
  } = useApp();
  const [alertsOpen, setAlertsOpen] = useState(false);

  const summary = snapshot?.summary;
  const breakdown = snapshot?.breakdown || [];
  const goals = snapshot?.goals || [];
  const insights = snapshot?.insights || [];
  const recentTx = snapshot?.recentTransactions || [];
  const alerts = snapshot?.alerts || [];
  const highAlertCount = alerts.filter((a) => a.severity === 'high' || a.severity === 'medium').length;

  const firstName = (user?.name || 'there').split(' ')[0];

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  const budgetTone =
    !summary ? colors.mint : summary.budgetUsedPct > 100 ? colors.coral : summary.budgetUsedPct >= 80 ? colors.gold : colors.mint;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={loadingSnapshot} onRefresh={refreshDashboard} tintColor={colors.mint} />}
      >
        {/* Top Greeting Header */}
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting},</Text>
            <Text style={styles.name}>{firstName}.</Text>
          </View>
          <Pressable onPress={() => setAlertsOpen(true)} style={styles.bellBtn} hitSlop={8}>
            <Ionicons name="notifications-outline" size={21} color={colors.ink} />
            {highAlertCount > 0 ? (
              <View style={styles.bellDot}>
                <Text style={styles.bellDotText}>{highAlertCount}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => setActiveTab('settings')} style={styles.avatarBtn}>
            <Text style={styles.avatarText}>{firstName.slice(0, 1).toUpperCase()}</Text>
          </Pressable>
        </View>

        {/* Hero Available Balance Card */}
        <LinearGradient colors={['#0DA897', '#1ED7BE']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Available this month</Text>
              <Text style={styles.heroValue}>
                {formatMoney(summary?.availableBalance ?? 0, currency)}
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>
                {summary?.dailySafeToSpend && summary.dailySafeToSpend > 0
                  ? `${formatMoney(summary.dailySafeToSpend, currency)}/day`
                  : `${summary?.daysRemaining ?? 1}d left`}
              </Text>
            </View>
          </View>

          <View style={styles.heroStats}>
            <View style={styles.heroStatItem}>
              <View style={styles.heroStatIcon}>
                <Ionicons name="arrow-down" size={13} color="#FFFFFF" />
              </View>
              <View>
                <Text style={styles.heroStatLabel}>Income</Text>
                <Text style={styles.heroStatVal}>{formatMoney(summary?.monthlyIncome ?? 0, currency)}</Text>
              </View>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStatItem}>
              <View style={[styles.heroStatIcon, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                <Ionicons name="arrow-up" size={13} color="#FFFFFF" />
              </View>
              <View>
                <Text style={styles.heroStatLabel}>Expenses</Text>
                <Text style={styles.heroStatVal}>{formatMoney(summary?.totalExpenses ?? 0, currency)}</Text>
              </View>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStatItem}>
              <View style={[styles.heroStatIcon, { backgroundColor: 'rgba(255,230,140,0.32)' }]}>
                <Ionicons name="sparkles" size={13} color="#FFF4CC" />
              </View>
              <View>
                <Text style={styles.heroStatLabel}>Savings</Text>
                <Text style={styles.heroStatVal}>{formatMoney(summary?.totalSavings ?? 0, currency, true)}</Text>
              </View>
            </View>
          </View>

          <View style={styles.heroFooter}>
            <ProvenancePill type={summary?.expenseProvenance || 'estimate'} />
            <Text style={styles.heroMonth}>{snapshot?.month || ''}</Text>
          </View>
        </LinearGradient>

        {/* Contextual Nemo Companion Banner */}
        <Card
          style={styles.nemoCard}
          onPress={() => openChatWithPrompt('How much money do I have left this month?')}
        >
          <NemoMascot mood={snapshot?.nemoMood || 'wave'} size={78} showHalo={false} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
              <Text style={styles.nemoTag}>NEMO SAYS</Text>
              <Ionicons name="sparkles" size={11} color={colors.mintDeep} style={{ marginLeft: 4 }} />
            </View>
            <Text style={styles.nemoText}>
              {snapshot?.nemoBanner || 'Tap me anytime to talk through your month.'}
            </Text>
            <Text style={styles.nemoCta}>Ask Nemo →</Text>
          </View>
        </Card>

        {/* Quick Actions Row */}
        <View style={styles.quickRow}>
          {[
            { label: 'Add\nExpense', icon: 'remove-circle-outline', bg: colors.coralSoft, fg: colors.coral, onPress: () => setActiveTab('money') },
            { label: 'Add\nIncome', icon: 'add-circle-outline', bg: colors.mintSoft, fg: colors.mintDeep, onPress: () => setActiveTab('money') },
            { label: 'Scan\nPDF', icon: 'document-text-outline', bg: colors.lavenderSoft, fg: colors.lavender, onPress: () => setStatementModalOpen(true) },
            { label: 'Ask\nNemo', icon: 'chatbubble-ellipses-outline', bg: colors.goldSoft, fg: '#B7791F', onPress: () => setActiveTab('chat') },
          ].map((q) => (
            <Pressable key={q.label} onPress={q.onPress} style={styles.quickBtn}>
              <View style={[styles.quickIcon, { backgroundColor: q.bg }]}>
                <Ionicons name={q.icon as any} size={22} color={q.fg} />
              </View>
              <Text style={styles.quickLabel}>{q.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Monthly Budget Meter */}
        <SectionHeader
          title="Monthly budget"
          actionLabel="Manage"
          onAction={() => setActiveTab('plan')}
        />
        <Card style={{ marginBottom: 16 }}>
          <View style={styles.budTop}>
            <View>
              <Text style={styles.budSpent}>
                {formatMoney(summary?.totalExpenses ?? 0, currency)}{' '}
                <Text style={styles.budOf}>of {formatMoney(summary?.overallBudgetLimit ?? 0, currency)}</Text>
              </Text>
              <Text style={styles.budSub}>
                {(summary?.budgetRemaining ?? 0) >= 0
                  ? `${formatMoney(summary?.budgetRemaining ?? 0, currency)} left before hitting your cap`
                  : `${formatMoney(Math.abs(summary?.budgetRemaining ?? 0), currency)} over your planned monthly cap`}
              </Text>
            </View>
            <Badge
              label={`${summary?.budgetUsedPct ?? 0}%`}
              tone={(summary?.budgetUsedPct ?? 0) > 100 ? 'coral' : (summary?.budgetUsedPct ?? 0) >= 80 ? 'gold' : 'mint'}
            />
          </View>
          <ProgressBar pct={summary?.budgetUsedPct ?? 0} color={budgetTone} height={11} />
        </Card>

        {/* Expense Breakdown Donut */}
        <SectionHeader
          title="Where your money goes"
          subtitle={summary?.isEstimated ? 'Based on your onboarding estimates' : 'Based on recorded transactions'}
          actionLabel="See all"
          onAction={() => setActiveTab('money')}
        />
        <Card style={{ marginBottom: 16 }}>
          {breakdown.length > 0 ? (
            <View style={styles.donutRow}>
              <DonutChart
                data={breakdown.slice(0, 6)}
                size={136}
                strokeWidth={18}
                centerTitle={formatMoney(summary?.totalExpenses ?? 0, currency, true)}
                centerSubtitle="spent"
              />
              <View style={styles.legend}>
                {breakdown.slice(0, 4).map((b) => (
                  <View key={b.category} style={styles.legRow}>
                    <View style={[styles.legDot, { backgroundColor: b.color }]} />
                    <Text style={styles.legLabel} numberOfLines={1}>{b.label}</Text>
                    <Text style={styles.legPct}>{b.sharePct}%</Text>
                    <Text style={styles.legAmt}>{formatMoney(b.amount, currency, true)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <EmptyState
              icon="pie-chart-outline"
              title="No expenses yet"
              body="Add an expense or scan a bank statement to see your breakdown."
              actionLabel="Scan statement"
              onAction={() => setStatementModalOpen(true)}
            />
          )}
        </Card>

        {/* Savings Goals Carousel */}
        <SectionHeader
          title="Savings goals"
          actionLabel="View plan"
          onAction={() => setActiveTab('plan')}
        />
        {goals.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 6, marginBottom: 12 }}>
            {goals.map((g) => (
              <Card key={g.id} style={styles.goalCard} onPress={() => setActiveTab('plan')}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <View style={[styles.goalIcon, { backgroundColor: `${g.color}1C` }]}>
                    <Ionicons name={getGoalIconName(g.icon) as any} size={18} color={g.color} />
                  </View>
                  <ProgressRing pct={g.pct} size={46} strokeWidth={5} color={g.color} />
                </View>
                <Text style={styles.goalTitle} numberOfLines={1}>{g.title}</Text>
                <Text style={styles.goalAmt}>
                  {formatMoney(g.currentAmount, currency)}{' '}
                  <Text style={styles.goalTarget}>/ {formatMoney(g.targetAmount, currency, true)}</Text>
                </Text>
              </Card>
            ))}
          </ScrollView>
        ) : (
          <Card style={{ marginBottom: 16 }}>
            <EmptyState
              icon="flag-outline"
              title="Create your first goal"
              body="Save for an emergency fund, trip, or big purchase."
              actionLabel="Add goal"
              onAction={() => setActiveTab('plan')}
            />
          </Card>
        )}

        {/* Personalized AI Insights */}
        {insights.length > 0 ? (
          <>
            <SectionHeader title="Nemo insights" subtitle="Grounded in your actual numbers" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 6, marginBottom: 12 }}>
              {insights.map((ins) => {
                const bg =
                  ins.tone === 'coral'
                    ? colors.coralSoft
                    : ins.tone === 'gold'
                      ? colors.goldSoft
                      : ins.tone === 'lavender'
                        ? colors.lavenderSoft
                        : colors.mintSoft;
                const fg =
                  ins.tone === 'coral'
                    ? colors.coral
                    : ins.tone === 'gold'
                      ? '#9A6700'
                      : ins.tone === 'lavender'
                        ? colors.lavender
                        : colors.mintDeep;
                return (
                  <Pressable
                    key={ins.id}
                    onPress={() => (ins.prompt ? openChatWithPrompt(ins.prompt) : setActiveTab(ins.actionTab))}
                    style={[styles.insightCard, { backgroundColor: bg }]}
                  >
                    <Text style={[styles.insTitle, { color: fg }]}>{ins.title}</Text>
                    <Text style={styles.insBody}>{ins.body}</Text>
                    <Text style={[styles.insAction, { color: fg }]}>{ins.actionLabel} →</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {/* Recent Transactions */}
        <SectionHeader
          title="Recent activity"
          actionLabel="See all"
          onAction={() => setActiveTab('money')}
        />
        <Card style={{ paddingVertical: 6 }}>
          {recentTx.length > 0 ? (
            recentTx.slice(0, 5).map((tx, idx) => {
              const cat = getCategoryMeta(tx.category);
              const isInc = tx.type === 'income';
              return (
                <View
                  key={tx.id}
                  style={[
                    styles.txRow,
                    idx < Math.min(recentTx.length, 5) - 1 && styles.txDivider,
                  ]}
                >
                  <View style={[styles.txIcon, { backgroundColor: isInc ? colors.mintSoft : cat.softBg }]}>
                    <Ionicons
                      name={(isInc ? 'arrow-down-circle-outline' : cat.icon) as any}
                      size={18}
                      color={isInc ? colors.mintDeep : cat.color}
                    />
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text style={styles.txDesc} numberOfLines={1}>{tx.description}</Text>
                    <Text style={styles.txMeta}>
                      {shortDate(tx.date)} · {isInc ? 'Income' : cat.label}
                      {tx.source === 'statement' ? ' · Statement' : ''}
                    </Text>
                  </View>
                  <Text style={[styles.txAmt, { color: isInc ? colors.mintDeep : colors.ink }]}>
                    {isInc ? '+' : '-'}{formatMoney(tx.amount, currency)}
                  </Text>
                </View>
              );
            })
          ) : (
            <EmptyState
              icon="receipt-outline"
              title="No transactions recorded yet"
              body="Log an expense or upload your bank statement to track real spending."
            />
          )}
        </Card>
      </ScrollView>

      {/* Reminders & Alerts Sheet */}
      <SheetModal visible={alertsOpen} title="Reminders & Alerts" onClose={() => setAlertsOpen(false)}>
        {alerts.length > 0 ? (
          <View style={{ gap: 10 }}>
            {alerts.map((a) => (
              <Card
                key={a.id}
                onPress={() => {
                  setAlertsOpen(false);
                  setActiveTab(a.route);
                }}
                style={{
                  backgroundColor:
                    a.severity === 'high' ? colors.coralSoft : a.severity === 'medium' ? colors.goldSoft : colors.mintSoft,
                }}
              >
                <Text style={styles.alertTitle}>{a.title}</Text>
                <Text style={styles.alertBody}>{a.body}</Text>
              </Card>
            ))}
          </View>
        ) : (
          <EmptyState icon="notifications-off-outline" title="All calm right now" body="You have no active budget alerts." />
        )}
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 10,
  },
  greeting: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.muted,
  },
  name: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.ink,
    lineHeight: 31,
  },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  bellDotText: {
    color: '#FFFFFF',
    fontFamily: fonts.extraBold,
    fontSize: 9.5,
  },
  avatarBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontFamily: fonts.extraBold,
    fontSize: 17,
  },
  heroCard: {
    borderRadius: radius.xxl,
    padding: 20,
    marginBottom: 14,
    ...shadow.mint,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: 'rgba(255,255,255,0.88)',
  },
  heroValue: {
    fontFamily: fonts.extraBold,
    fontSize: 36,
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: -0.6,
  },
  heroBadge: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  heroBadgeText: {
    color: '#FFFFFF',
    fontFamily: fonts.extraBold,
    fontSize: 11.5,
  },
  heroStats: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.1)',
    borderRadius: radius.lg,
    paddingVertical: 11,
    paddingHorizontal: 10,
    marginTop: 14,
  },
  heroStatItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroStatIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: 4,
  },
  heroStatLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.8)',
  },
  heroStatVal: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  heroMonth: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: 'rgba(255,255,255,0.85)',
  },
  nemoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: colors.mintBorder,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  nemoTag: {
    fontFamily: fonts.extraBold,
    fontSize: 10,
    color: colors.mintDeep,
    letterSpacing: 0.7,
  },
  nemoText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.ink,
    lineHeight: 18,
  },
  nemoCta: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    color: colors.mintDeep,
    marginTop: 4,
  },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 8,
  },
  quickBtn: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadow.soft,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickLabel: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.inkSoft,
    textAlign: 'center',
    lineHeight: 14,
  },
  budTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  budSpent: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.ink,
  },
  budOf: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.muted,
  },
  budSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  legend: {
    flex: 1,
    gap: 10,
  },
  legRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 7,
  },
  legLabel: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  legPct: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: colors.muted,
    marginRight: 7,
  },
  legAmt: {
    fontFamily: fonts.extraBold,
    fontSize: 12.5,
    color: colors.ink,
  },
  goalCard: {
    width: 168,
    padding: 14,
  },
  goalIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.ink,
  },
  goalAmt: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.mintDeep,
    marginTop: 3,
  },
  goalTarget: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: colors.muted,
  },
  insightCard: {
    width: 238,
    borderRadius: radius.xl,
    padding: 15,
  },
  insTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    marginBottom: 4,
  },
  insBody: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.inkSoft,
    lineHeight: 17,
  },
  insAction: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    marginTop: 10,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  txDivider: {
    borderBottomWidth: 1,
    borderColor: colors.borderLight,
  },
  txIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txDesc: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.ink,
  },
  txMeta: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 1,
  },
  txAmt: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
  },
  alertTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14.5,
    color: colors.ink,
  },
  alertBody: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.inkSoft,
    marginTop: 3,
    lineHeight: 18,
  },
});
