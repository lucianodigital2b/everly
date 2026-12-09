import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { LANGUAGE, t } from '../i18n';
import { posthog } from '../services/posthog';
import type { Receipt } from '../services/receipts';

export type BudgetCategory = {
  id: string;
  name: string;
  share: number;
  color: string;
};

export type Installment = {
  id: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  paid: boolean;
  /** Proof of payment for this installment. Optional: older data has none. */
  receipts?: Receipt[];
};

export type Expense = {
  id: string;
  categoryId: string;
  label: string;
  estimated: number;
  paid: number;
  createdAt: number;
  dueDate: string | null; // YYYY-MM-DD
  taskId: string | null;
  // Split into monthly payments ("10x no cartão"). When set, the installments
  // are the source of truth: `paid` is the sum of the paid ones and `dueDate`
  // is the next unpaid one, kept in sync by normalizeExpense() so every screen
  // that only reads paid/dueDate keeps working.
  installments: Installment[] | null;
  /** Proof of payment for a single-payment expense (installments carry their own). */
  receipts?: Receipt[];
};

/** One payment the couple still owes: a whole expense or one installment. */
export type PendingPayment = {
  expenseId: string;
  installmentId: string | null;
  label: string;
  categoryId: string;
  amount: number;
  dueDate: string | null;
  /** 1-based position and count, for "3/10". Null for a single payment. */
  index: number | null;
  count: number | null;
};

const DEFAULT_CATEGORIES: BudgetCategory[] = [
  { id: 'venue', name: t('budgetData.categories.venue'), share: 0.3, color: '#C77E8D' },
  { id: 'catering', name: t('budgetData.categories.catering'), share: 0.25, color: '#E6A9B4' },
  { id: 'photo', name: t('budgetData.categories.photo'), share: 0.12, color: '#8FA9C7' },
  { id: 'attire', name: t('budgetData.categories.attire'), share: 0.08, color: '#B7A3D6' },
  { id: 'flowers', name: t('budgetData.categories.flowers'), share: 0.08, color: '#9DC3A8' },
  { id: 'music', name: t('budgetData.categories.music'), share: 0.05, color: '#E8C48F' },
  { id: 'rings', name: t('budgetData.categories.rings'), share: 0.04, color: '#D4A5A5' },
  { id: 'paper', name: t('budgetData.categories.paper'), share: 0.02, color: '#A8B5C0' },
  { id: 'other', name: t('budgetData.categories.other'), share: 0.06, color: '#C9B79C' },
];

export const BUDGET_ITEM_SUGGESTIONS: Record<string, string[]> = {
  venue: [
    t('budgetData.suggestions.venue.rental'),
    t('budgetData.suggestions.venue.ceremonyFee'),
    t('budgetData.suggestions.venue.chairsTables'),
    t('budgetData.suggestions.venue.deposit'),
  ],
  catering: [
    t('budgetData.suggestions.catering.perGuest'),
    t('budgetData.suggestions.catering.barDrinks'),
    t('budgetData.suggestions.catering.weddingCake'),
    t('budgetData.suggestions.catering.serviceStaff'),
  ],
  photo: [
    t('budgetData.suggestions.photo.photographer'),
    t('budgetData.suggestions.photo.videographer'),
    t('budgetData.suggestions.photo.engagementShoot'),
    t('budgetData.suggestions.photo.album'),
  ],
  attire: [
    t('budgetData.suggestions.attire.dress'),
    t('budgetData.suggestions.attire.suitOrTux'),
    t('budgetData.suggestions.attire.alterations'),
    t('budgetData.suggestions.attire.hairMakeup'),
    t('budgetData.suggestions.attire.shoesAccessories'),
  ],
  flowers: [
    t('budgetData.suggestions.flowers.bouquets'),
    t('budgetData.suggestions.flowers.centerpieces'),
    t('budgetData.suggestions.flowers.ceremonyArch'),
    t('budgetData.suggestions.flowers.boutonnieres'),
  ],
  music: [
    t('budgetData.suggestions.music.dj'),
    t('budgetData.suggestions.music.band'),
    t('budgetData.suggestions.music.ceremonyMusicians'),
    t('budgetData.suggestions.music.soundLighting'),
  ],
  rings: [
    t('budgetData.suggestions.rings.engagementRing'),
    t('budgetData.suggestions.rings.weddingBands'),
    t('budgetData.suggestions.rings.engraving'),
  ],
  paper: [
    t('budgetData.suggestions.paper.saveTheDates'),
    t('budgetData.suggestions.paper.invitations'),
    t('budgetData.suggestions.paper.postage'),
    t('budgetData.suggestions.paper.signage'),
  ],
  other: [
    t('budgetData.suggestions.other.officiant'),
    t('budgetData.suggestions.other.marriageLicense'),
    t('budgetData.suggestions.other.favors'),
    t('budgetData.suggestions.other.transportation'),
    t('budgetData.suggestions.other.honeymoon'),
  ],
};

