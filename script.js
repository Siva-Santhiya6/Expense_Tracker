/* ExpenseFlow – Smart Expense Tracker (Vanilla JS) */
'use strict';

/* ---------- Constants ---------- */
const KEYS = { expenses: 'expenseflow_expenses', budget: 'expenseflow_budget', theme: 'expenseflow_theme' };
const CATEGORIES = ['Food & Dining', 'Transportation', 'Shopping', 'Entertainment', 'Healthcare', 'Education', 'Bills & Utilities', 'Travel', 'Other'];
const CATEGORY_SHORT = { 'Food & Dining': 'Food', 'Bills & Utilities': 'Bills' }; // labels for the filter
const PAYMENTS = ['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Net Banking'];
const COLORS = ['#7c3aed', '#2563eb', '#22d3ee', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#14b8a6', '#94a3b8'];
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/* ---------- State ---------- */
let expenses = [];
let budget = 0;
let pendingDeleteId = null;
let confirmAction = null;

/* ---------- DOM helpers ---------- */
const $ = (id) => document.getElementById(id);
/** Safely create an element (text goes in via textContent – never innerHTML). */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function fillSelect(select, items, firstOption) {
  select.replaceChildren();
  if (firstOption) select.append(new Option(firstOption.label, firstOption.value));
  items.forEach((item) => select.append(new Option(item.label || item, item.value || item)));
}

/* ---------- Date helpers (all dates handled as local YYYY-MM-DD strings) ---------- */
const toDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => toDateStr(new Date());
const monthPrefix = (d = new Date()) => toDateStr(d).slice(0, 7);
function startOfWeekStr() { const d = new Date(); d.setDate(d.getDate() - d.getDay()); return toDateStr(d); }
function isValidDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}
function formatDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/* ---------- Storage ---------- */
function safeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function safeSet(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch (e) { showNotification('Could not save data (storage unavailable).', 'error'); return false; }
}
function isValidExpense(e) {
  return e && typeof e === 'object' && typeof e.id === 'string' && typeof e.title === 'string' &&
    Number.isFinite(e.amount) && e.amount > 0 && isValidDate(e.date);
}
/** Load expenses from LocalStorage; ignore corrupted or invalid data. */
function loadExpenses() {
  try {
    const parsed = JSON.parse(safeGet(KEYS.expenses) || '[]');
    expenses = Array.isArray(parsed) ? parsed.filter(isValidExpense).map((e) => ({
      id: e.id, title: e.title, amount: e.amount, date: e.date,
      category: CATEGORIES.includes(e.category) ? e.category : 'Other',
      payment: PAYMENTS.includes(e.payment) ? e.payment : 'Cash',
      description: typeof e.description === 'string' ? e.description : ''
    })) : [];
  } catch (e) { expenses = []; }
}
const saveExpenses = () => safeSet(KEYS.expenses, JSON.stringify(expenses));
function loadBudget() { const b = parseFloat(safeGet(KEYS.budget)); budget = Number.isFinite(b) && b > 0 ? b : 0; }
const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- CRUD ---------- */
function addExpense(data) {
  expenses.push({ id: generateId(), ...data });
  if (saveExpenses()) showNotification('Expense added successfully!');
  afterDataChange(true);
}
function editExpense(id, data) {
  const index = expenses.findIndex((e) => e.id === id);
  if (index === -1) return;
  expenses[index] = { id, ...data };
  if (saveExpenses()) showNotification('Expense updated successfully!');
  afterDataChange(true);
}
function deleteExpense(id) {
  expenses = expenses.filter((e) => e.id !== id);
  if (saveExpenses()) showNotification('Expense deleted successfully!');
  afterDataChange(false);
}
function afterDataChange(checkBudget) {
  updateDashboard(); renderTransactions(); updateAnalytics();
  if (checkBudget) budgetNotification();
}

/* ---------- Calculations ---------- */
const sum = (list) => list.reduce((t, e) => t + e.amount, 0);
const calculateTotalExpenses = () => sum(expenses);
const calculateTodayExpenses = () => sum(expenses.filter((e) => e.date === todayStr()));
const calculateMonthlyExpenses = () => sum(expenses.filter((e) => e.date.startsWith(monthPrefix())));
const calculateAverageExpense = () => (expenses.length ? calculateTotalExpenses() / expenses.length : 0);

