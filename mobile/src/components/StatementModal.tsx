import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest, uploadStatementFile } from '../api';
import { EXPENSE_CATEGORIES, formatBytes, formatMoney, getCategoryMeta } from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius } from '../theme';
import { ExtractedTx, StatementPreview } from '../types';
import { NemoMascot } from './NemoMascot';
import { Badge, Card, PillButton, SheetModal } from './UI';

export function StatementUploadPanel({
  onImported,
  compact = false,
}: {
  onImported: (count: number, summary?: StatementPreview['summary']) => void;
  compact?: boolean;
}) {
  const { currency, applySnapshot, showToast } = useApp();
  const [stage, setStage] = useState<'idle' | 'processing' | 'review' | 'error'>('idle');
  const [stageLabel, setStageLabel] = useState('');
  const [activeFileName, setActiveFileName] = useState('');
  const [activeFileSize, setActiveFileSize] = useState<number | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState('');
  const [statement, setStatement] = useState<StatementPreview | null>(null);
  const [rows, setRows] = useState<ExtractedTx[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [autoImported, setAutoImported] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const scanAndApply = async (
    fileMeta: { name: string; size?: number },
    uploadFn: () => Promise<StatementPreview>
  ) => {
    setActiveFileName(fileMeta.name);
    setActiveFileSize(fileMeta.size);
    setStage('processing');
    setErrorMsg('');
    setAutoImported(false);

    try {
      setStageLabel('Uploading statement…');
      const result = await uploadFn();
      const extractedRows = result.transactions || [];

      setStageLabel('Updating your transactions & insights…');
      const confirmed = await apiRequest(`/api/statements/${result.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ transactions: extractedRows }),
      });

      if (confirmed.snapshot) applySnapshot(confirmed.snapshot);
      setStatement({
        ...result,
        summary: confirmed.summary || result.summary,
      });
      setRows(extractedRows);
      setAutoImported(true);
      setStage('review');
      showToast(`Scanned & added ${confirmed.importedCount ?? extractedRows.length} transactions!`, 'mint');
    } catch (err: any) {
      const msg = err?.message || 'Unable to scan this statement. Please try another PDF or CSV.';
      setErrorMsg(msg);
      setStage('error');
      showToast(msg, 'coral');
    }
  };

  const pickFileAndScan = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/csv', 'text/comma-separated-values', 'image/*', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      await scanAndApply(
        { name: asset.name, size: asset.size },
        () =>
          uploadStatementFile({
            uri: asset.uri,
            name: asset.name,
            mimeType: asset.mimeType,
            webFile: (asset as any).file,
          })
      );
    } catch (err: any) {
      const msg = err?.message || 'Could not open file picker. Try again or load the sample statement.';
      setErrorMsg(msg);
      setStage('error');
      showToast(msg, 'coral');
    }
  };

  const loadSample = () => {
    void scanAndApply(
      { name: 'Sample_Bank_Statement.pdf', size: 84210 },
      () => apiRequest<StatementPreview>('/api/statements/sample', { method: 'POST' })
    );
  };

  const updateRow = (id: string, patch: Partial<ExtractedTx>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setAutoImported(false);
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    setAutoImported(false);
  };

  const saveOrFinish = async () => {
    if (!statement) return;
    if (autoImported) {
      onImported(rows.length, statement.summary);
      setStage('idle');
      setStatement(null);
      setRows([]);
      return;
    }

    setConfirming(true);
    try {
      const data = await apiRequest(`/api/statements/${statement.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ transactions: rows }),
      });
      if (data.snapshot) applySnapshot(data.snapshot);
      showToast(`Updated ${data.importedCount} transactions!`, 'mint');
      onImported(data.importedCount, data.summary);
      setStage('idle');
      setStatement(null);
      setRows([]);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update transactions', 'coral');
    } finally {
      setConfirming(false);
    }
  };

  const liveIncome = rows.filter((r) => r.type === 'income').reduce((s, r) => s + Number(r.amount || 0), 0);
  const liveExpense = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.amount || 0), 0);

  if (stage === 'processing') {
    return (
      <Card style={styles.centerCard}>
        <NemoMascot mood="thinking" size={compact ? 96 : 118} />
        <Text style={styles.procTitle}>Scanning statement…</Text>
        {activeFileName ? (
          <Text style={styles.procFile} numberOfLines={1}>
            {activeFileName}{activeFileSize ? ` · ${formatBytes(activeFileSize)}` : ''}
          </Text>
        ) : null}
        <Text style={styles.procSub}>{stageLabel || 'Reading dates, descriptions & amounts…'}</Text>
        <ActivityIndicator color={colors.mint} style={{ marginTop: 14 }} />
      </Card>
    );
  }

  if (stage === 'review' && statement) {
    return (
      <View>
        <Card style={styles.summaryCard}>
          <View style={styles.summaryTop}>
            <View style={{ flex: 1 }}>
              <Badge label={autoImported ? 'SCANNED · IMPORTED' : 'EDITED · UNSAVED'} tone={autoImported ? 'mint' : 'gold'} />
              <Text style={styles.stmtName} numberOfLines={1}>{statement.filename}</Text>
            </View>
            <Pressable onPress={pickFileAndScan} hitSlop={8}>
              <Text style={styles.changeLink}>Upload new</Text>
            </Pressable>
          </View>
          <View style={styles.sumMetrics}>
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Income</Text>
              <Text style={[styles.sumVal, { color: colors.mintDeep }]}>{formatMoney(liveIncome, currency)}</Text>
            </View>
            <View style={styles.sumDivider} />
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Expenses</Text>
              <Text style={styles.sumVal}>{formatMoney(liveExpense, currency)}</Text>
            </View>
            <View style={styles.sumDivider} />
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Items</Text>
              <Text style={styles.sumVal}>{rows.length}</Text>
            </View>
          </View>
          {statement.summary?.recurringCount > 0 ? (
            <View style={styles.recHint}>
              <Ionicons name="repeat" size={14} color={colors.lavender} style={{ marginRight: 6 }} />
              <Text style={styles.recHintText}>
                Nemo spotted {statement.summary.recurringCount} likely recurring bills & subscriptions.
              </Text>
            </View>
          ) : null}
        </Card>

        <Text style={styles.reviewHeading}>Tap any row to tweak category, type, or amount</Text>

        <View style={{ maxHeight: compact ? 270 : 340 }}>
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {rows.map((tx) => {
              const cat = getCategoryMeta(tx.category);
              const isOpen = editingId === tx.id;
              return (
                <Card key={tx.id} style={styles.txRow}>
                  <Pressable onPress={() => setEditingId(isOpen ? null : tx.id)} style={styles.txHead}>
                    <View style={[styles.txIcon, { backgroundColor: tx.type === 'income' ? colors.mintSoft : cat.softBg }]}>
                      <Ionicons
                        name={(tx.type === 'income' ? 'arrow-down-circle-outline' : cat.icon) as any}
                        size={18}
                        color={tx.type === 'income' ? colors.mintDeep : cat.color}
                      />
                    </View>
                    <View style={{ flex: 1, marginHorizontal: 10 }}>
                      <Text style={styles.txDesc} numberOfLines={1}>{tx.description}</Text>
                      <Text style={styles.txMeta}>
                        {tx.date} · {tx.type === 'income' ? 'Income' : cat.label}
                        {tx.isRecurring ? ' · Recurring' : ''}
                      </Text>
                    </View>
                    <Text style={[styles.txAmt, { color: tx.type === 'income' ? colors.mintDeep : colors.ink }]}>
                      {tx.type === 'income' ? '+' : '-'}{formatMoney(tx.amount, currency)}
                    </Text>
                  </Pressable>

                  {isOpen ? (
                    <View style={styles.txEditor}>
                      <View style={styles.txEditRow}>
                        <TextInput
                          value={tx.description}
                          onChangeText={(v) => updateRow(tx.id, { description: v })}
                          style={styles.miniInput}
                          placeholder="Description"
                        />
                        <TextInput
                          value={String(tx.amount)}
                          keyboardType="decimal-pad"
                          onChangeText={(v) => updateRow(tx.id, { amount: parseFloat(v) || 0 })}
                          style={[styles.miniInput, { width: 92, flex: 0 }]}
                          placeholder="Amount"
                        />
                      </View>
                      <View style={styles.typeToggle}>
                        {(['expense', 'income'] as const).map((t) => (
                          <Pressable
                            key={t}
                            onPress={() => updateRow(tx.id, { type: t })}
                            style={[styles.typeChip, tx.type === t && styles.typeChipActive]}
                          >
                            <Text style={[styles.typeChipText, tx.type === t && { color: colors.mintDeep }]}>
                              {t === 'expense' ? 'Expense' : 'Income'}
                            </Text>
                          </Pressable>
                        ))}
                        <Pressable onPress={() => removeRow(tx.id)} style={styles.delChip}>
                          <Ionicons name="trash-outline" size={14} color={colors.coral} />
                          <Text style={styles.delChipText}>Remove</Text>
                        </Pressable>
                      </View>
                      {tx.type === 'expense' ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                          {EXPENSE_CATEGORIES.map((c) => (
                            <Pressable
                              key={c.id}
                              onPress={() => updateRow(tx.id, { category: c.id })}
                              style={[
                                styles.catMini,
                                tx.category === c.id && { backgroundColor: c.softBg, borderColor: c.color },
                              ]}
                            >
                              <Text style={[styles.catMiniText, tx.category === c.id && { color: c.color }]}>
                                {c.label}
                              </Text>
                            </Pressable>
                          ))}
                        </ScrollView>
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </ScrollView>
        </View>

        <PillButton
          label={autoImported ? 'Done' : `Save ${rows.length} updated transactions`}
          icon="checkmark-circle-outline"
          loading={confirming}
          disabled={!autoImported && rows.length === 0}
          onPress={saveOrFinish}
          style={{ marginTop: 14 }}
        />
      </View>
    );
  }

  return (
    <View>
      <Pressable onPress={pickFileAndScan} style={styles.dropzone}>
        <View style={styles.dropIcon}>
          <Ionicons name="cloud-upload-outline" size={30} color={colors.mintDeep} />
        </View>
        <Text style={styles.dropTitle}>Upload statement (PDF, CSV, or Image)</Text>
        <Text style={styles.dropSub}>
          Works with any bank statement, scanned PDF, or screenshot — Nemo auto-scans and updates your numbers instantly.
        </Text>
      </Pressable>

      {stage === 'error' && errorMsg ? (
        <Card style={styles.errCard}>
          <Ionicons name="alert-circle" size={18} color={colors.coral} style={{ marginRight: 8, marginTop: 1 }} />
          <Text style={styles.errText}>{errorMsg}</Text>
        </Card>
      ) : null}

      <View style={{ marginTop: 12, gap: 10 }}>
        <PillButton label="Choose PDF, CSV, or Image" icon="document-attach-outline" onPress={pickFileAndScan} />
        <PillButton
          label="Try a sample bank statement"
          variant="secondary"
          icon="flash-outline"
          onPress={loadSample}
        />
      </View>
    </View>
  );
}

export function StatementModal() {
  const { statementModalOpen, setStatementModalOpen } = useApp();
  return (
    <SheetModal
      visible={statementModalOpen}
      title="Import Bank Statement"
      onClose={() => setStatementModalOpen(false)}
    >
      <StatementUploadPanel
        compact
        onImported={() => {
          setStatementModalOpen(false);
        }}
      />
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  dropzone: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.mintBorder,
    backgroundColor: colors.mintSoft,
    borderRadius: radius.xl,
    paddingVertical: 26,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  dropIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dropTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.ink,
    textAlign: 'center',
  },
  dropSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.inkSoft,
    textAlign: 'center',
    marginTop: 5,
    lineHeight: 18,
  },
  errCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.coralSoft,
    borderColor: '#F7C9C3',
    marginTop: 12,
  },
  errText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
    color: colors.coral,
    lineHeight: 18,
  },
  centerCard: {
    alignItems: 'center',
    paddingVertical: 30,
  },
  procTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.ink,
    marginTop: 12,
  },
  procFile: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.mintDeep,
    marginTop: 4,
    maxWidth: '88%',
  },
  procSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    textAlign: 'center',
  },
  summaryCard: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.mintBorder,
    marginBottom: 10,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  stmtName: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.ink,
    marginTop: 6,
  },
  changeLink: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.mintDeep,
  },
  sumMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sumCell: {
    flex: 1,
    alignItems: 'center',
  },
  sumDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.mintBorder,
  },
  sumLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.muted,
  },
  sumVal: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.ink,
    marginTop: 2,
  },
  recHint: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.lavenderSoft,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 10,
  },
  recHintText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.lavender,
    flex: 1,
  },
  reviewHeading: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
    marginBottom: 8,
  },
  txRow: {
    padding: 12,
    marginBottom: 8,
  },
  txHead: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  txIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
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
  txEditor: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.borderLight,
  },
  txEditRow: {
    flexDirection: 'row',
    gap: 8,
  },
  miniInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.ink,
    backgroundColor: '#FFFFFF',
  },
  typeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  typeChipActive: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.mint,
  },
  typeChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.muted,
  },
  delChip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 'auto',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: colors.coralSoft,
  },
  delChipText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.coral,
    marginLeft: 4,
  },
  catMini: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    marginRight: 6,
  },
  catMiniText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.inkSoft,
  },
});
