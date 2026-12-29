import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InfoButton } from '@/components/InfoButton';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { useProfileLES } from '@/features/home/hooks/useProfileLES';
import { fmtPay } from '@/features/home/utils/lesCalc';
import { useThemeColors } from '@/hooks/use-theme';
import {
  BudgetCategory,
  BudgetGroup,
  CUSTOM_PREFIX,
  GROUP_META,
  GROUP_ORDER,
  MAX_TOTAL_CATEGORIES,
  useBudgetStore,
} from '@/store/budget.store';
import { currentMonthKey, Expense, useExpensesStore } from '@/store/expenses.store';
import { localISODate, monthKeyLabel } from '@/utils/formatDate';
import { parseAmount } from '@/utils/parseAmount';
import {
  GOAL_CATEGORY_META,
  GoalCategory,
  SavingsGoal,
  useSavingsGoalsStore,
} from '@/store/savings-goals.store';

// ── Military savings tips ──────────────────────────────────────────────────────

const MIL_TIPS = [
  {
    id: 't1',
    icon: '🛡️',
    title: 'Emergency Fund First',
    body: 'Build 3–6 months of expenses before anything else. Military life brings PCS moves, ETS, and unexpected costs. Your emergency fund is your financial body armor.',
  },
  {
    id: 't2',
    icon: '📊',
    title: 'TSP Match = Free Money',
    body: 'Under BRS, the government matches up to 5% of base pay in your TSP. Not contributing at least 5% means leaving part of your compensation on the table every single month.',
  },
  {
    id: 't3',
    icon: '🏠',
    title: 'Make BAH Work For You',
    body: 'BAH is tax-free. If your rent is less than your BAH rate, the difference is yours to keep. Living below your BAH means you are turning a housing allowance into an investment.',
  },
  {
    id: 't4',
    icon: '✈️',
    title: 'Deploy to Save Aggressively',
    body: 'CZTE (Combat Zone Tax Exclusion) makes all pay tax-free during deployment. Combined with no housing costs, a 6-month deployment can be worth $15,000–$30,000+ in savings if you have a plan.',
  },
  {
    id: 't5',
    icon: '💳',
    title: 'The 50/30/20 Rule (Military Edition)',
    body: 'Aim for: 50% on needs (rent, food, bills), 20% on savings and debt payoff, 30% on wants. For junior enlisted, flip it — push savings to 30% while you have low expenses and guaranteed pay.',
  },
  {
    id: 't6',
    icon: '🎯',
    title: 'Automate Everything',
    body: 'Set up automatic TSP contributions, automatic Roth IRA transfers on payday, and automatic savings transfers. "Pay yourself first" works best when you never see the money in your checking account.',
  },
  {
    id: 't7',
    icon: '🚗',
    title: 'Avoid the Car Trap',
    body: 'The most common way service members destroy their finances is buying too much car on credit. A $600/month car payment on an E-4 salary is a financial own-goal. Keep payments under 15% of take-home pay.',
  },
  {
    id: 't8',
    icon: '📈',
    title: 'Compound Interest Is Your Ally',
    body: 'Investing $200/month starting at age 18 beats investing $500/month starting at age 30 — even though the late starter puts in more total. Start early, stay consistent, never stop.',
  },
  {
    id: 't9',
    icon: '⚖️',
    title: 'SCRA Caps Old Debt at 6%',
    body: 'The Servicemembers Civil Relief Act limits interest on debts you had before activation to 6% APR. Submit a written request with a copy of your orders to each lender. This is your right by federal law.',
  },
  {
    id: 't10',
    icon: '🏁',
    title: 'Know Your Retirement System',
    body: 'High-3: full pension after 20 years, no TSP match. BRS: smaller pension but government TSP matching. Knowing which system you are in changes your entire savings strategy. Check your PEBD.',
  },
];

// ── CUSTOM_EMOJIS ──────────────────────────────────────────────────────────────
const CUSTOM_EMOJIS = ['📦', '🎯', '🛍️', '🔧', '🏋️', '🐾', '🎓', '💊', '✈️', '🏡'];

// ── Budget allocation row ──────────────────────────────────────────────────────