/* ---------- Search / filter / sort ---------- */
function searchExpenses(list) {
  const q = $('searchInput').value.trim().toLowerCase();
  return q ? list.filter((e) => e.title.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)) : list;
}
function filterExpenses(list) {
  const cat = $('categoryFilter').value, range = $('dateFilter').value;
  if (cat !== 'all') list = list.filter((e) => e.category === cat);
  const today = todayStr();
  switch (range) {
    case 'today': return list.filter((e) => e.date === today);
    case 'week': { const s = startOfWeekStr(); return list.filter((e) => e.date >= s && e.date <= today); }
    case 'month': return list.filter((e) => e.date.startsWith(monthPrefix()));
    case 'year': return list.filter((e) => e.date.startsWith(String(new Date().getFullYear())));
    case 'custom': {
      const from = $('rangeFrom').value, to = $('rangeTo').value;
      return list.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
    }
    default: return list;
  }
}
function sortExpenses(list) {
  const sorters = {
    newest: (a, b) => b.date.localeCompare(a.date),
    oldest: (a, b) => a.date.localeCompare(b.date),
    highest: (a, b) => b.amount - a.amount,
    lowest: (a, b) => a.amount - b.amount
  };
  return [...list].sort(sorters[$('sortSelect').value] || sorters.newest);
}

/* ---------- Rendering ---------- */
function updateDashboard() {
  $('totalExpenses').textContent = money.format(calculateTotalExpenses());
  $('todayExpenses').textContent = money.format(calculateTodayExpenses());
  $('monthExpenses').textContent = money.format(calculateMonthlyExpenses());
  $('totalCount').textContent = expenses.length;
  updateBudgetDisplay();
}
function renderTransactions() {
  const visible = sortExpenses(filterExpenses(searchExpenses(expenses)));
  const body = $('expenseBody');
  body.replaceChildren();
  visible.forEach((e) => {
    const tr = el('tr');
    const cell = (label, child, cls) => {
      const td = el('td', cls); td.dataset.label = label;
      td.append(child); tr.append(td);
    };
    cell('Title', document.createTextNode(e.title), 't-title');
    cell('Category', el('span', 'badge', e.category));
    cell('Amount', document.createTextNode(money.format(e.amount)), 't-amount');
    cell('Date', document.createTextNode(formatDate(e.date)));
    cell('Payment', document.createTextNode(e.payment));
    const desc = el('span', '', e.description || '—'); desc.title = e.description || '';
    cell('Description', desc, 't-desc');
    const actions = el('div', 'row-actions');
    const editBtn = el('button', '', '✏️'); editBtn.type = 'button'; editBtn.title = 'Edit'; editBtn.setAttribute('aria-label', 'Edit ' + e.title);
    editBtn.addEventListener('click', () => openExpenseDialog(e));
    const delBtn = el('button', '', '🗑️'); delBtn.type = 'button'; delBtn.title = 'Delete'; delBtn.setAttribute('aria-label', 'Delete ' + e.title);
    delBtn.addEventListener('click', () => askDelete(e));
    actions.append(editBtn, delBtn);
    cell('Actions', actions);
    body.append(tr);
  });
  const empty = visible.length === 0;
  $('expenseTable').hidden = empty; $('emptyState').hidden = !empty;
  if (empty) {
    const noData = expenses.length === 0;
    $('emptyTitle').textContent = noData ? 'No expenses yet' : 'No matching expenses';
    $('emptyText').textContent = noData ? 'Start tracking by adding your first expense.' : 'Try changing your search or filters.';
  }
  $('resultCount').textContent = expenses.length ? `Showing ${visible.length} of ${expenses.length} transactions` : '';
}
function updateAnalytics() {
  // Totals per category from real records
  const totals = {};
  expenses.forEach((e) => { totals[e.category] = (totals[e.category] || 0) + e.amount; });
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const total = calculateTotalExpenses();

  $('avgExpense').textContent = money.format(calculateAverageExpense());
  $('topCategory').textContent = entries.length ? entries[0][0] : '—';
  $('topCategoryAmount').textContent = entries.length ? money.format(entries[0][1]) : '';

  // Donut + legend
  const list = $('categoryList'); list.replaceChildren();
  let angle = 0; const stops = [];
  entries.forEach(([name, amt], i) => {
    const color = COLORS[CATEGORIES.indexOf(name)] || COLORS[i];
    const pct = (amt / total) * 100;
    stops.push(`${color} ${angle}% ${angle + pct}%`); angle += pct;
    const li = el('li'); const dot = el('span', 'dot'); dot.style.background = color;
    li.append(dot, el('span', '', name), el('span', '', `${money.format(amt)} `));
    li.lastChild.append(el('small', '', `(${pct.toFixed(1)}%)`));
    list.append(li);
  });
  $('donut').style.background = entries.length ? `conic-gradient(${stops.join(',')})` : '';
  $('donutLabel').textContent = entries.length ? money.format(total) : 'No data';

  // Last six months bar chart
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1);
    const key = monthPrefix(d);
    months.push({ label: d.toLocaleDateString('en-IN', { month: 'short' }), value: sum(expenses.filter((e) => e.date.startsWith(key))) });
  }
  const max = Math.max(...months.map((m) => m.value), 1);
  const chart = $('monthChart'); chart.replaceChildren();
  months.forEach((m) => {
    const col = el('div', 'bar-col');
    const bar = el('div', 'bar'); bar.style.height = `${(m.value / max) * 80}%`; bar.title = money.format(m.value);
    col.append(el('span', 'bar-val', m.value ? money.format(m.value).replace('.00', '') : ''), bar, el('span', 'bar-label', m.label));
    chart.append(col);
  });
}