const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Same day `months` later, clamped to the end of shorter months (31 jan -> 28 feb). */
export function addMonthsISO(iso: string, months: number): string {
  const start = parseISO(iso);
  const day = start.getDate();
  const target = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return toISO(target);
}

export const MAX_INSTALLMENTS = 48;

/**
 * Splits `total` into `count` monthly installments starting on `firstDueDate`.
 * Whole amounts; the cents/remainder go on the first installment so the sum is
 * exactly the total. `previous` keeps ids, paid flags and receipts by position,
 * so changing the count or the date doesn't lose what was already paid.
 */
export function buildInstallments(
  total: number,
  count: number,
  firstDueDate: string,
  previous: Installment[] = [],
): Installment[] {
  const n = Math.max(1, Math.min(MAX_INSTALLMENTS, Math.floor(count)));
  const safeTotal = Math.max(0, Math.round(total));
  const base = Math.floor(safeTotal / n);
  const remainder = safeTotal - base * n;

  return Array.from({ length: n }, (_, i) => ({
    id: previous[i]?.id ?? generateId() + i,
    amount: i === 0 ? base + remainder : base,
    dueDate: addMonthsISO(firstDueDate, i),
    paid: previous[i]?.paid ?? false,
    receipts: previous[i]?.receipts ?? [],
  }));
}

/** Every receipt file the budget points to, to keep them when pruning. */
export function referencedReceiptFiles(expenses: Expense[]): string[] {
  const files: string[] = [];
  for (const expense of expenses) {
    for (const r of expense.receipts ?? []) files.push(r.file);
    for (const inst of expense.installments ?? []) {
      for (const r of inst.receipts ?? []) files.push(r.file);
    }
  }
  return files;
}

/** How many receipts an expense has, across its installments. */
export function receiptCount(expense: Expense): number {
  return (
    (expense.receipts?.length ?? 0) +
    (expense.installments ?? []).reduce((sum, i) => sum + (i.receipts?.length ?? 0), 0)
  );
}

/** Re-derives `paid` and `dueDate` from the installments, when there are any. */
export function normalizeExpense(expense: Expense): Expense {
  const list = expense.installments;
  if (!list || list.length === 0) {
    return { ...expense, installments: null };
  }
  const paid = list.reduce((sum, i) => sum + (i.paid ? i.amount : 0), 0);
  const next = list.find((i) => !i.paid);
  return {
    ...expense,
    paid,
    dueDate: next ? next.dueDate : list[list.length - 1].dueDate,
  };
}

/** The next unpaid installment, or null (single payment or all paid). */
export function nextInstallment(expense: Expense): Installment | null {
  return expense.installments?.find((i) => !i.paid) ?? null;
}

/** What the "next payment" of this expense is worth. */
export function nextPaymentAmount(expense: Expense): number {
  const next = nextInstallment(expense);
  if (next) return next.amount;
  return Math.max(0, expense.estimated - expense.paid);
}

