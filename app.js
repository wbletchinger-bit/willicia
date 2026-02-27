const STORAGE_KEY = "apartment-splitter-expenses";
const THEME_KEY = "apartment-splitter-theme";

const expenseForm = document.getElementById("expenseForm");
const descriptionInput = document.getElementById("description");
const amountInput = document.getElementById("amount");
const paidByInput = document.getElementById("paidBy");
const expensesList = document.getElementById("expensesList");
const summary = document.getElementById("summary");
const settleUpButton = document.getElementById("settleUp");
const accentColorInput = document.getElementById("accentColor");

let expenses = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

function saveExpenses() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
}

function saveTheme(color) {
  localStorage.setItem(THEME_KEY, color);
  document.documentElement.style.setProperty("--accent", color);
}

function renderExpenses() {
  expensesList.innerHTML = "";

  if (!expenses.length) {
    const empty = document.createElement("li");
    empty.textContent = "No expenses added yet.";
    expensesList.appendChild(empty);
    return;
  }

  expenses.forEach((expense) => {
    const item = document.createElement("li");
    item.innerHTML = `
      <span>${expense.description} · paid by ${expense.paidBy}</span>
      <span class="amount">${formatCurrency(expense.amount)}</span>
    `;
    expensesList.appendChild(item);
  });
}

function renderSummary() {
  const totals = expenses.reduce(
    (acc, expense) => {
      acc.total += expense.amount;
      if (expense.paidBy === "You") acc.you += expense.amount;
      if (expense.paidBy === "Girlfriend") acc.girlfriend += expense.amount;
      return acc;
    },
    { total: 0, you: 0, girlfriend: 0 }
  );

  const fairShare = totals.total / 2;
  const yourBalance = totals.you - fairShare;

  let balanceText = "You're even.";
  if (yourBalance > 0.01) {
    balanceText = `Girlfriend owes you ${formatCurrency(yourBalance)}.`;
  } else if (yourBalance < -0.01) {
    balanceText = `You owe girlfriend ${formatCurrency(Math.abs(yourBalance))}.`;
  }

  summary.innerHTML = `
    <div>Total expenses: <strong>${formatCurrency(totals.total)}</strong></div>
    <div>You paid: <strong>${formatCurrency(totals.you)}</strong></div>
    <div>Girlfriend paid: <strong>${formatCurrency(totals.girlfriend)}</strong></div>
    <div>${balanceText}</div>
  `;
}

expenseForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const description = descriptionInput.value.trim();
  const amount = Number(amountInput.value);
  const paidBy = paidByInput.value;

  if (!description || amount <= 0) return;

  expenses.push({ description, amount, paidBy });
  saveExpenses();
  renderExpenses();
  renderSummary();
  expenseForm.reset();
});

settleUpButton.addEventListener("click", () => {
  if (!expenses.length) return;
  expenses = [];
  saveExpenses();
  renderExpenses();
  renderSummary();
});

accentColorInput.addEventListener("input", (event) => {
  saveTheme(event.target.value);
});

function initializeTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (!saved) return;
  accentColorInput.value = saved;
  document.documentElement.style.setProperty("--accent", saved);
}

initializeTheme();
renderExpenses();
renderSummary();
