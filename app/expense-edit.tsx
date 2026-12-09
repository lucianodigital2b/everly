import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { BackButton } from '../components/BackButton';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';
import {
  MAX_INSTALLMENTS,
  buildInstallments,
  formatUsd,
  useBudgetStore,
  type Installment,
} from '../zustand/budget';
import { askPaymentReminderPermission } from '../services/paymentReminders';
import { pickReceipt, type Receipt } from '../services/receipts';
import { ReceiptStrip } from '../components/budget/ReceiptStrip';
import { Paperclip } from 'lucide-react-native';

import { t, LOCALE_TAG } from '../i18n';
import { PremiumOnly } from '../components/paywall/PremiumOnly';

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const DUE_FORMATTER = new Intl.DateTimeFormat(LOCALE_TAG, { month: 'short', day: 'numeric', year: 'numeric' });

function formatDue(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return DUE_FORMATTER.format(new Date(y, m - 1, d));
}

function ExpenseEditScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    id?: string | string[];
    categoryId?: string | string[];
    label?: string | string[];
    taskId?: string | string[];
  }>();

  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const preselectedCategoryId = Array.isArray(params.categoryId)
    ? params.categoryId[0]
    : params.categoryId;
  const labelParam = Array.isArray(params.label) ? params.label[0] : params.label;
  const taskIdParam = Array.isArray(params.taskId) ? params.taskId[0] : params.taskId;

  const addExpense = useBudgetStore((state) => state.addExpense);
  const updateExpense = useBudgetStore((state) => state.updateExpense);
  const removeExpense = useBudgetStore((state) => state.removeExpense);
  const categories = useBudgetStore((state) => state.categories);
  const existing = useBudgetStore((state) =>
    state.expenses.find((expense) => expense.id === id),
  );

  const [label, setLabel] = useState(existing?.label ?? labelParam ?? '');
  const [categoryId, setCategoryId] = useState(
    existing?.categoryId ?? preselectedCategoryId ?? categories[0]?.id ?? 'venue',
  );
  const [estimated, setEstimated] = useState(
    existing ? String(existing.estimated) : '',
  );
  const [paid, setPaid] = useState(existing ? String(existing.paid) : '');
  const [dueDate, setDueDate] = useState<string | null>(existing?.dueDate ?? null);
  // Which date the picker is editing: the single due date or the first installment.
  const [pickerTarget, setPickerTarget] = useState<'due' | 'first' | null>(null);

  // Split into monthly installments.
  const [split, setSplit] = useState(!!existing?.installments?.length);
  const [installmentCount, setInstallmentCount] = useState(
    existing?.installments?.length ? String(existing.installments.length) : '',
  );
  const [firstDue, setFirstDue] = useState<string | null>(
    existing?.installments?.[0]?.dueDate ?? existing?.dueDate ?? null,
  );
  // Paid flags and ids by position, so regenerating keeps what was paid.
  const [previousInstallments, setPreviousInstallments] = useState<Installment[]>(
    existing?.installments ?? [],
  );
  // Receipts of a single-payment expense (each installment carries its own).
  const [receipts, setReceipts] = useState<Receipt[]>(existing?.receipts ?? []);

  useEffect(() => {
    if (existing) {
      setLabel(existing.label);
      setCategoryId(existing.categoryId);
      setEstimated(String(existing.estimated));
      setPaid(String(existing.paid));
      setDueDate(existing.dueDate ?? null);
      setSplit(!!existing.installments?.length);
      setInstallmentCount(
        existing.installments?.length ? String(existing.installments.length) : '',
      );
      setFirstDue(existing.installments?.[0]?.dueDate ?? existing.dueDate ?? null);
      setPreviousInstallments(existing.installments ?? []);
      setReceipts(existing.receipts ?? []);
    } else {
      setLabel(labelParam ?? '');
      setCategoryId(
        preselectedCategoryId && categories.some((cat) => cat.id === preselectedCategoryId)
          ? preselectedCategoryId
          : categories[0]?.id ?? 'venue',
      );
      setEstimated('');
      setPaid('');
      setDueDate(null);
      setSplit(false);
      setInstallmentCount('');
      setFirstDue(null);
      setPreviousInstallments([]);
      setReceipts([]);
    }
  }, [existing, preselectedCategoryId, categories, labelParam]);

  const linkedTaskId = existing?.taskId ?? taskIdParam ?? null;

  const parsedCount = Math.min(MAX_INSTALLMENTS, Math.floor(Number(installmentCount) || 0));
  const parsedEstimatedValue = Math.max(0, Number(estimated) || 0);
  const installments = useMemo(
    () =>
      split && parsedCount >= 2 && firstDue && parsedEstimatedValue > 0
        ? buildInstallments(parsedEstimatedValue, parsedCount, firstDue, previousInstallments)
        : null,
    [split, parsedCount, firstDue, parsedEstimatedValue, previousInstallments],
  );
  const paidInstallments = installments?.filter((i) => i.paid).length ?? 0;
  const splitIncomplete = split && !installments;

  // Changes one installment. The tail beyond the current count is kept, so
  // typing a smaller count and then a bigger one doesn't lose paid flags or
  // receipts further down the list.
  const patchInstallment = (index: number, patch: (inst: Installment) => Installment) => {
    if (!installments || !firstDue) return;
    // Rebuilt from the latest state: a receipt arrives after the picker closes,
    // and the memoized list may be stale by then.
    setPreviousInstallments((prev) => {
      const current = buildInstallments(parsedEstimatedValue, parsedCount, firstDue, prev);
      const next = current.map((inst, i) => (i === index ? patch(inst) : inst));
      return [...next, ...prev.slice(next.length)];
    });
  };

  const toggleInstallment = (index: number) => {
    patchInstallment(index, (inst) => ({ ...inst, paid: !inst.paid }));
    void Haptics.selectionAsync();
  };

  // A receipt is proof the installment was paid, so attaching one also checks it.
  const addInstallmentReceipt = async (index: number) => {
    const receipt = await pickReceipt();
    if (!receipt) return;
    patchInstallment(index, (inst) => ({
      ...inst,
      paid: true,
      receipts: [...(inst.receipts ?? []), receipt],
    }));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const removeInstallmentReceipt = (index: number, receiptId: string) => {
    patchInstallment(index, (inst) => ({
      ...inst,
      receipts: (inst.receipts ?? []).filter((r) => r.id !== receiptId),
    }));
  };

  const addReceipt = async () => {
    const receipt = await pickReceipt();
    if (!receipt) return;
    setReceipts((list) => [...list, receipt]);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleSave = () => {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) return;

    const parsedEstimated = Math.max(0, Number(estimated) || 0);
    const parsedPaid = Math.max(0, Number(paid) || 0);
    // Split: the installments decide paid and dueDate (normalizeExpense). Turning
    // the split off keeps what was paid so far and the next due date, because the
    // hidden paid/due fields were loaded with those synced values.
    // Receipts are never dropped when the shape changes: switching to installments
    // moves the single-payment receipts to the 1st one, receipts of installments
    // cut by a smaller count go to the last one, and switching back to a single
    // payment gathers every installment's receipts.
    const splitInstallments = installments
      ? (() => {
          const dropped = previousInstallments
            .slice(installments.length)
            .flatMap((i) => i.receipts ?? []);
          const last = installments.length - 1;
          return installments.map((inst, i) => ({
            ...inst,
            receipts: [
              ...(i === 0 ? receipts : []),
              ...(inst.receipts ?? []),
              ...(i === last ? dropped : []),
            ],
          }));
        })()
      : null;

    const common = splitInstallments
      ? {
          label: trimmedLabel,
          categoryId,
          estimated: parsedEstimated,
          paid: 0,
          dueDate: null,
          installments: splitInstallments,
          receipts: [],
        }
      : {
          label: trimmedLabel,
          categoryId,
          estimated: parsedEstimated,
          paid: parsedPaid,
          dueDate,
          installments: null,
          receipts: [...receipts, ...previousInstallments.flatMap((i) => i.receipts ?? [])],
        };

    if (id) {
      updateExpense(id, common);
    } else {
      addExpense({
        ...common,
        taskId: taskIdParam || null,
      });
    }

    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // Ask for notifications in context: they just gave us a date to remind them of.
    const hasDate = installments ? installments.some((i) => !i.paid) : !!common.dueDate;
    if (hasDate) void askPaymentReminderPermission();
    router.back();
  };

  const handleRemove = () => {
    Alert.alert(t('expenseEdit.removeAlertTitle'), t('expenseEdit.removeAlertBody'), [
      { text: t('expenseEdit.cancel'), style: 'cancel' },
      {
        text: t('expenseEdit.remove'),
        style: 'destructive',
        onPress: () => {
          if (id) {
            removeExpense(id);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          }
          router.back();
        },
      },
    ]);
  };

  const handlePaidInFull = () => {
    const parsedEstimated = Math.max(0, Number(estimated) || 0);
    setPaid(parsedEstimated > 0 ? String(parsedEstimated) : '');
  };

  const canSave = label.trim().length > 0 && !splitIncomplete;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <BackButton fallback="/(tabs)/plan" />
          <Text style={styles.title}>{id ? t('expenseEdit.editExpense') : t('expenseEdit.addExpense')}</Text>
          <View style={styles.topBarRight} />
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('expenseEdit.label')}</Text>
            <TextInput
              style={styles.input}
              autoFocus={!id}
              value={label}
              onChangeText={setLabel}
              placeholder={t('expenseEdit.labelPlaceholder')}
              placeholderTextColor={colors.textTertiary}
            />
            {linkedTaskId ? (
              <Text style={styles.linkedTaskCaption}>{t('expenseEdit.linkedToPlanTask')}</Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('expenseEdit.category')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {categories.map((category) => {
                const selected = category.id === categoryId;
                return (
                  <Pressable
                    key={category.id}
                    style={[styles.chip, selected && styles.chipSelected]}
                    onPress={() => setCategoryId(category.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {category.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('expenseEdit.estimatedCost')}</Text>
            <TextInput
              style={styles.input}
              value={estimated}
              onChangeText={setEstimated}
              placeholder="$0"
              placeholderTextColor={colors.textTertiary}
              keyboardType="number-pad"
            />
          </View>

          <View style={[styles.switchRow, styles.card]}>
            <View style={styles.switchInfo}>
              <Text style={styles.switchTitle}>{t('expenseEdit.splitTitle')}</Text>
              <Text style={styles.switchSubtitle}>{t('expenseEdit.splitSubtitle')}</Text>
            </View>
            <Switch
              value={split}
              onValueChange={(value) => {
                setSplit(value);
                if (value && !firstDue) setFirstDue(dueDate);
              }}
              trackColor={{ false: colors.surface2, true: colors.accentDeep }}
              thumbColor={colors.ivory}
            />
          </View>

          {split ? (
            <>
              <View style={styles.splitRow}>
                <View style={[styles.fieldGroup, styles.splitCountField]}>
                  <Text style={styles.fieldLabel}>{t('expenseEdit.installmentCount')}</Text>
                  <TextInput
                    style={styles.input}
                    value={installmentCount}
                    onChangeText={(text) => setInstallmentCount(text.replace(/[^0-9]/g, ''))}
                    placeholder="10"
                    placeholderTextColor={colors.textTertiary}
                    keyboardType="number-pad"
                    maxLength={2}
                  />
                </View>
                <View style={[styles.fieldGroup, styles.splitDateField]}>
                  <Text style={styles.fieldLabel}>{t('expenseEdit.firstInstallment')}</Text>
                  <Pressable style={styles.dueDateRow} onPress={() => setPickerTarget('first')}>
                    <Text style={firstDue ? styles.dueDateText : styles.dueDatePlaceholder}>
                      {firstDue ? formatDue(firstDue) : t('expenseEdit.pickDate')}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {installments ? (
                <View style={styles.installmentList}>
                  <Text style={styles.installmentSummary}>
                    {t('expenseEdit.installmentSummary', {
                      count: installments.length,
                      amount: formatUsd(installments[installments.length - 1].amount),
                      paid: paidInstallments,
                    })}
                  </Text>
                  {installments.map((inst, index) => (
                    <View key={inst.id} style={styles.installmentItem}>
                    <Pressable
                      style={styles.installmentRow}
                      onPress={() => toggleInstallment(index)}
                      hitSlop={4}
                    >
                      <View style={[styles.checkCircle, inst.paid && styles.checkCircleOn]}>
                        {inst.paid ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                      <Text style={[styles.installmentLabel, inst.paid && styles.installmentPaidText]}>
                        {t('expenseEdit.installmentRow', {
                          index: index + 1,
                          count: installments.length,
                          date: formatDue(inst.dueDate),
                        })}
                      </Text>
                      <Text style={[styles.installmentAmount, inst.paid && styles.installmentPaidText]}>
                        {formatUsd(inst.amount)}
                      </Text>
                      <Pressable
                        style={[
                          styles.clipButton,
                          !!inst.receipts?.length && styles.clipButtonOn,
                        ]}
                        hitSlop={6}
                        onPress={(event) => {
                          event.stopPropagation?.();
                          void addInstallmentReceipt(index);
                        }}
                        accessibilityLabel={t('receipts.addTitle')}
                      >
                        <Paperclip
                          size={15}
                          color={inst.receipts?.length ? colors.accentDeep : colors.textSecondary}
                        />
                      </Pressable>
                    </Pressable>
                    {inst.receipts?.length ? (
                      <View style={styles.installmentReceipts}>
                        <ReceiptStrip
                          compact
                          receipts={inst.receipts}
                          onAdd={() => void addInstallmentReceipt(index)}
                          onRemove={(receiptId) => removeInstallmentReceipt(index, receiptId)}
                        />
                      </View>
                    ) : null}
                    </View>
                  ))}
                  <Text style={styles.installmentHint}>{t('expenseEdit.installmentHint')}</Text>
                </View>
              ) : (
                <Text style={styles.installmentHint}>{t('expenseEdit.splitMissing')}</Text>
              )}
            </>
          ) : (
            <>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('expenseEdit.amountPaid')}</Text>
              <TextInput
                style={styles.input}
                value={paid}
                onChangeText={setPaid}
                placeholder="$0"
                placeholderTextColor={colors.textTertiary}
                keyboardType="number-pad"
              />
              <Pressable style={styles.quickPaidButton} onPress={handlePaidInFull}>
                <Text style={styles.quickPaidText}>{t('expenseEdit.markAsPaidInFull')}</Text>
              </Pressable>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('expenseEdit.dueDate')}</Text>
              <Pressable
                style={styles.dueDateRow}
                onPress={() => setPickerTarget('due')}
              >
                <Text style={dueDate ? styles.dueDateText : styles.dueDatePlaceholder}>
                  {dueDate ? formatDue(dueDate) : t('expenseEdit.setDueDate')}
                </Text>
                {dueDate ? (
                  <Pressable
                    style={styles.clearDateButton}
                    hitSlop={8}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      setDueDate(null);
                    }}
                  >
                    <Text style={styles.clearDateButtonText}>✕</Text>
                  </Pressable>
                ) : null}
              </Pressable>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{t('receipts.sectionTitle')}</Text>
              {receipts.length ? (
                <ReceiptStrip
                  receipts={receipts}
                  onAdd={() => void addReceipt()}
                  onRemove={(receiptId) =>
                    setReceipts((list) => list.filter((r) => r.id !== receiptId))
                  }
                />
              ) : (
                <Pressable style={styles.addReceiptButton} onPress={() => void addReceipt()}>
                  <Paperclip size={16} color={colors.accentDeep} />
                  <Text style={styles.addReceiptText}>{t('receipts.addButton')}</Text>
                </Pressable>
              )}
              <Text style={styles.receiptCaption}>{t('receipts.caption')}</Text>
            </View>
            </>
          )}

          <Pressable
            style={[styles.primaryButton, !canSave && styles.primaryButtonDisabled]}
            disabled={!canSave}
            onPress={handleSave}
          >
            <Text style={styles.primaryButtonText}>{t('expenseEdit.save')}</Text>
          </Pressable>

          {id ? (
            <Pressable style={styles.removeButton} onPress={handleRemove}>
              <Text style={styles.removeButtonText}>{t('expenseEdit.removeExpense')}</Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <DateTimePickerModal
          isVisible={pickerTarget !== null}
          mode="date"
          date={(() => {
            const current = pickerTarget === 'first' ? firstDue : dueDate;
            return current ? parseISODate(current) : new Date();
          })()}
          onConfirm={(date) => {
            if (pickerTarget === 'first') setFirstDue(toISODate(date));
            else setDueDate(toISODate(date));
            setPickerTarget(null);
          }}
          onCancel={() => setPickerTarget(null)}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: colors.backgroundPrimary,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: colors.backgroundPrimary,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: typography.fonts.title,
    fontSize: typography.sizes.h3,
    color: colors.textPrimary,
  },
  topBarRight: {
    width: 44,
    height: 44,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 20,
  },
  fieldGroup: {
    gap: 8,
  },
  fieldLabel: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  input: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#2E2429',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 3,
  },
  linkedTaskCaption: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    marginTop: 4,
  },
  chipRow: {
    gap: 8,
    paddingRight: 20,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    backgroundColor: colors.accentDeep,
    borderColor: colors.accentDeep,
  },
  chipText: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
  },
  chipTextSelected: {
    color: colors.white,
  },
  quickPaidButton: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface2,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
  },
  quickPaidText: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.sizes.caption,
    color: colors.textPrimary,
  },
  dueDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#2E2429',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 3,
  },
  dueDateText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
  dueDatePlaceholder: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textTertiary,
  },
  clearDateButton: {
    backgroundColor: colors.surface2,
    borderRadius: 14,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearDateButtonText: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
  },
  primaryButton: {
    backgroundColor: colors.accent,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: colors.accentDeep,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 5,
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryButtonText: {
    fontFamily: typography.fonts.bold,
    fontSize: typography.sizes.button,
    color: colors.textPrimary,
  },
  card: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  switchTitle: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
  switchSubtitle: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
  },
  splitRow: {
    flexDirection: 'row',
    gap: 12,
  },
  splitCountField: {
    width: 110,
  },
  splitDateField: {
    flex: 1,
  },
  installmentList: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  installmentSummary: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    paddingVertical: 8,
  },
  installmentItem: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  installmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  installmentReceipts: {
    paddingLeft: 36,
    paddingBottom: 10,
  },
  clipButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  clipButtonOn: {
    backgroundColor: colors.accentBright,
  },
  addReceiptButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accentDeep,
  },
  addReceiptText: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.body,
    color: colors.accentDeep,
  },
  receiptCaption: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.textTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleOn: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  checkMark: {
    fontFamily: typography.fonts.bold,
    fontSize: 13,
    color: colors.white,
  },
  installmentLabel: {
    flex: 1,
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
  installmentAmount: {
    fontFamily: typography.fonts.semibold,
    fontSize: typography.sizes.body,
    color: colors.textPrimary,
  },
  installmentPaidText: {
    color: colors.textTertiary,
    textDecorationLine: 'line-through',
  },
  installmentHint: {
    fontFamily: typography.fonts.regular,
    fontSize: typography.sizes.caption,
    color: colors.textSecondary,
    paddingVertical: 8,
  },
  removeButton: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  removeButtonText: {
    fontFamily: typography.fonts.medium,
    fontSize: typography.sizes.body,
    color: colors.error,
  },
});

// Premium screen: see constants/premium.ts.
export default function ExpenseEditScreenRoute() {
  return (
    <PremiumOnly title={t('expenseEdit.title')}>
      <ExpenseEditScreen />
    </PremiumOnly>
  );
}
