import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../api';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_SOURCES,
  PAY_FREQUENCIES,
  formatMoney,
  getCategoryMeta,
  getIncomeSourceMeta,
  shortDate,
  toMonthly,
} from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius } from '../theme';
import { IncomeEntry, TransactionItem } from '../types';
import { Badge, Card, EmptyState, InputField, PillButton, SheetModal } from '../components/UI';

export function MoneyScreen() {
  const { snapshot, currency, applySnapshot, setStatementModalOpen, showToast } = useApp();
  const [subTab, setSubTab] = useState<'expenses' | 'income'>('expenses');
  const [period, setPeriod] = useState<'month' | 'last_month' | 'all'>('month');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);

  // Expense modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txCat, setTxCat] = useState('groceries');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txRecurring, setTxRecurring] = useState(false);

  // Income modal
  const [incModalOpen, setIncModalOpen] = useState(false);
  const [editingInc, setEditingInc] = useState<IncomeEntry | null>(null);
  const [incAmount, setIncAmount] = useState('');
  const [incLabel, setIncLabel] = useState('');
  const [incSource, setIncSource] = useState('salary');
  const [incFreq, setIncFreq] = useState('monthly');

  const [saving, setSaving] = useState(false);
  const sym = CURRENCIES[currency].symbol;

  const loadTransactions = async () => {
    try {
      const qs = new URLSearchParams({
        type: 'expense',
        period,
        category: catFilter,
        ...(search.trim() ? { q: search.trim() } : {}),
      });
      const res = await apiRequest<{ transactions: TransactionItem[] }>(`/api/transactions?${qs.toString()}`);
      setTransactions(res.transactions || []);
    } catch {
      setTransactions(snapshot?.allMonthTransactions?.filter((t) => t.type === 'expense') || []);
    }
  };

  useEffect(() => {
    loadTransactions();
  }, [period, catFilter, search, snapshot?.summary?.totalExpenses]);

  const openNewExpense = () => {
    setEditingTx(null);
    setTxAmount('');
    setTxDesc('');
    setTxCat('groceries');
    setTxDate(new Date().toISOString().slice(0, 10));
    setTxRecurring(false);
    setExpModalOpen(true);
  };

  const openEditExpense = (tx: TransactionItem) => {
    setEditingTx(tx);
    setTxAmount(String(tx.amount));
    setTxDesc(tx.description);
    setTxCat(tx.category);
    setTxDate(tx.date);
    setTxRecurring(Boolean(tx.is_recurring));
    setExpModalOpen(true);
  };

  const saveExpense = async () => {
    const amt = parseFloat(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid amount', 'coral');
      return;
    }
    setSaving(true);
    try {
      const body = JSON.stringify({
        type: 'expense',
        amount: amt,
        category: txCat,
        description: txDesc.trim() || getCategoryMeta(txCat).label,
        date: txDate.trim() || new Date().toISOString().slice(0, 10),
        isRecurring: txRecurring,
      });
      const res = editingTx
        ? await apiRequest(`/api/transactions/${editingTx.id}`, { method: 'PUT', body })
        : await apiRequest('/api/transactions', { method: 'POST', body });
      if (res.snapshot) applySnapshot(res.snapshot);
      setExpModalOpen(false);
      showToast(editingTx ? 'Expense updated' : 'Expense added', 'mint');
      loadTransactions();
    } catch (err: any) {
      showToast(err?.message || 'Could not save expense', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const deleteExpense = async () => {
    if (!editingTx) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/transactions/${editingTx.id}`, { method: 'DELETE' });
      if (res.snapshot) applySnapshot(res.snapshot);
      setExpModalOpen(false);
      showToast('Expense removed', 'ink');
      loadTransactions();
    } catch (err: any) {
      showToast(err?.message || 'Delete failed', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const openNewIncome = () => {
    setEditingInc(null);
    setIncAmount('');
    setIncLabel('');
    setIncSource('salary');
    setIncFreq('monthly');
    setIncModalOpen(true);
  };

  const openEditIncome = (inc: IncomeEntry) => {
    setEditingInc(inc);
    setIncAmount(String(inc.amount));
    setIncLabel(inc.label);
    setIncSource(inc.source);
    setIncFreq(inc.frequency);
    setIncModalOpen(true);
  };

  const saveIncome = async () => {
    const amt = parseFloat(incAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid income amount', 'coral');
      return;
    }
    setSaving(true);
    try {
      const body = JSON.stringify({
        amount: amt,
        source: incSource,
        label: incLabel.trim() || getIncomeSourceMeta(incSource).label,
        frequency: incFreq,
      });
      const res = editingInc
        ? await apiRequest(`/api/income/${editingInc.id}`, { method: 'PUT', body })
        : await apiRequest('/api/income', { method: 'POST', body });
      if (res.snapshot) applySnapshot(res.snapshot);
      setIncModalOpen(false);
      showToast(editingInc ? 'Income updated' : 'Income added', 'mint');
    } catch (err: any) {
      showToast(err?.message || 'Could not save income', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const deleteIncome = async () => {
    if (!editingInc) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/income/${editingInc.id}`, { method: 'DELETE' });
      if (res.snapshot) applySnapshot(res.snapshot);
      setIncModalOpen(false);
      showToast('Income removed', 'ink');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed', 'coral');
    } finally {
      setSaving(false);
    }
  };

  const incomeList = snapshot?.incomeEntries || [];
  const filteredTotal = transactions.reduce((s, t) => s + Number(t.amount || 0), 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.pageTitle}>Money</Text>
            <Text style={styles.pageSub}>Track income, expenses & bank statements</Text>
          </View>
          <Pressable onPress={() => setStatementModalOpen(true)} style={styles.scanBtn}>
            <Ionicons name="document-text-outline" size={16} color={colors.mintDeep} />
            <Text style={styles.scanText}>Scan PDF</Text>
          </Pressable>
        </View>

        {/* Sub-tab switch */}
        <View style={styles.switcher}>
          <Pressable
            onPress={() => setSubTab('expenses')}
            style={[styles.switchBtn, subTab === 'expenses' && styles.switchActive]}
          >
            <Text style={[styles.switchText, subTab === 'expenses' && styles.switchTextActive]}>
              Expenses ({formatMoney(snapshot?.summary?.totalExpenses ?? 0, currency, true)})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSubTab('income')}
            style={[styles.switchBtn, subTab === 'income' && styles.switchActive]}
          >
            <Text style={[styles.switchText, subTab === 'income' && styles.switchTextActive]}>
              Income ({formatMoney(snapshot?.summary?.monthlyIncome ?? 0, currency, true)})
            </Text>
          </Pressable>
        </View>

        {subTab === 'expenses' ? (
          <View>
            <View style={styles.actionRow}>
              <View style={styles.searchWrap}>
                <Ionicons name="search-outline" size={16} color={colors.muted} style={{ marginRight: 6 }} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search expenses…"
                  placeholderTextColor={colors.faint}
                  style={styles.searchInput}
                />
              </View>
              <Pressable onPress={openNewExpense} style={styles.addBtn}>
                <Ionicons name="add" size={22} color="#FFFFFF" />
              </Pressable>
            </View>

            {/* Period filter */}
            <View style={styles.periodRow}>
              {[
                { id: 'month', label: 'This month' },
                { id: 'last_month', label: 'Last month' },
                { id: 'all', label: 'All time' },
              ].map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => setPeriod(p.id as any)}
                  style={[styles.periodChip, period === p.id && styles.periodActive]}
                >
                  <Text style={[styles.periodText, period === p.id && styles.periodTextActive]}>{p.label}</Text>
                </Pressable>
              ))}
            </View>

            {/* Category filter */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <Pressable
                onPress={() => setCatFilter('all')}
                style={[styles.catChip, catFilter === 'all' && styles.catChipActive]}
              >
                <Text style={[styles.catChipText, catFilter === 'all' && styles.catChipTextActive]}>All</Text>
              </Pressable>
              {EXPENSE_CATEGORIES.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setCatFilter(c.id)}
                  style={[
                    styles.catChip,
                    catFilter === c.id && { backgroundColor: c.softBg, borderColor: c.color },
                  ]}
                >
                  <Text style={[styles.catChipText, catFilter === c.id && { color: c.color }]}>{c.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.summaryStrip}>
              <Text style={styles.stripLabel}>
                {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'} shown
              </Text>
              <Text style={styles.stripVal}>{formatMoney(filteredTotal, currency)}</Text>
            </View>

            {transactions.length > 0 ? (
              <Card style={{ paddingVertical: 6 }}>
                {transactions.map((tx, idx) => {
                  const cat = getCategoryMeta(tx.category);
                  return (
                    <Pressable
                      key={tx.id}
                      onPress={() => openEditExpense(tx)}
                      style={[styles.txRow, idx < transactions.length - 1 && styles.txDivider]}
                    >
                      <View style={[styles.txIcon, { backgroundColor: cat.softBg }]}>
                        <Ionicons name={cat.icon as any} size={18} color={cat.color} />
                      </View>
                      <View style={{ flex: 1, marginHorizontal: 10 }}>
                        <Text style={styles.txDesc} numberOfLines={1}>{tx.description}</Text>
                        <Text style={styles.txMeta}>
                          {shortDate(tx.date)} · {cat.label}
                          {tx.is_recurring ? ' · Recurring' : ''}
                          {tx.source === 'statement' ? ' · PDF' : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.txAmt}>-{formatMoney(tx.amount, currency)}</Text>
                        <Text style={styles.editHint}>Edit</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            ) : (
              <Card>
                <EmptyState
                  icon="receipt-outline"
                  title="No matching expenses"
                  body="Add an expense manually or import a bank statement PDF."
                  actionLabel="Add expense"
                  onAction={openNewExpense}
                />
              </Card>
            )}
          </View>
        ) : (
          <View>
            <Card style={styles.incHero}>
              <View style={{ flex: 1 }}>
                <Text style={styles.incHeroLabel}>Monthly normalized income</Text>
                <Text style={styles.incHeroVal}>{formatMoney(snapshot?.summary?.monthlyIncome ?? 0, currency)}</Text>
              </View>
              <PillButton label="Add income" icon="add" small onPress={openNewIncome} />
            </Card>

            {incomeList.length > 0 ? (
              <View style={{ gap: 10 }}>
                {incomeList.map((inc) => {
                  const meta = getIncomeSourceMeta(inc.source);
                  const freqLabel = PAY_FREQUENCIES.find((f) => f.id === inc.frequency)?.label || inc.frequency;
                  const monthlyVal = toMonthly(inc.amount, inc.frequency);
                  return (
                    <Card key={inc.id} onPress={() => openEditIncome(inc)} style={styles.incRow}>
                      <View style={[styles.txIcon, { backgroundColor: `${meta.color}1E` }]}>
                        <Ionicons name={meta.icon as any} size={19} color={meta.color} />
                      </View>
                      <View style={{ flex: 1, marginHorizontal: 10 }}>
                        <Text style={styles.txDesc}>{inc.label}</Text>
                        <Text style={styles.txMeta}>
                          {meta.label} · {freqLabel}
                          {inc.frequency !== 'monthly' ? ` (${formatMoney(monthlyVal, currency)}/mo)` : ''}
                        </Text>
                      </View>
                      <Text style={[styles.txAmt, { color: colors.mintDeep }]}>+{formatMoney(inc.amount, currency)}</Text>
                    </Card>
                  );
                })}
              </View>
            ) : (
              <Card>
                <EmptyState
                  icon="cash-outline"
                  title="No income streams added yet"
                  body="Add your salary, freelance work, or side income to calculate exact cash flow."
                  actionLabel="Add income"
                  onAction={openNewIncome}
                />
              </Card>
            )}
          </View>
        )}
      </ScrollView>

      {/* Add/Edit Expense Modal */}
      <SheetModal
        visible={expModalOpen}
        title={editingTx ? 'Edit Expense' : 'Add Expense'}
        onClose={() => setExpModalOpen(false)}
      >
        <InputField label="Amount" prefix={sym} keyboardType="decimal-pad" placeholder="0.00" value={txAmount} onChangeText={setTxAmount} />
        <InputField label="Description" placeholder="e.g., Trader Joe's, Uber, Coffee" value={txDesc} onChangeText={setTxDesc} />
        <InputField label="Date (YYYY-MM-DD)" placeholder="2026-12-18" value={txDate} onChangeText={setTxDate} />

        <Text style={styles.modalLabel}>Category</Text>
        <View style={styles.catGrid}>
          {EXPENSE_CATEGORIES.map((c) => {
            const active = txCat === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setTxCat(c.id)}
                style={[styles.catPick, active && { backgroundColor: c.softBg, borderColor: c.color }]}
              >
                <Ionicons name={c.icon as any} size={15} color={active ? c.color : colors.muted} />
                <Text style={[styles.catPickText, active && { color: c.color }]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.switchRow}>
          <View>
            <Text style={styles.switchTitle}>Recurring payment / subscription</Text>
            <Text style={styles.switchSub}>Nemo will include it in subscription audits</Text>
          </View>
          <Switch
            value={txRecurring}
            onValueChange={setTxRecurring}
            trackColor={{ false: colors.border, true: colors.mintBorder }}
            thumbColor={txRecurring ? colors.mint : '#FFFFFF'}
          />
        </View>

        <PillButton label={editingTx ? 'Save changes' : 'Add expense'} loading={saving} onPress={saveExpense} style={{ marginTop: 14 }} />
        {editingTx ? (
          <PillButton label="Delete expense" variant="danger" small onPress={deleteExpense} style={{ marginTop: 10 }} />
        ) : null}
      </SheetModal>

      {/* Add/Edit Income Modal */}
      <SheetModal
        visible={incModalOpen}
        title={editingInc ? 'Edit Income' : 'Add Income'}
        onClose={() => setIncModalOpen(false)}
      >
        <InputField label="Amount" prefix={sym} keyboardType="decimal-pad" placeholder="0.00" value={incAmount} onChangeText={setIncAmount} />
        <InputField label="Name / Label" placeholder="e.g., Main Salary, Design Retainer" value={incLabel} onChangeText={setIncLabel} />

        <Text style={styles.modalLabel}>Source</Text>
        <View style={styles.catGrid}>
          {INCOME_SOURCES.map((s) => {
            const active = incSource === s.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => setIncSource(s.id)}
                style={[styles.catPick, active && { backgroundColor: colors.mintSoft, borderColor: colors.mint }]}
              >
                <Text style={[styles.catPickText, active && { color: colors.mintDeep }]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.modalLabel}>Payment frequency</Text>
        <View style={styles.catGrid}>
          {PAY_FREQUENCIES.map((f) => {
            const active = incFreq === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setIncFreq(f.id)}
                style={[styles.catPick, active && { backgroundColor: colors.mintSoft, borderColor: colors.mint }]}
              >
                <Text style={[styles.catPickText, active && { color: colors.mintDeep }]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <PillButton label={editingInc ? 'Save income' : 'Add income'} loading={saving} onPress={saveIncome} style={{ marginTop: 14 }} />
        {editingInc ? (
          <PillButton label="Delete income" variant="danger" small onPress={deleteIncome} style={{ marginTop: 10 }} />
        ) : null}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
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
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.mintBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  scanText: {
    fontFamily: fonts.extraBold,
    fontSize: 12.5,
    color: colors.mintDeep,
  },
  switcher: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSoft,
    padding: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 14,
  },
  switchBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  switchActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  switchText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.muted,
  },
  switchTextActive: {
    color: colors.ink,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.ink,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  periodChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },
  periodActive: {
    backgroundColor: colors.ink,
  },
  periodText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  periodTextActive: {
    color: '#FFFFFF',
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    marginRight: 7,
  },
  catChipActive: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.mint,
  },
  catChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  catChipTextActive: {
    color: colors.mintDeep,
  },
  summaryStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  stripLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
  },
  stripVal: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.ink,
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
    color: colors.ink,
  },
  editHint: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    color: colors.mintDeep,
    marginTop: 1,
  },
  incHero: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mintSoft,
    borderColor: colors.mintBorder,
    marginBottom: 12,
  },
  incHeroLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.mintDeep,
  },
  incHeroVal: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.ink,
    marginTop: 2,
  },
  incRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
  },
  modalLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.inkSoft,
    marginBottom: 8,
    marginTop: 4,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  catPick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  catPickText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.inkSoft,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.lg,
    padding: 12,
    marginTop: 4,
  },
  switchTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.ink,
  },
  switchSub: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: colors.muted,
  },
});
