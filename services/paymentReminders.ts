import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';
import { t } from '../i18n';
import { formatUsd, pendingPayments, useBudgetStore, type Expense } from '../zustand/budget';

// PermissionResponse (expo-modules-core) doesn't resolve for tsc here.
type Perm = { granted: boolean; canAskAgain: boolean };

const PREFIX = 'payment-reminder-';
// iOS keeps at most 64 pending local notifications per app, shared with the
// trial reminder and anything else. The nearest 40 payments are plenty: the
// list is rebuilt every time the budget changes or the app opens.
const MAX_SCHEDULED = 40;
const REMIND_HOUR = 10;

/**
 * Asks for notification permission once, right after the couple saves a cost
 * with a due date. Never re-prompts after a "no".
 */
export async function askPaymentReminderPermission(): Promise<void> {
  try {
    const perm = (await Notifications.getPermissionsAsync()) as Perm;
    if (perm.granted || !perm.canAskAgain) return;
    const next = (await Notifications.requestPermissionsAsync()) as Perm;
    if (next.granted) await syncPaymentReminders(useBudgetStore.getState().expenses);
  } catch (e) {
    console.warn('[PaymentReminders] permission request failed', e);
  }
}

/**
 * One local notification the day before each unpaid payment (installment or
 * single cost), at 10:00. Cancels the previous set and schedules again, so it
 * is safe to call on every budget change. Only runs if permission was already
 * granted; it never prompts.
 */
export async function syncPaymentReminders(expenses: Expense[]): Promise<void> {
  try {
    const perm = (await Notifications.getPermissionsAsync()) as Perm;

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );
    if (!perm.granted) return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const now = Date.now();
    const upcoming = pendingPayments(expenses)
      .filter((p) => p.dueDate)
      .map((p) => {
        const [y, m, d] = p.dueDate!.split('-').map(Number);
        return { payment: p, fireAt: new Date(y, m - 1, d - 1, REMIND_HOUR, 0, 0) };
      })
      .filter(({ fireAt }) => fireAt.getTime() > now)
      .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime())
      .slice(0, MAX_SCHEDULED);

    for (const { payment, fireAt } of upcoming) {
      const title =
        payment.index && payment.count
          ? t('paymentReminder.titleInstallment', {
              label: payment.label,
              index: payment.index,
              count: payment.count,
            })
          : t('paymentReminder.title', { label: payment.label });
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${payment.expenseId}-${payment.installmentId ?? 'full'}`,
        content: {
          title,
          body: t('paymentReminder.body', { amount: formatUsd(payment.amount) }),
          data: { type: 'payment-reminder', url: '/budget?tab=payments' },
        },
        trigger: { type: SchedulableTriggerInputTypes.DATE, date: fireAt },
      });
    }
  } catch (e) {
    console.warn('[PaymentReminders] sync failed', e);
  }
}

/**
 * Keeps the reminders in step with the budget: once at startup (after the
 * store rehydrates) and again a moment after every change. Returns the
 * unsubscribe function.
 */
export function startPaymentReminderSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void syncPaymentReminders(useBudgetStore.getState().expenses);
    }, 1500);
  };

  const unsubHydrate = useBudgetStore.persist.onFinishHydration(schedule);
  if (useBudgetStore.persist.hasHydrated()) schedule();

  const unsubChange = useBudgetStore.subscribe((state, prev) => {
    if (state.expenses !== prev.expenses) schedule();
  });

  return () => {
    if (timer) clearTimeout(timer);
    unsubHydrate();
    unsubChange();
  };
}