/** Every payment still owed, one row per unpaid installment. */
export function pendingPayments(expenses: Expense[]): PendingPayment[] {
  const out: PendingPayment[] = [];
  for (const expense of expenses) {
    const list = expense.installments;
    if (list && list.length > 0) {
      list.forEach((inst, i) => {
        if (inst.paid || inst.amount <= 0) return;
        out.push({
          expenseId: expense.id,
          installmentId: inst.id,
          label: expense.label,
          categoryId: expense.categoryId,
          amount: inst.amount,
          dueDate: inst.dueDate,
          index: i + 1,
          count: list.length,
        });
      });
      continue;
    }
    const left = expense.estimated - expense.paid;
    if (left <= 0) continue;
    out.push({
      expenseId: expense.id,
      installmentId: null,
      label: expense.label,
      categoryId: expense.categoryId,
      amount: left,
      dueDate: expense.dueDate,
      index: null,
      count: null,
    });
  }
  return out;
}

export type MonthTotal = {
  month: string; // YYYY-MM
  total: number;
  count: number;
};

/**
 * What's due in each of the next `months` months, starting with the current
 * one. Anything already overdue is folded into the current month, since it
 * still has to be paid now.
 */
export function monthlySchedule(expenses: Expense[], months = 6, today = new Date()): MonthTotal[] {
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth() + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const totals = new Map(keys.map((k) => [k, { month: k, total: 0, count: 0 }]));
  const currentKey = keys[0];

  for (const payment of pendingPayments(expenses)) {
    if (!payment.dueDate) continue;
    const key = payment.dueDate.slice(0, 7);
    const bucket = totals.get(key < currentKey ? currentKey : key);
    if (!bucket) continue;
    bucket.total += payment.amount;
    bucket.count += 1;
  }

  return keys.map((k) => totals.get(k)!);
}

type BudgetState = {
  total: number | null;
  categories: BudgetCategory[];
  expenses: Expense[];
  setTotal: (n: number) => void;
  addExpense: (p: {
    categoryId: string;
    label: string;
    estimated: number;
    paid: number;
    dueDate?: string | null;
    taskId?: string | null;
    installments?: Installment[] | null;
    receipts?: Receipt[];
  }) => string;
  updateExpense: (
    id: string,
    patch: Partial<Omit<Expense, 'id' | 'createdAt'>>,
  ) => void;
  removeExpense: (id: string) => void;
  /** Pays the whole expense: every installment, or the full amount. */
  markPaid: (id: string) => void;
  /** Pays the next unpaid installment (or the whole expense if not split). */
  payNext: (id: string) => void;
  toggleInstallmentPaid: (expenseId: string, installmentId: string) => void;
};

export const useBudgetStore = create<BudgetState>()(
  persist(
    (set, get) => ({
      total: null,
      categories: DEFAULT_CATEGORIES,
      expenses: [],

      setTotal: (n) => {
        posthog.capture('budget_set', { has_total: true });
        set({ total: n });
      },

      addExpense: (p) => {
        const id = generateId();
        const expense: Expense = normalizeExpense({
          id,
          categoryId: p.categoryId,
          label: p.label,
          estimated: p.estimated,
          paid: p.paid,
          createdAt: Date.now(),
          dueDate: p.dueDate ?? null,
          taskId: p.taskId ?? null,
          installments: p.installments ?? null,
          receipts: p.receipts ?? [],
        });
        posthog.capture('expense_added', { expense_id: id });
        set((state) => ({ expenses: [...state.expenses, expense] }));
        return id;
      },

      updateExpense: (id, patch) =>
        set((state) => ({
          expenses: state.expenses.map((expense) =>
            expense.id === id ? normalizeExpense({ ...expense, ...patch }) : expense,
          ),
        })),

      removeExpense: (id) => {
        const exists = get().expenses.some((expense) => expense.id === id);
        if (exists) posthog.capture('expense_removed', { expense_id: id });
        set((state) => ({
          expenses: state.expenses.filter((expense) => expense.id !== id),
        }));
      },

      markPaid: (id) => {
        const exists = get().expenses.some((expense) => expense.id === id);
        if (exists) posthog.capture('expense_paid', { expense_id: id });
        set((state) => ({
          expenses: state.expenses.map((expense) => {
            if (expense.id !== id) return expense;
            if (expense.installments?.length) {
              return normalizeExpense({
                ...expense,
                installments: expense.installments.map((i) => ({ ...i, paid: true })),
              });
            }
            return { ...expense, paid: expense.estimated };
          }),
        }));
      },

      payNext: (id) => {
        const exists = get().expenses.some((expense) => expense.id === id);
        if (exists) posthog.capture('expense_paid', { expense_id: id });
        set((state) => ({
          expenses: state.expenses.map((expense) => {
            if (expense.id !== id) return expense;
            const next = nextInstallment(expense);
            if (!next) return { ...expense, paid: expense.estimated };
            return normalizeExpense({
              ...expense,
              installments: expense.installments!.map((i) =>
                i.id === next.id ? { ...i, paid: true } : i,
              ),
            });
          }),
        }));
      },

      toggleInstallmentPaid: (expenseId, installmentId) => {
        const expense = get().expenses.find((e) => e.id === expenseId);
        const installment = expense?.installments?.find(
          (i) => i.id === installmentId,
        );
        if (expense && installment && !installment.paid) {
          posthog.capture('expense_paid', { expense_id: expenseId });
        }
        set((state) => ({
          expenses: state.expenses.map((expense) =>
            expense.id === expenseId && expense.installments
              ? normalizeExpense({
                  ...expense,
                  installments: expense.installments.map((i) =>
                    i.id === installmentId ? { ...i, paid: !i.paid } : i,
                  ),
                })
              : expense,
          ),
        }));
      },
    }),
    {
      name: 'budget-store',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persistedState, _version) => {
        const state = (persistedState ?? {}) as Partial<BudgetState>;
        return {
          total: state.total ?? null,
          categories: state.categories ?? DEFAULT_CATEGORIES,
          expenses: (state.expenses ?? []).map((expense: any) => ({
            ...expense,
            dueDate: expense.dueDate ?? null,
            taskId: expense.taskId ?? null,
            installments: expense.installments ?? null,
          })),
        } as BudgetState;
      },
    },
  ),
);