function CategoryRow({ cat, netPay }: { cat: BudgetCategory; netPay: number }) {
  const tc = useThemeColors();
  const [editingAmount, setEditingAmount] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [amountVal, setAmountVal] = useState(cat.monthlyBudget > 0 ? String(cat.monthlyBudget) : '');
  const [nameVal, setNameVal] = useState(cat.name);
  const [moving, setMoving] = useState(false);
  const updateCategory = useBudgetStore((s) => s.updateCategory);
  const removeCategory = useBudgetStore((s) => s.removeCategory);
  const moveCategory = useBudgetStore((s) => s.moveCategory);

  const pct =
    netPay > 0 && cat.monthlyBudget > 0
      ? Math.round((cat.monthlyBudget / netPay) * 100)
      : null;

  const commitAmount = () => {
    const n = amountVal.trim() ? parseAmount(amountVal) : 0;
    // Not a number: put the saved amount back rather than wipe it to $0.
    if (isNaN(n)) setAmountVal(cat.monthlyBudget > 0 ? String(cat.monthlyBudget) : '');
    else updateCategory(cat.id, n);
    setEditingAmount(false);
  };

  const commitName = () => {
    const trimmed = nameVal.trim();
    if (trimmed) updateCategory(cat.id, cat.monthlyBudget, trimmed);
    setEditingName(false);
  };

  const handleOptions = () => {
    Alert.alert(cat.name, 'What would you like to do?', [
      { text: 'Rename', onPress: () => { setNameVal(cat.name); setEditingName(true); } },
      { text: 'Move to Category', onPress: () => setMoving(true) },
      { text: 'Delete', style: 'destructive', onPress: () => {
        Alert.alert('Delete Category', `Remove "${cat.name}" from your budget?`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => removeCategory(cat.id) },
        ]);
      }},
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <Pressable accessibilityRole="button" onLongPress={handleOptions} delayLongPress={400}>
      <ThemedView type="backgroundElement" style={styles.catRow}>
        <ThemedText style={styles.catEmoji}>{cat.emoji}</ThemedText>
        <View style={styles.catInfo}>
          {editingName ? (
            <TextInput
              value={nameVal}
              onChangeText={setNameVal}
              onBlur={commitName}
              onSubmitEditing={commitName}
              autoFocus
              style={[styles.nameInput, { color: tc.primaryText }]}
              placeholder="Category name"
              returnKeyType="done"
            />
          ) : (
            <ThemedText style={styles.catName}>{cat.name}</ThemedText>
          )}
          {pct !== null && !editingName && (
            <ThemedText type="small" themeColor="textSecondary">
              {pct}% of net pay
            </ThemedText>
          )}
        </View>
          {editingAmount ? (
            <TextInput
              value={amountVal}
              onChangeText={setAmountVal}
              onBlur={commitAmount}
              onSubmitEditing={commitAmount}
              keyboardType="decimal-pad"
              autoFocus
              style={[styles.input, { color: tc.primaryText }]}
              placeholder="0"
            />
          ) : (
            <Pressable accessibilityRole="button"
              onPress={() => {
                setAmountVal(cat.monthlyBudget > 0 ? String(cat.monthlyBudget) : '');
                setEditingAmount(true);
              }}>
              <ThemedText style={[[styles.catAmount, { color: tc.primaryText }], cat.monthlyBudget === 0 && [styles.unset, { color: tc.accent }]]}>
                {cat.monthlyBudget > 0 ? fmtPay(cat.monthlyBudget) : 'Set'}
              </ThemedText>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" onPress={handleOptions} hitSlop={8} style={styles.catOptions}>
            <ThemedText style={[styles.catOptionsDots, { color: tc.textMuted }]}>···</ThemedText>
          </Pressable>
        </ThemedView>
      <MoveCategoryModal
        visible={moving}
        currentGroup={cat.group}
        onClose={() => setMoving(false)}
        onSelect={(group) => moveCategory(cat.id, group)}
      />
    </Pressable>
  );
}

function MoveCategoryModal({
  visible,
  currentGroup,
  onClose,
  onSelect,
}: {
  visible: boolean;
  currentGroup: BudgetGroup;
  onClose: () => void;
  onSelect: (group: BudgetGroup) => void;
}) {
  const tc = useThemeColors();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.modalOverlay} onPress={onClose}>
        <Pressable accessibilityRole="button" style={[styles.modalCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
          <ThemedText style={[styles.modalTitle, { color: tc.textPrimary }]}>Move to Category</ThemedText>
          <View style={{ gap: Spacing.one }}>
            {GROUP_ORDER.map((group) => {
              const meta = GROUP_META[group];
              const isCurrent = group === currentGroup;
              return (
                <Pressable accessibilityRole="button"
                  key={group}
                  disabled={isCurrent}
                  onPress={() => { onSelect(group); onClose(); }}
                  style={[
                    styles.moveGroupRow,
                    { borderColor: tc.borderColor },
                    isCurrent && { opacity: 0.4 },
                  ]}>
                  <ThemedText style={styles.moveGroupEmoji}>{meta.emoji}</ThemedText>
                  <ThemedText style={[styles.moveGroupLabel, { color: tc.textPrimary }]}>
                    {meta.label}
                  </ThemedText>
                  {isCurrent && (
                    <ThemedText type="small" themeColor="textSecondary">Current</ThemedText>
                  )}
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} style={[styles.modalCancelBtn, { borderColor: tc.borderColor, marginTop: Spacing.two }]}>
            <ThemedText style={[styles.modalCancelText, { color: tc.textHint }]}>Cancel</ThemedText>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function AddCustomRow({
  onAdd,
  placeholder = 'Add custom category...',
}: {
  onAdd: (name: string) => void;
  placeholder?: string;
}) {
  const tc = useThemeColors();
  const [name, setName] = useState('');

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setName('');
  };

  return (
    <ThemedView type="backgroundElement" style={styles.addRow}>
      <ThemedText style={styles.addEmoji}>➕</ThemedText>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder={placeholder}
        placeholderTextColor={tc.textHint}
        style={[styles.addInput, { color: tc.tactical }]}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {name.trim().length > 0 && (
        <Pressable accessibilityRole="button" onPress={submit} style={styles.addBtn}>
          <ThemedText style={styles.addBtnText}>Add</ThemedText>
        </Pressable>
      )}
    </ThemedView>
  );
}

// ── Budget group section ────────────────────────────────────────────────────────

function GroupSection({
  group,
  cats,
  netPay,
}: {
  group: BudgetGroup;
  cats: BudgetCategory[];
  netPay: number;
}) {
  const tc = useThemeColors();
  const meta = GROUP_META[group];
  const subtotal = cats.reduce((s, c) => s + c.monthlyBudget, 0);
  const pctOfNet = netPay > 0 && subtotal > 0 ? Math.round((subtotal / netPay) * 100) : null;
  const addCategory = useBudgetStore((s) => s.addCategory);
  const canAddMore = useBudgetStore((s) => s.categories.length) < MAX_TOTAL_CATEGORIES;
  const [adding, setAdding] = useState(false);

  const handleAdd = (name: string) => {
    addCategory(name, meta.emoji, CUSTOM_PREFIX, group);
    setAdding(false);
  };

  return (
    <View style={[styles.groupCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
      <View style={[styles.groupAccent, { backgroundColor: meta.color }]} />
      <View style={styles.groupBody}>
        <View style={styles.groupHeader}>
          <View style={styles.groupHeaderLeft}>
            <ThemedText style={styles.groupEmoji}>{meta.emoji}</ThemedText>
            <ThemedText style={[styles.groupLabel, { color: tc.textPrimary }]}>
              {meta.label.toUpperCase()}
            </ThemedText>
          </View>
          <View style={styles.groupHeaderRight}>
            <ThemedText style={[styles.groupSubtotal, { color: meta.color }]}>
              {fmtPay(subtotal)}
            </ThemedText>
            {pctOfNet !== null && (
              <ThemedText type="small" themeColor="textSecondary">
                {pctOfNet}% of net
              </ThemedText>
            )}
          </View>
          {canAddMore && (
            <Pressable accessibilityRole="button"
              onPress={() => setAdding((v) => !v)}
              hitSlop={8}
              style={[styles.groupAddBtn, { borderColor: meta.color }]}>
              <ThemedText style={[styles.groupAddBtnText, { color: meta.color }]}>
                {adding ? '×' : '+'}
              </ThemedText>
            </Pressable>
          )}
        </View>
        <View style={styles.groupDivider} />
        <View style={styles.groupRows}>
          {cats.map((cat) => (
            <CategoryRow key={cat.id} cat={cat} netPay={netPay} />
          ))}
          {adding && <AddCustomRow onAdd={handleAdd} placeholder={`Add item to ${meta.label}...`} />}
        </View>
      </View>
    </View>
  );
}

// ── Spending tracker row ───────────────────────────────────────────────────────

function SpendingRow({
  cat,
  spent,
  onAddExpense,
}: {
  cat: BudgetCategory;
  spent: number;
  onAddExpense: (catId: string, catName: string, catEmoji: string) => void;
}) {
  const tc = useThemeColors();
  const budget = cat.monthlyBudget;
  const pct = budget > 0 ? Math.min(spent / budget, 1) : 0;
  const over = budget > 0 && spent > budget;
  const barColor = over
    ? Brand.danger
    : spent / (budget || 1) > 0.8
    ? Brand.warning
    : Brand.tactical;

  return (
    <ThemedView type="backgroundElement" style={styles.spendRow}>
      <View style={styles.spendTop}>
        <ThemedText style={styles.catEmoji}>{cat.emoji}</ThemedText>
        <View style={styles.catInfo}>
          <ThemedText style={styles.catName}>{cat.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {fmtPay(spent)} spent{budget > 0 ? ` of ${fmtPay(budget)}` : ' (no budget set)'}
          </ThemedText>
        </View>
        <Pressable accessibilityRole="button"
          onPress={() => onAddExpense(cat.id, cat.name, cat.emoji)}
          style={styles.logBtn}>
          <ThemedText style={[styles.logBtnText, { color: tc.tactical }]}>+ Log</ThemedText>
        </Pressable>
      </View>
      {budget > 0 && (
        <View style={styles.barTrack}>
          <View
            style={[styles.barFill, { width: `${pct * 100}%` as any, backgroundColor: barColor }]}
          />
        </View>
      )}
      {over && (
        <ThemedText style={styles.overText}>Over by {fmtPay(spent - budget)}</ThemedText>
      )}
    </ThemedView>
  );
}

// ── Recent expenses list ───────────────────────────────────────────────────────

function ExpenseItem({
  expense,
  catName,
  catEmoji,
  onEdit,
}: {
  expense: Expense;
  catName: string;
  catEmoji: string;
  onEdit: (e: Expense) => void;
}) {
  const tc = useThemeColors();
  const removeExpense = useExpensesStore((s) => s.removeExpense);

  const handleLongPress = () => {
    Alert.alert('Delete Expense', `Remove $${expense.amount.toFixed(2)} from ${catName}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => removeExpense(expense.id),
      },
    ]);
  };

  const dateLabel = new Date(expense.date + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${catName} ${fmtPay(expense.amount)}. Tap to edit or delete.`}
      onPress={() => onEdit(expense)}
      onLongPress={handleLongPress}>
      <View style={styles.expenseItem}>
        <ThemedText style={styles.expenseEmoji}>{catEmoji}</ThemedText>
        <View style={styles.expenseInfo}>
          <ThemedText style={styles.expenseCat}>{catName}</ThemedText>
          {expense.note ? (
            <ThemedText type="small" themeColor="textSecondary">
              {expense.note}
            </ThemedText>
          ) : null}
        </View>
        <View style={styles.expenseRight}>
          <ThemedText style={[styles.expenseAmt, { color: tc.primaryText }]}>{fmtPay(expense.amount)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {dateLabel} · Edit
          </ThemedText>
        </View>
      </View>
    </Pressable>
  );
}

// ── Edit / delete an expense ───────────────────────────────────────────────────

function EditExpenseModal({
  expense,
  categories,
  onClose,
}: {
  expense: Expense;
  categories: BudgetCategory[];
  onClose: () => void;
}) {
  const tc = useThemeColors();
  const updateExpense = useExpensesStore((s) => s.updateExpense);
  const removeExpense = useExpensesStore((s) => s.removeExpense);
  const [amount, setAmount] = useState(String(expense.amount));
  const [note, setNote] = useState(expense.note);
  const [catId, setCatId] = useState(expense.categoryId);
  const [date, setDate] = useState(expense.date);

  const save = () => {
    const d = date.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00') : null;
    const real = parsed && !isNaN(parsed.getTime()) && localISODate(parsed) === d;
    if (!real || d > localISODate()) {
      Alert.alert('Invalid Date', 'Use the format YYYY-MM-DD, and not a date in the future.');
      return;
    }
    const n = parseAmount(amount);
    if (isNaN(n) || n <= 0 || n > 1_000_000) {
      Alert.alert('Invalid Amount', 'Enter a dollar amount greater than 0.');
      return;
    }
    updateExpense(expense.id, { amount: Math.round(n * 100) / 100, note: note.trim(), categoryId: catId, date: d });
    onClose();
  };

  const remove = () => {
    Alert.alert('Delete Expense', `Remove ${fmtPay(expense.amount)} from your spending?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removeExpense(expense.id);
          onClose();
        },
      },
    ]);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.editBackdrop}>
        <ThemedView type="backgroundElement" style={styles.editSheet}>
          <View style={styles.panelHeader}>
            <ThemedText style={styles.panelTitle}>Edit Expense</ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}>
              <ThemedText style={[styles.panelClose, { color: tc.textHint }]}>✕</ThemedText>
            </Pressable>
          </View>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="Amount ($)"
            placeholderTextColor={tc.textHint}
            keyboardType="decimal-pad"
            selectTextOnFocus
            autoFocus
            style={[styles.panelInput, { color: tc.primaryText }]}
          />
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Note (optional)"
            placeholderTextColor={tc.textHint}
            style={[styles.panelInput, { color: tc.primaryText }]}
            returnKeyType="done"
            onSubmitEditing={save}
          />
          <ThemedText type="small" themeColor="textSecondary">Date (YYYY-MM-DD)</ThemedText>
          <TextInput
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={tc.textHint}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            style={[styles.panelInput, { color: tc.primaryText }]}
          />
          <ThemedText type="small" themeColor="textSecondary">Category</ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', gap: Spacing.one }}>
              {categories.map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: c.id === catId }}
                  onPress={() => setCatId(c.id)}
                  style={[
                    styles.editChip,
                    { borderColor: c.id === catId ? Brand.tactical : tc.borderColor },
                    c.id === catId && { backgroundColor: Brand.tactical + '33' },
                  ]}>
                  <ThemedText style={{ fontSize: 12, fontWeight: c.id === catId ? '700' : '500' }}>
                    {c.emoji} {c.name}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={save} style={styles.panelSubmit}>
            <ThemedText style={styles.panelSubmitText}>Save Changes</ThemedText>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={remove} style={styles.editDelete}>
            <ThemedText style={{ color: Brand.danger, fontWeight: '700', fontSize: 14 }}>Delete Expense</ThemedText>
          </Pressable>
        </ThemedView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Add Expense panel ──────────────────────────────────────────────────────────

function AddExpensePanel({
  catId,
  catName,
  catEmoji,
  onClose,
}: {
  catId: string;
  catName: string;
  catEmoji: string;
  onClose: () => void;
}) {
  const tc = useThemeColors();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const addExpense = useExpensesStore((s) => s.addExpense);

  const submit = () => {
    const n = parseAmount(amount);
    if (isNaN(n) || n <= 0 || n > 1_000_000) {
      Alert.alert('Invalid Amount', 'Enter a dollar amount greater than 0.');
      return;
    }
    addExpense(catId, Math.round(n * 100) / 100, note.trim());
    onClose();
  };

  return (
    <ThemedView type="backgroundElement" style={styles.panel}>
      <View style={styles.panelHeader}>
        <ThemedText style={styles.panelTitle}>
          {catEmoji} Log Expense — {catName}
        </ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}>
          <ThemedText style={[styles.panelClose, { color: tc.textHint }]}>✕</ThemedText>
        </Pressable>
      </View>
      <TextInput
        value={amount}
        onChangeText={setAmount}
        placeholder="Amount ($)"
        placeholderTextColor={tc.textHint}
        keyboardType="decimal-pad"
        autoFocus
        style={[styles.panelInput, { color: tc.primaryText }]}
      />
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Note (optional)"
        placeholderTextColor={tc.textHint}
        style={[styles.panelInput, { color: tc.primaryText }]}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <Pressable accessibilityRole="button" onPress={submit} style={styles.panelSubmit}>
        <ThemedText style={styles.panelSubmitText}>Save Expense</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

// ── Savings tip card ───────────────────────────────────────────────────────────

function TipRotator() {
  const tc = useThemeColors();
  const [idx, setIdx] = useState(() => Math.floor(Math.random() * MIL_TIPS.length));
  const tip = MIL_TIPS[idx];

  const next = () => setIdx((i) => (i + 1) % MIL_TIPS.length);
  const prev = () => setIdx((i) => (i - 1 + MIL_TIPS.length) % MIL_TIPS.length);

  return (
    <View style={[styles.tipCard, { backgroundColor: tc.surfaceInner }]}>
      <View style={styles.tipHeader}>
        <ThemedText style={[styles.tipLabel, { color: tc.tactical }]}>{'// FIN-OPS INTEL'}</ThemedText>
        <View style={styles.tipNav}>
          <Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={prev} hitSlop={8} style={styles.tipNavBtn}>
            <ThemedText style={[styles.tipNavText, { color: tc.tactical }]}>‹</ThemedText>
          </Pressable>
          <ThemedText style={[styles.tipCounter, { color: tc.textMuted }]}>
            {idx + 1}/{MIL_TIPS.length}
          </ThemedText>
          <Pressable accessibilityLabel="Next" accessibilityRole="button" onPress={next} hitSlop={8} style={styles.tipNavBtn}>
            <ThemedText style={[styles.tipNavText, { color: tc.tactical }]}>›</ThemedText>
          </Pressable>
        </View>
      </View>
      <View style={styles.tipBody}>
        <ThemedText style={styles.tipIcon}>{tip.icon}</ThemedText>
        <View style={{ flex: 1 }}>
          <ThemedText style={[styles.tipTitle, { color: tc.textPrimary }]}>{tip.title}</ThemedText>
          <ThemedText style={[styles.tipText, { color: tc.textSecondary }]}>{tip.body}</ThemedText>
        </View>
      </View>
    </View>
  );
}

// ── Goals mode ─────────────────────────────────────────────────────────────────

function GoalCard({
  goal,
  onDeposit,
  onWithdraw,
  onDelete,
}: {
  goal: SavingsGoal;
  onDeposit: () => void;
  onWithdraw: () => void;
  onDelete: () => void;
}) {
  const tc = useThemeColors();
  const pct = goal.targetAmount > 0 ? Math.min(1, goal.currentAmount / goal.targetAmount) : 0;
  const done = pct >= 1;

  const handleLongPress = () => {
    Alert.alert('Delete Goal', `Remove "${goal.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);
  };

  return (
    <Pressable accessibilityRole="button" onLongPress={handleLongPress}>
      <ThemedView
        type="backgroundElement"
        style={[styles.goalCard, { backgroundColor: tc.surface }, done && styles.goalCardDone]}>
        <View style={[styles.goalAccent, { backgroundColor: goal.color }]} />
        <View style={styles.goalContent}>
          <View style={styles.goalTop}>
            <ThemedText style={styles.goalEmoji}>{goal.emoji}</ThemedText>
            <View style={styles.goalInfo}>
              <ThemedText style={[styles.goalName, { color: tc.textPrimary }]}>{goal.name.toUpperCase()}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {fmtPay(goal.currentAmount)} of {fmtPay(goal.targetAmount)}
                {done ? '  ✓ COMPLETE' : ''}
              </ThemedText>
            </View>
            <ThemedText style={[styles.goalPct, { color: done ? Brand.success : goal.color }]}>
              {Math.round(pct * 100)}%
            </ThemedText>
          </View>
          <View style={styles.goalBarTrack}>
            <View
              style={[
                styles.goalBarFill,
                { width: `${pct * 100}%` as any, backgroundColor: done ? Brand.success : goal.color },
              ]}
            />
          </View>
          <View style={styles.goalActions}>
            <Pressable accessibilityRole="button" onPress={onDeposit} style={[styles.goalBtn, { borderColor: goal.color + '60' }]}>
              <ThemedText style={[styles.goalBtnText, { color: goal.color }]}>+ Deposit</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button"
              onPress={onWithdraw}
              style={[styles.goalBtn, { borderColor: tc.borderColor }]}>
              <ThemedText style={[styles.goalBtnText, { color: tc.textSecondary }]}>− Withdraw</ThemedText>
            </Pressable>
          </View>
        </View>
      </ThemedView>
    </Pressable>
  );
}

function AmountModal({
  title,
  visible,
  onClose,
  onSubmit,
  submitLabel,
  submitColor,
}: {
  title: string;
  visible: boolean;
  onClose: () => void;
  onSubmit: (amount: number) => void;
  submitLabel: string;
  submitColor: string;
}) {
  const tc = useThemeColors();
  const [val, setVal] = useState('');

  const handleSubmit = () => {
    const n = parseAmount(val);
    if (isNaN(n) || n <= 0) {
      Alert.alert('Invalid', 'Enter a positive dollar amount.');
      return;
    }
    onSubmit(n);
    setVal('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.modalOverlay} onPress={onClose}>
        <Pressable accessibilityRole="button" style={[styles.modalCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
          <ThemedText style={[styles.modalTitle, { color: tc.textPrimary }]}>{title}</ThemedText>
          <TextInput
            value={val}
            onChangeText={setVal}
            placeholder="Amount ($)"
            placeholderTextColor={tc.textHint}
            keyboardType="decimal-pad"
            autoFocus
            style={[styles.modalInput, { color: tc.textPrimary, borderBottomColor: tc.borderColor }]}
          />
          <View style={styles.modalBtns}>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.modalCancelBtn, { borderColor: tc.borderColor }]}>
              <ThemedText style={[styles.modalCancelText, { color: tc.textHint }]}>Cancel</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={handleSubmit} style={[styles.modalSubmitBtn, { backgroundColor: submitColor }]}>
              <ThemedText style={styles.modalSubmitText}>{submitLabel}</ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function AddGoalModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const tc = useThemeColors();
  const addGoal = useSavingsGoalsStore((s) => s.addGoal);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [category, setCategory] = useState<GoalCategory>('emergency');

  const CATS = Object.entries(GOAL_CATEGORY_META) as [GoalCategory, typeof GOAL_CATEGORY_META[GoalCategory]][];

  const submit = () => {
    const trimmed = name.trim();
    const n = parseAmount(target);
    if (!trimmed) {
      Alert.alert('Missing Name', 'Give your goal a name.');
      return;
    }
    if (isNaN(n) || n <= 0) {
      Alert.alert('Invalid Target', 'Enter a target amount greater than $0.');
      return;
    }
    const meta = GOAL_CATEGORY_META[category];
    addGoal(trimmed, meta.emoji, category, n);
    setName('');
    setTarget('');
    setCategory('emergency');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.modalOverlay} onPress={onClose}>
        <Pressable accessibilityRole="button" style={[styles.modalCard, { maxHeight: '85%', backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
          <ThemedText style={[styles.modalTitle, { color: tc.textPrimary }]}>New Savings Goal</ThemedText>

          <ThemedText style={[styles.fieldLabel, { color: tc.textMuted }]}>GOAL NAME</ThemedText>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Emergency Fund"
            placeholderTextColor={tc.textHint}
            style={[styles.modalInput, { color: tc.textPrimary, borderBottomColor: tc.borderColor }]}
            returnKeyType="next"
          />

          <ThemedText style={[styles.fieldLabel, { color: tc.textMuted, marginTop: Spacing.two }]}>TARGET AMOUNT</ThemedText>
          <TextInput
            value={target}
            onChangeText={setTarget}
            placeholder="$0"
            placeholderTextColor={tc.textHint}
            keyboardType="decimal-pad"
            style={[styles.modalInput, { color: tc.textPrimary, borderBottomColor: tc.borderColor }]}
          />

          <ThemedText style={[styles.fieldLabel, { color: tc.textMuted, marginTop: Spacing.two }]}>CATEGORY</ThemedText>
          {/* flexGrow/flexShrink: 0 — same fix as reserves.tsx's Reserve Hub
              tab bar, which visibly overflowed to cover half the screen
              without an explicit height constraint on the ScrollView's own
              style. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: Spacing.two, flexGrow: 0, flexShrink: 0 }}
            contentContainerStyle={{ gap: Spacing.one, paddingVertical: Spacing.one }}>
            {CATS.map(([key, meta]) => (
              <Pressable accessibilityState={{ selected: category === key }} accessibilityRole="button"
                key={key}
                onPress={() => setCategory(key)}
                style={[
                  styles.catChip,
                  { backgroundColor: tc.surfaceInner, borderColor: tc.borderColor },
                  category === key && { backgroundColor: meta.color + '30', borderColor: meta.color },
                ]}>
                <ThemedText style={styles.catChipEmoji}>{meta.emoji}</ThemedText>
                <ThemedText
                  style={[
                    styles.catChipText,
                    { color: tc.textHint },
                    category === key && { color: meta.color },
                  ]}>
                  {meta.label}
                </ThemedText>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.modalBtns}>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.modalCancelBtn, { borderColor: tc.borderColor }]}>
              <ThemedText style={[styles.modalCancelText, { color: tc.textHint }]}>Cancel</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button"
              onPress={submit}
              style={[styles.modalSubmitBtn, { backgroundColor: GOAL_CATEGORY_META[category].color }]}>
              <ThemedText style={styles.modalSubmitText}>Create Goal</ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function GoalsMode() {
  const tc = useThemeColors();
  const goals = useSavingsGoalsStore((s) => s.goals);
  const deposit = useSavingsGoalsStore((s) => s.deposit);
  const withdraw = useSavingsGoalsStore((s) => s.withdraw);
  const removeGoal = useSavingsGoalsStore((s) => s.removeGoal);

  const [addVisible, setAddVisible] = useState(false);
  const [depositTarget, setDepositTarget] = useState<string | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<string | null>(null);

  const totalSaved = goals.reduce((s, g) => s + g.currentAmount, 0);
  const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);
  const completedCount = goals.filter((g) => g.currentAmount >= g.targetAmount).length;

  return (
    <>
      {/* Summary */}
      {goals.length > 0 && (
        <ThemedView type="backgroundElement" style={styles.goalsSummary}>
          <View style={styles.summaryItem}>
            <ThemedText type="small" themeColor="textSecondary">Total Saved</ThemedText>
            <ThemedText style={styles.summaryValue}>{fmtPay(totalSaved)}</ThemedText>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <ThemedText type="small" themeColor="textSecondary">Total Target</ThemedText>
            <ThemedText style={styles.summaryValue}>{fmtPay(totalTarget)}</ThemedText>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <ThemedText type="small" themeColor="textSecondary">Completed</ThemedText>
            <ThemedText style={[styles.summaryValue, { color: tc.success }]}>
              {completedCount}/{goals.length}
            </ThemedText>
          </View>
        </ThemedView>
      )}

      <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
        {goals.length === 0
          ? 'Set a savings goal and track your progress. Long-press a goal to delete.'
          : 'Tap Deposit to add funds. Long-press a goal to delete.'}
      </ThemedText>

      {goals.map((g) => (
        <GoalCard
          key={g.id}
          goal={g}
          onDeposit={() => setDepositTarget(g.id)}
          onWithdraw={() => setWithdrawTarget(g.id)}
          onDelete={() => removeGoal(g.id)}
        />
      ))}

      {/* Add goal button */}
      <Pressable accessibilityRole="button" onPress={() => setAddVisible(true)} style={styles.addGoalBtn}>
        <ThemedText style={[styles.addGoalBtnText, { color: tc.accent }]}>+ NEW SAVINGS GOAL</ThemedText>
      </Pressable>

      {/* Military savings tips */}
      <TipRotator />

      {/* Modals */}
      <AddGoalModal visible={addVisible} onClose={() => setAddVisible(false)} />
      <AmountModal
        title="Deposit to Goal"
        visible={!!depositTarget}
        onClose={() => setDepositTarget(null)}
        onSubmit={(n) => depositTarget && deposit(depositTarget, n)}
        submitLabel="Deposit"
        submitColor={Brand.success}
      />
      <AmountModal
        title="Withdraw from Goal"
        visible={!!withdrawTarget}
        onClose={() => setWithdrawTarget(null)}
        onSubmit={(n) => withdrawTarget && withdraw(withdrawTarget, n)}
        submitLabel="Withdraw"
        submitColor={Brand.warning}
      />
    </>
  );
}

// ── Main screen ────────────────────────────────────────────────────────────────

type Mode = 'budget' | 'spending' | 'goals';

export default function BudgetScreen() {
  const tc = useThemeColors();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('budget');
  const [addingFor, setAddingFor] = useState<{ id: string; name: string; emoji: string } | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);

  const categories = useBudgetStore((s) => s.categories);
  const totalBudgeted = useBudgetStore((s) => s.totalBudgeted)();
  const addCategory = useBudgetStore((s) => s.addCategory);

  const mk = currentMonthKey();
  const spentByCategory = useExpensesStore((s) => s.spentByCategory)(mk);
  const totalSpent = useExpensesStore((s) => s.totalSpent)(mk);
  const allExpenses = useExpensesStore((s) => s.expenses).filter((e) => e.date.startsWith(mk));

  useEffect(() => {
    useBudgetStore.getState().hydrate();
    useExpensesStore.getState().hydrate();
    useSavingsGoalsStore.getState().hydrate();
  }, []);

  // Same shared engine + inputs as Home (see useProfileLES), so Budget's
  // net pay can't drift from Home's again. It already had once (missing LES
  // overrides and state tax), and later missed SBP, which left a retiree
  // with SBP seeing a higher take-home here than on Home.
  const netPay = useProfileLES()?.netPay ?? 0;

  const remaining = netPay - totalBudgeted;
  const overBudget = remaining < 0;

  // ── Budget Health Score ──────────────────────────────────────────────────────
  // No manual useMemo here or on groupedCategories/catMap below: React
  // Compiler memoizes these itself, and the hand-written useMemos were what
  // made it give up on this whole screen ("existing memoization could not be
  // preserved"), so nothing on the Budget tab was being auto-memoized.
  const budgetHealthScore = (() => {
    if (!netPay) return null;
    let score = 0;
    const setCats = categories.filter((c) => c.monthlyBudget > 0).length;
    if (setCats >= 3)                           score += 25; // budget configured
    if (totalBudgeted > 0 && !overBudget)       score += 25; // balanced
    if (totalBudgeted > 0 && totalSpent <= totalBudgeted) score += 25; // spending discipline
    const savingsCat = categories.find((c) =>
      c.name.toLowerCase().includes('sav') || c.id === 'savings_goal');
    if (savingsCat && savingsCat.monthlyBudget > 0) score += 25; // savings allocated
    return score;
  })();

  const healthLabel = budgetHealthScore === null ? null
    : budgetHealthScore >= 75 ? { text: 'EXCELLENT', color: '#00B27A' }
    : budgetHealthScore >= 50 ? { text: 'GOOD',      color: tc.tactical }
    : budgetHealthScore >= 25 ? { text: 'FAIR',      color: tc.accent }
    :                           { text: 'NEEDS WORK', color: Brand.danger };

  const customCategories = categories.filter((c) => c.id.startsWith(CUSTOM_PREFIX));
  const canAddMore = categories.length < MAX_TOTAL_CATEGORIES;

  const handleAddCustom = (name: string) => {
    const index = customCategories.length;
    const emoji = CUSTOM_EMOJIS[index % CUSTOM_EMOJIS.length];
    addCategory(name, emoji, CUSTOM_PREFIX, 'other');
  };

  const groupedCategories = GROUP_ORDER.map((group) => ({
    group,
    cats: categories.filter((c) => c.group === group),
  })).filter((g) => g.cats.length > 0);

  const catMap: Record<string, BudgetCategory> = {};
  for (const c of categories) catMap[c.id] = c;

  const monthLabel = monthKeyLabel(mk);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>

      <ThemedView style={{ flex: 1 }}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <ThemedText style={[styles.headerEyebrow, { color: tc.tactical }]}>{'// FINANCE OPS'}</ThemedText>
              <ThemedText style={[styles.title, { color: tc.textPrimary }]}>BUDGET HQ</ThemedText>
            </View>
            <InfoButton topic={mode} />
          </View>
        </View>

        {/* Mode toggle — 3 tabs */}
        <View style={styles.modeRow}>
          {(['budget', 'spending', 'goals'] as Mode[]).map((m) => (
            <Pressable accessibilityState={{ selected: mode === m }} accessibilityRole="button"
              key={m}
              onPress={() => setMode(m)}
              style={[styles.modeBtn, { borderColor: tc.borderColor }, mode === m && styles.modeBtnActive]}>
              <ThemedText
                style={[
                  styles.modeBtnText,
                  { color: tc.textSecondary },
                  mode === m && styles.modeBtnTextActive,
                ]}>
                {m === 'budget' ? 'BUDGET' : m === 'spending' ? 'SPENDING' : 'GOALS'}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {/* Summary bar — budget & spending modes */}
        {mode !== 'goals' && (
          <ThemedView type="backgroundElement" style={styles.summaryBar}>
            {mode === 'budget' ? (
              <>
                <View style={styles.summaryItem}>
                  <ThemedText type="small" themeColor="textSecondary">Net Income</ThemedText>
                  <ThemedText style={styles.summaryValue}>{fmtPay(netPay)}</ThemedText>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <ThemedText type="small" themeColor="textSecondary">Budgeted</ThemedText>
                  <ThemedText style={styles.summaryValue}>{fmtPay(totalBudgeted)}</ThemedText>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <ThemedText type="small" themeColor="textSecondary">Remaining</ThemedText>
                  <ThemedText style={[styles.summaryValue, overBudget && styles.over]}>
                    {overBudget ? `-${fmtPay(Math.abs(remaining))}` : fmtPay(remaining)}
                  </ThemedText>
                </View>
              </>
            ) : (
              <>
                <View style={styles.summaryItem}>
                  <ThemedText type="small" themeColor="textSecondary">Budgeted</ThemedText>
                  <ThemedText style={styles.summaryValue}>{fmtPay(totalBudgeted)}</ThemedText>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <ThemedText type="small" themeColor="textSecondary">Spent ({monthLabel})</ThemedText>
                  <ThemedText
                    style={[styles.summaryValue, totalSpent > totalBudgeted && styles.over]}>
                    {fmtPay(totalSpent)}
                  </ThemedText>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <ThemedText type="small" themeColor="textSecondary">Left</ThemedText>
                  <ThemedText
                    style={[styles.summaryValue, totalSpent > totalBudgeted && styles.over]}>
                    {totalSpent > totalBudgeted
                      ? `-${fmtPay(totalSpent - totalBudgeted)}`
                      : fmtPay(totalBudgeted - totalSpent)}
                  </ThemedText>
                </View>
              </>
            )}
          </ThemedView>
        )}

        {/* Without an explicit flex:1 here, this ScrollView only sized
            itself to its own content instead of properly bounding to the
            remaining screen space below the summary card — fine for a
            short budget, but a fuller category/expense list just
            overflowed past the bottom of the screen instead of being
            scrollable. */}
        <ScrollView
          style={styles.listScroll}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 140 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets>

          {/* ── BUDGET MODE ── */}
          {mode === 'budget' && (
            <>
              {/* Budget Health Score */}
              {budgetHealthScore !== null && healthLabel && (
                <View style={[styles.healthCard, { backgroundColor: tc.surface, borderColor: tc.borderColor }]}>
                  <View style={styles.healthLeft}>
                    <ThemedText style={[styles.healthEyebrow, { color: tc.textMuted }]}>{'// BUDGET HEALTH'}</ThemedText>
                    <View style={styles.healthScoreRow}>
                      <ThemedText style={[styles.healthScore, { color: healthLabel.color }]}>
                        {budgetHealthScore}
                      </ThemedText>
                      <ThemedText style={[styles.healthScoreMax, { color: tc.textMuted }]}>/100</ThemedText>
                    </View>
                    <ThemedText style={[styles.healthLabel, { color: healthLabel.color }]}>
                      {healthLabel.text}
                    </ThemedText>
                  </View>
                  <View style={styles.healthChecks}>
                    {[
                      { label: '3+ categories set',    done: categories.filter(c => c.monthlyBudget > 0).length >= 3 },
                      { label: 'Budget balanced',       done: !overBudget && totalBudgeted > 0 },
                      { label: 'Spending on track',     done: totalSpent <= totalBudgeted && totalBudgeted > 0 },
                      { label: 'Savings allocated',     done: !!(categories.find(c => c.name.toLowerCase().includes('sav') || c.id === 'savings_goal')?.monthlyBudget) },
                    ].map((item) => (
                      <View key={item.label} style={styles.healthCheckRow}>
                        <ThemedText style={[styles.healthCheckIcon, { color: item.done ? Brand.success : tc.textMuted }]}>
                          {item.done ? '✓' : '○'}
                        </ThemedText>
                        <ThemedText style={[styles.healthCheckLabel, { color: item.done ? tc.textSecondary : tc.textMuted }]}>
                          {item.label}
                        </ThemedText>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
                Tap an amount to edit. Tap ··· or long-press any card to rename or remove it.
              </ThemedText>

              {groupedCategories.map(({ group, cats }) => (
                <GroupSection key={group} group={group} cats={cats} netPay={netPay} />
              ))}

              {canAddMore && <AddCustomRow onAdd={handleAddCustom} />}
              <ThemedText type="small" themeColor="textSecondary" style={styles.maxNote}>
                {canAddMore
                  ? `${categories.length}/${MAX_TOTAL_CATEGORIES} categories used`
                  : `Maximum of ${MAX_TOTAL_CATEGORIES} categories reached.`}
              </ThemedText>

              {overBudget && (
                <ThemedView type="backgroundElement" style={styles.warningBox}>
                  <ThemedText style={styles.warningText}>
                    ⚠ You&apos;ve budgeted {fmtPay(Math.abs(remaining))} more than your estimated
                    net pay. Adjust your categories to balance your budget.
                  </ThemedText>
                </ThemedView>
              )}

              {/* Tips at bottom of budget mode */}
              <TipRotator />
            </>
          )}

          {/* ── SPENDING MODE ── */}
          {mode === 'spending' && (
            <>
              {addingFor && (
                <AddExpensePanel
                  catId={addingFor.id}
                  catName={addingFor.name}
                  catEmoji={addingFor.emoji}
                  onClose={() => setAddingFor(null)}
                />
              )}

              <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
                Tap &quot;+ Log&quot; to record an expense. Tap a transaction below to fix the amount, change its category, or delete it.
              </ThemedText>

              {groupedCategories.map(({ group, cats }) => (
                <View key={group} style={styles.spendGroupBlock}>
                  <View style={styles.spendGroupHeader}>
                    <ThemedText style={styles.spendGroupEmoji}>{GROUP_META[group].emoji}</ThemedText>
                    <ThemedText style={[styles.spendGroupLabel, { color: GROUP_META[group].color }]}>
                      {GROUP_META[group].label.toUpperCase()}
                    </ThemedText>
                  </View>
                  {cats.map((cat) => (
                    <SpendingRow
                      key={cat.id}
                      cat={cat}
                      spent={spentByCategory[cat.id] ?? 0}
                      onAddExpense={(id, name, emoji) => setAddingFor({ id, name, emoji })}
                    />
                  ))}
                </View>
              ))}

              {allExpenses.length > 0 && (
                <>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    style={[styles.sectionDivider, { marginTop: Spacing.three }]}>
                    TRANSACTIONS — {monthLabel.toUpperCase()}
                  </ThemedText>
                  {allExpenses.map((e) => {
                    const cat = catMap[e.categoryId];
                    return (
                      <ExpenseItem
                        key={e.id}
                        expense={e}
                        catName={cat?.name ?? 'Unknown'}
                        catEmoji={cat?.emoji ?? '📦'}
                        onEdit={setEditing}
                      />
                    );
                  })}
                </>
              )}

              {editing && (
                <EditExpenseModal
                  key={editing.id}
                  expense={editing}
                  categories={categories}
                  onClose={() => setEditing(null)}
                />
              )}

              {allExpenses.length === 0 && (
                <ThemedView type="backgroundElement" style={styles.emptyBox}>
                  <ThemedText style={styles.emptyText}>
                    No expenses logged for {monthLabel} yet.
                  </ThemedText>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    style={{ marginTop: Spacing.one }}>
                    Tap &quot;+ Log&quot; next to any category above.
                  </ThemedText>
                </ThemedView>
              )}
            </>
          )}

          {/* ── GOALS MODE ── */}
          {mode === 'goals' && <GoalsMode />}
        </ScrollView>
      </ThemedView>
    </KeyboardAvoidingView>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  // Budget Health Score
  healthCard: {
    flexDirection: 'row', alignItems: 'stretch', gap: Spacing.three,
    backgroundColor: '#080E1C', borderWidth: StyleSheet.hairlineWidth,
    borderColor: Brand.border, borderRadius: 8,
    padding: Spacing.three, marginBottom: Spacing.one,
  },
  healthLeft: { gap: 3, justifyContent: 'center', minWidth: 80 },
  healthEyebrow: { fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  healthScoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  healthScore: { fontSize: 32, fontWeight: '900', lineHeight: 36 },
  healthScoreMax: { fontSize: 12, fontWeight: '600' },
  healthLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  healthChecks: { flex: 1, justifyContent: 'center', gap: 5 },
  healthCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  healthCheckIcon: { fontSize: 12, fontWeight: '800', width: 14 },
  healthCheckLabel: { fontSize: 10, fontWeight: '600' },

  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    fontFamily: 'monospace',
  },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },

  modeRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.three,
    gap: Spacing.one,
    marginBottom: Spacing.two,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: Spacing.one + 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Brand.border,
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: Brand.accent, borderColor: Brand.accent },
  modeBtnText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  modeBtnTextActive: { color: '#000' },

  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    marginBottom: Spacing.two,
    paddingVertical: Spacing.two,
  },
  summaryItem: { flex: 1, alignItems: 'center', gap: 2 },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: 'rgba(128,128,128,0.3)',
  },
  summaryValue: { fontSize: 16, fontWeight: '700' },
  over: { color: '#E74C3C' },

  listScroll: { flex: 1 },
  list: { paddingHorizontal: Spacing.three, gap: Spacing.two },
  hint: { fontSize: 12, textAlign: 'center', marginBottom: Spacing.one },
  sectionDivider: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textAlign: 'center',
    marginTop: Spacing.two,
    marginBottom: Spacing.one,
  },

  // Budget group sections
  groupCard: {
    flexDirection: 'row',
    borderRadius: Spacing.two + 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  groupAccent: { width: 4, alignSelf: 'stretch' },
  groupBody: { flex: 1, paddingVertical: Spacing.two + 2, paddingHorizontal: Spacing.two + 4, gap: Spacing.one },
  groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  groupEmoji: { fontSize: 16 },
  groupLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  groupHeaderRight: { alignItems: 'flex-end', gap: 1 },
  groupSubtotal: { fontSize: 15, fontWeight: '800' },
  groupAddBtn: {
    marginLeft: Spacing.two,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupAddBtnText: { fontSize: 15, fontWeight: '900', lineHeight: 17 },
  groupDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(128,128,128,0.2)',
    marginVertical: 2,
  },
  groupRows: { gap: Spacing.one },

  // Spending mode group headers
  spendGroupBlock: { gap: Spacing.one },
  spendGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.one,
  },
  spendGroupEmoji: { fontSize: 14 },
  spendGroupLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },

  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.two,
    padding: Spacing.two + 4,
    gap: Spacing.two,
  },
  catEmoji: { fontSize: 22, width: 30 },
  catInfo: { flex: 1, gap: 1 },
  catName: { fontSize: 15, fontWeight: '600' },
  catOptions: { paddingLeft: Spacing.two },
  catOptionsDots: { fontSize: 18, letterSpacing: 2 },
  nameInput: {
    fontSize: 15,
    fontWeight: '600',
    color: Brand.primary,
    borderBottomWidth: 1.5,
    borderBottomColor: Brand.primary,
    paddingVertical: 2,
    minWidth: 120,
  },
  catAmount: { fontSize: 16, fontWeight: '700', color: Brand.primary },
  unset: { fontWeight: '600' },
  input: {
    fontSize: 16,
    fontWeight: '700',
    color: Brand.primary,
    minWidth: 80,
    textAlign: 'right',
    borderBottomWidth: 2,
    borderBottomColor: Brand.primary,
    paddingVertical: 2,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.two,
    padding: Spacing.two + 4,
    gap: Spacing.two,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Brand.tactical + '60',
  },
  addEmoji: { fontSize: 18, width: 30, opacity: 0.5 },
  addInput: { flex: 1, fontSize: 15 },
  addBtn: {
    backgroundColor: Brand.tactical,
    borderRadius: Spacing.one + 2,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one + 2,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  maxNote: { textAlign: 'center', fontSize: 12, paddingTop: Spacing.one },

  warningBox: {
    borderRadius: Spacing.two,
    padding: Spacing.three,
    borderLeftWidth: 4,
    borderLeftColor: '#E67E22',
  },
  warningText: { fontSize: 13, lineHeight: 20 },

  // Spending mode
  spendRow: {
    borderRadius: Spacing.two,
    padding: Spacing.two + 4,
    gap: Spacing.one + 2,
  },
  spendTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  logBtn: {
    backgroundColor: Brand.tactical + '22',
    borderRadius: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderWidth: 1,
    borderColor: Brand.tactical + '60',
  },
  logBtnText: { fontSize: 12, fontWeight: '700' },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: Brand.border, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  overText: { fontSize: 11, color: Brand.danger, fontWeight: '600' },

  expenseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.one + 2,
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Brand.border,
  },
  expenseEmoji: { fontSize: 18, width: 28 },
  expenseInfo: { flex: 1, gap: 2 },
  expenseCat: { fontSize: 13, fontWeight: '600' },
  expenseRight: { alignItems: 'flex-end', gap: 2 },
  expenseAmt: { fontSize: 14, fontWeight: '700', color: Brand.primary },

  panel: {
    borderRadius: Spacing.two,
    padding: Spacing.three,
    gap: Spacing.two,
    borderLeftWidth: 3,
    borderLeftColor: Brand.tactical,
    marginBottom: Spacing.one,
  },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelTitle: { fontSize: 13, fontWeight: '700', flex: 1 },
  panelClose: { fontSize: 16, paddingLeft: Spacing.two },
  panelInput: {
    borderBottomWidth: 1.5,
    borderBottomColor: Brand.border,
    fontSize: 15,
    color: Brand.primary,
    paddingVertical: Spacing.one + 2,
  },
  panelSubmit: {
    backgroundColor: Brand.tactical,
    borderRadius: 4,
    paddingVertical: Spacing.two,
    alignItems: 'center',
    marginTop: Spacing.one,
  },
  panelSubmitText: { color: '#000', fontSize: 14, fontWeight: '800' },
  editBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: Spacing.three },
  editSheet: { borderRadius: Spacing.two, padding: Spacing.three, gap: Spacing.two },
  editChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: Spacing.two, paddingVertical: 6 },
  editDelete: { alignItems: 'center', paddingVertical: Spacing.two },

  emptyBox: {
    borderRadius: Spacing.two,
    padding: Spacing.three + 4,
    alignItems: 'center',
    marginTop: Spacing.two,
  },
  emptyText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },

  // Tips
  tipCard: {
    backgroundColor: '#050B14',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Brand.tactical + '40',
    borderRadius: 4,
    padding: Spacing.three,
    marginTop: Spacing.two,
    gap: Spacing.two,
  },
  tipHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tipLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    fontFamily: 'monospace',
  },
  tipNav: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  tipNavBtn: { paddingHorizontal: Spacing.one },
  tipNavText: { fontSize: 20, lineHeight: 24 },
  tipCounter: { fontSize: 10, fontWeight: '700' },
  tipBody: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  tipIcon: { fontSize: 24, lineHeight: 30 },
  tipTitle: { fontSize: 13, fontWeight: '700', marginBottom: 4 },
  tipText: { fontSize: 12, lineHeight: 18 },

  // Goals mode
  goalsSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.two,
    paddingVertical: Spacing.two,
    marginBottom: Spacing.one,
  },
  goalCard: {
    flexDirection: 'row',
    borderRadius: Spacing.two,
    overflow: 'hidden',
    backgroundColor: '#080E1C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Brand.border,
  },
  goalCardDone: { borderColor: Brand.success + '40' },
  goalAccent: { width: 3, alignSelf: 'stretch' },
  goalContent: { flex: 1, padding: Spacing.two + 4, gap: Spacing.one + 2 },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  goalEmoji: { fontSize: 22, lineHeight: 28 },
  goalInfo: { flex: 1, gap: 2 },
  goalName: { fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  goalPct: { fontSize: 16, fontWeight: '900' },
  goalBarTrack: { height: 5, borderRadius: 3, backgroundColor: Brand.border, overflow: 'hidden' },
  goalBarFill: { height: 5, borderRadius: 3 },
  goalActions: { flexDirection: 'row', gap: Spacing.one, marginTop: Spacing.one },
  goalBtn: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  goalBtnText: { fontSize: 11, fontWeight: '700' },

  addGoalBtn: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Brand.accent + '60',
    borderRadius: 4,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    marginTop: Spacing.one,
  },
  addGoalBtnText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
  },
  modalCard: {
    backgroundColor: '#080E1C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Brand.border,
    borderRadius: 8,
    padding: Spacing.three + 4,
    width: '100%',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: Spacing.two },
  fieldLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: Spacing.one,
    fontFamily: 'monospace',
  },
  modalInput: {
    borderBottomWidth: 1.5,
    borderBottomColor: Brand.border,
    fontSize: 15,
    paddingVertical: Spacing.one + 2,
    marginBottom: Spacing.two,
  },
  modalBtns: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  modalCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Brand.border,
    borderRadius: 4,
    paddingVertical: Spacing.two,
    alignItems: 'center',
  },
  modalCancelText: { fontWeight: '700', fontSize: 13 },
  modalSubmitBtn: {
    flex: 1,
    borderRadius: 4,
    paddingVertical: Spacing.two,
    alignItems: 'center',
  },
  modalSubmitText: { color: '#FFF', fontWeight: '800', fontSize: 13 },

  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: 1,
    borderColor: Brand.border,
    borderRadius: 20,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    backgroundColor: '#050B14',
  },
  catChipEmoji: { fontSize: 14, lineHeight: 18 },
  catChipText: { fontSize: 11, fontWeight: '600' },

  moveGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.two,
  },
  moveGroupEmoji: { fontSize: 18, width: 26 },
  moveGroupLabel: { fontSize: 14, fontWeight: '700', flex: 1 },
});