/* ---------- Budget ---------- */
function setMonthlyBudget(value) {
  budget = value;
  if (safeSet(KEYS.budget, String(value))) showNotification('Monthly budget saved!');
  updateBudgetDisplay(); budgetNotification();
}
function updateBudgetDisplay() {
  const spent = calculateMonthlyExpenses();
  $('budgetSpent').textContent = money.format(spent);
  const bar = $('budgetBar'), pill = $('budgetPercent'), msg = $('budgetMessage');
  bar.className = 'progress-bar'; pill.className = 'pill'; msg.hidden = true; msg.className = 'budget-message';
  if (!budget) {
    $('budgetAmount').textContent = '—'; $('budgetRemaining').textContent = '—';
    pill.textContent = 'No budget set'; bar.style.width = '0%'; return;
  }
  const pct = (spent / budget) * 100;
  $('budgetAmount').textContent = money.format(budget);
  $('budgetRemaining').textContent = money.format(budget - spent);
  pill.textContent = `${pct.toFixed(1)}% used`;
  bar.style.width = `${Math.min(pct, 100)}%`;
  if (pct > 100) {
    bar.classList.add('over'); pill.classList.add('over'); msg.classList.add('over');
    msg.textContent = `🚨 Budget exceeded by ${money.format(spent - budget)}!`; msg.hidden = false;
  } else if (pct >= 80) {
    bar.classList.add('warn'); pill.classList.add('warn'); msg.classList.add('warn');
    msg.textContent = '⚠️ Warning: you have used 80% or more of your monthly budget.'; msg.hidden = false;
  }
}
function budgetNotification() {
  if (!budget) return;
  const pct = (calculateMonthlyExpenses() / budget) * 100;
  if (pct > 100) showNotification('Budget exceeded for this month!', 'error');
  else if (pct >= 80) showNotification('Budget warning: 80% of your budget is used.', 'warn');
}

/* ---------- Expense dialog & validation ---------- */
function openExpenseDialog(expense) {
  $('expenseForm').reset(); clearErrors();
  $('dialogTitle').textContent = expense ? 'Edit Expense' : 'Add Expense';
  $('saveBtn').textContent = expense ? 'Update Expense' : 'Save Expense';
  $('expenseId').value = expense ? expense.id : '';
  $('date').value = expense ? expense.date : todayStr();
  if (expense) {
    $('title').value = expense.title; $('amount').value = expense.amount;
    $('category').value = expense.category; $('payment').value = expense.payment;
    $('description').value = expense.description;
  }
  $('expenseDialog').showModal(); $('title').focus();
}
function clearErrors() {
  document.querySelectorAll('[data-error]').forEach((n) => { n.textContent = ''; n.closest('.field').classList.remove('invalid'); });
}
function setError(name, message) {
  const n = document.querySelector(`[data-error="${name}"]`);
  n.textContent = message; n.closest('.field').classList.add('invalid');
}
function validateForm() {
  clearErrors();
  const data = {
    title: $('title').value.trim(), amount: parseFloat($('amount').value), date: $('date').value,
    category: $('category').value, payment: $('payment').value, description: $('description').value.trim()
  };
  let ok = true;
  if (!data.title) { setError('title', 'Title is required.'); ok = false; }
  if (!Number.isFinite(data.amount) || data.amount <= 0) { setError('amount', 'Enter an amount greater than zero.'); ok = false; }
  else data.amount = Math.round(data.amount * 100) / 100;
  if (!data.date) { setError('date', 'Date is required.'); ok = false; }
  else if (!isValidDate(data.date)) { setError('date', 'Enter a valid date.'); ok = false; }
  if (!CATEGORIES.includes(data.category)) { setError('category', 'Select a category.'); ok = false; }
  if (!PAYMENTS.includes(data.payment)) { setError('payment', 'Select a payment method.'); ok = false; }
  return ok ? data : null;
}
function handleFormSubmit(event) {
  event.preventDefault();
  const data = validateForm();
  if (!data) return;
  const id = $('expenseId').value;
  id ? editExpense(id, data) : addExpense(data);
  $('expenseDialog').close();
}