export function budgetSummary(
  state: Pick<BudgetState, 'total' | 'categories' | 'expenses'>,
) {
  const estimated = state.expenses.reduce((sum, expense) => sum + expense.estimated, 0);
  const paid = state.expenses.reduce((sum, expense) => sum + expense.paid, 0);
  const pending = state.expenses.reduce(
    (sum, expense) => sum + Math.max(0, expense.estimated - expense.paid),
    0,
  );
  const total = state.total;
  const remaining = (total ?? 0) - estimated;

  const byCategory = state.categories.map((category) => {
    const categoryExpenses = state.expenses.filter(
      (expense) => expense.categoryId === category.id,
    );
    const categoryEstimated = categoryExpenses.reduce(
      (sum, expense) => sum + expense.estimated,
      0,
    );
    const categoryPaid = categoryExpenses.reduce(
      (sum, expense) => sum + expense.paid,
      0,
    );

    return {
      category,
      allocated: (total ?? 0) * category.share,
      estimated: categoryEstimated,
      paid: categoryPaid,
      count: categoryExpenses.length,
    };
  });

  return {
    total,
    estimated,
    paid,
    pending,
    remaining,
    byCategory,
  };
}

// Money follows the app language: Portuguese shows reais (R$ 1.234, R$ 50 mil),
// everything else dollars ($1,234, $50k). The amounts are whatever the couple
// typed; there is no conversion.
const PT = LANGUAGE === 'pt';
export const CURRENCY_SYMBOL = PT ? 'R$' : '$';
const THOUSANDS = PT ? '.' : ',';

export function formatUsd(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  const sign = safe < 0 ? '-' : '';
  const rounded = Math.round(Math.abs(safe));
  const withThousands = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS);
  return PT ? `${sign}R$ ${withThousands}` : `${sign}$${withThousands}`;
}

export function compactUsd(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  const short = (v: number) => {
    const text = v.toFixed(1).replace(/\.0$/, '');
    return PT ? text.replace('.', ',') : text;
  };

  if (abs >= 1_000_000) {
    return PT ? `${sign}R$ ${short(abs / 1_000_000)} mi` : `${sign}$${short(abs / 1_000_000)}M`;
  }

  if (abs >= 1_000) {
    return PT ? `${sign}R$ ${short(abs / 1_000)} mil` : `${sign}$${short(abs / 1_000)}k`;
  }

  return formatUsd(safe);
}