/* ---------- Confirm dialog ---------- */
function openConfirm(title, text, yesLabel, action) {
  $('confirmTitle').textContent = title; $('confirmText').textContent = text;
  $('confirmYes').textContent = yesLabel; confirmAction = action;
  $('confirmDialog').showModal();
}
const askDelete = (e) => openConfirm('Delete expense?', `"${e.title}" will be permanently removed.`, 'Delete', () => deleteExpense(e.id));

/* ---------- CSV export ---------- */
function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s; // prevent spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
}
function exportToCSV() {
  if (!expenses.length) { showNotification('No expenses to export.', 'warn'); return; }
  const rows = [['Title', 'Amount', 'Category', 'Date', 'Payment Method', 'Description']];
  expenses.forEach((e) => rows.push([e.title, e.amount.toFixed(2), e.category, e.date, e.payment, e.description]));
  const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = el('a'); a.href = url; a.download = `expenseflow-${todayStr()}.csv`;
  document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  showNotification('CSV exported successfully!');
}

/* ---------- Theme & notifications ---------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeToggle').textContent = theme === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next); safeSet(KEYS.theme, next);
}
function showNotification(message, type = 'success') {
  const toast = el('div', `toast ${type === 'success' ? '' : type}`, message);
  $('toastContainer').append(toast);
  setTimeout(() => toast.remove(), 3500);
}

/* ---------- Init ---------- */
function init() {
  fillSelect($('category'), CATEGORIES);
  fillSelect($('payment'), PAYMENTS);
  fillSelect($('categoryFilter'), CATEGORIES.map((c) => ({ label: CATEGORY_SHORT[c] || c, value: c })), { label: 'All Categories', value: 'all' });
  $('currentDate').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('year').textContent = new Date().getFullYear();

  applyTheme(safeGet(KEYS.theme) === 'light' ? 'light' : 'dark');
  loadExpenses(); loadBudget();
  if (budget) $('budgetInput').value = budget;

  // Events
  document.querySelectorAll('[data-action="add"]').forEach((b) => b.addEventListener('click', () => openExpenseDialog(null)));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => $('expenseDialog').close()));
  $('expenseForm').addEventListener('submit', handleFormSubmit);
  $('themeToggle').addEventListener('click', toggleTheme);
  $('exportBtn').addEventListener('click', exportToCSV);
  $('menuToggle').addEventListener('click', () => {
    const open = $('mainNav').classList.toggle('open');
    $('menuToggle').setAttribute('aria-expanded', open);
  });
  $('mainNav').addEventListener('click', () => { $('mainNav').classList.remove('open'); $('menuToggle').setAttribute('aria-expanded', false); });

  ['searchInput', 'categoryFilter', 'sortSelect', 'rangeFrom', 'rangeTo'].forEach((id) => $(id).addEventListener('input', renderTransactions));
  $('dateFilter').addEventListener('change', () => { $('customRange').hidden = $('dateFilter').value !== 'custom'; renderTransactions(); });

  $('budgetForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = parseFloat($('budgetInput').value);
    if (!Number.isFinite(v) || v <= 0) { $('budgetError').textContent = 'Enter a budget greater than zero.'; return; }
    $('budgetError').textContent = ''; setMonthlyBudget(Math.round(v * 100) / 100);
  });

  $('confirmYes').addEventListener('click', () => { $('confirmDialog').close(); if (confirmAction) confirmAction(); confirmAction = null; });
  $('confirmNo').addEventListener('click', () => $('confirmDialog').close());
  $('clearBtn').addEventListener('click', () => openConfirm('Clear all data?', 'All expenses and your budget will be removed.', 'Clear All', () => {
    expenses = []; budget = 0; $('budgetInput').value = '';
    saveExpenses(); safeSet(KEYS.budget, '0'); showNotification('All data cleared.', 'warn'); afterDataChange(false);
  }));
  // Close dialogs when clicking the backdrop
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

  afterDataChange(false);
}
document.addEventListener('DOMContentLoaded', init);
