const STORAGE_KEYS = {
  TRANSACTIONS: 'hematin_transactions_v1',
  CATEGORIES: 'hematin_categories_v1'
};

const DEFAULT_CATEGORIES = [
  { id: 'makanan', name: 'Makanan', emoji: '🍔', color: '#f59e0b' },
  { id: 'barang', name: 'Barang', emoji: '📦', color: '#3b82f6' },
  { id: 'transport', name: 'Transportasi', emoji: '🛵', color: '#8b5cf6' },
  { id: 'lainnya', name: 'Lainnya', emoji: '✨', color: '#ec4899' }
];

const state = {
  mode: 'expense', // 'expense' | 'income'
  filter: 'all', // 'all' | 'expense' | 'income'
  selectedCategoryId: 'makanan',
  categories: [],
  transactions: [],
  deferredInstallPrompt: null
};

// DOM Elements
const els = {
  remainingBalance: document.getElementById('remainingBalance'),
  totalIncome: document.getElementById('totalIncome'),
  totalExpense: document.getElementById('totalExpense'),
  usagePercentBadge: document.getElementById('usagePercentBadge'),
  usageProgressBar: document.getElementById('usageProgressBar'),

  tabExpense: document.getElementById('tabExpense'),
  tabIncome: document.getElementById('tabIncome'),
  transactionForm: document.getElementById('transactionForm'),
  amountInput: document.getElementById('amountInput'),
  categoryFieldWrap: document.getElementById('categoryFieldWrap'),
  categoryChips: document.getElementById('categoryChips'),
  noteInput: document.getElementById('noteInput'),
  submitBtn: document.getElementById('submitBtn'),

  expenseCountLabel: document.getElementById('expenseCountLabel'),
  chartEmptyState: document.getElementById('chartEmptyState'),
  chartContainer: document.getElementById('chartContainer'),
  donutChart: document.getElementById('donutChart'),
  donutCenterTotal: document.getElementById('donutCenterTotal'),
  categoryBreakdown: document.getElementById('categoryBreakdown'),

  transactionList: document.getElementById('transactionList'),
  historyEmptyState: document.getElementById('historyEmptyState'),
  filterPills: document.querySelectorAll('.filter-pill'),
  resetAllBtn: document.getElementById('resetAllBtn'),

  manageCatBtn: document.getElementById('manageCatBtn'),
  categoryModal: document.getElementById('categoryModal'),
  closeCatModal: document.getElementById('closeCatModal'),
  addCategoryForm: document.getElementById('addCategoryForm'),
  catEmojiInput: document.getElementById('catEmojiInput'),
  catNameInput: document.getElementById('catNameInput'),
  catColorInput: document.getElementById('catColorInput'),
  manageCatList: document.getElementById('manageCatList'),

  installBtn: document.getElementById('installBtn'),
  helpInstallBtn: document.getElementById('helpInstallBtn'),
  installHelpModal: document.getElementById('installHelpModal'),
  closeHelpModal: document.getElementById('closeHelpModal'),

  toast: document.getElementById('toast')
};

// Helpers
function formatRupiah(num) {
  const abs = Math.abs(Math.round(num));
  const formatted = abs.toLocaleString('id-ID');
  return num < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

function parseAmount(raw) {
  const digits = String(raw).replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

function formatDate(isoString) {
  const d = new Date(isoString);
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2400);
}

// Persistence
function loadData() {
  try {
    const savedCats = JSON.parse(localStorage.getItem(STORAGE_KEYS.CATEGORIES));
    state.categories = Array.isArray(savedCats) && savedCats.length > 0 ? savedCats : [...DEFAULT_CATEGORIES];
  } catch {
    state.categories = [...DEFAULT_CATEGORIES];
  }

  try {
    const savedTx = JSON.parse(localStorage.getItem(STORAGE_KEYS.TRANSACTIONS));
    state.transactions = Array.isArray(savedTx) ? savedTx : [];
  } catch {
    state.transactions = [];
  }

  if (!state.categories.some((c) => c.id === state.selectedCategoryId)) {
    state.selectedCategoryId = state.categories[0].id;
  }
}

function saveCategories() {
  localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(state.categories));
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(state.transactions));
}

// Rendering
function renderBalance() {
  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of state.transactions) {
    if (tx.type === 'income') totalIncome += tx.amount;
    else totalExpense += tx.amount;
  }

  const remaining = totalIncome - totalExpense;
  els.remainingBalance.textContent = formatRupiah(remaining);
  els.remainingBalance.classList.toggle('negative', remaining < 0);
  els.totalIncome.textContent = formatRupiah(totalIncome);
  els.totalExpense.textContent = formatRupiah(totalExpense);

  let percent = 0;
  if (totalIncome > 0) {
    percent = Math.round((totalExpense / totalIncome) * 100);
  } else if (totalExpense > 0) {
    percent = 100;
  }

  const clamped = Math.min(100, Math.max(0, percent));
  els.usagePercentBadge.textContent = `${percent}% terpakai`;
  els.usageProgressBar.style.width = `${clamped}%`;
  els.usageProgressBar.classList.remove('warn', 'danger');
  if (percent >= 85) {
    els.usageProgressBar.classList.add('danger');
  } else if (percent >= 60) {
    els.usageProgressBar.classList.add('warn');
  }
}

function renderCategoryChips() {
  els.categoryChips.innerHTML = '';
  for (const cat of state.categories) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-chip${cat.id === state.selectedCategoryId ? ' selected' : ''}`;
    btn.innerHTML = `<span>${cat.emoji}</span><span>${escapeHtml(cat.name)}</span>`;
    btn.addEventListener('click', () => {
      state.selectedCategoryId = cat.id;
      renderCategoryChips();
    });
    els.categoryChips.appendChild(btn);
  }
}

function renderSummaryAndChart() {
  const expenses = state.transactions.filter((tx) => tx.type === 'expense');
  els.expenseCountLabel.textContent = `${expenses.length} transaksi`;

  if (expenses.length === 0) {
    els.chartEmptyState.classList.remove('hidden');
    els.chartContainer.classList.add('hidden');
    return;
  }

  els.chartEmptyState.classList.add('hidden');
  els.chartContainer.classList.remove('hidden');

  const totalsByCat = new Map();
  let grandTotal = 0;

  for (const tx of expenses) {
    grandTotal += tx.amount;
    const prev = totalsByCat.get(tx.categoryId) || 0;
    totalsByCat.set(tx.categoryId, prev + tx.amount);
  }

  els.donutCenterTotal.textContent = formatRupiah(grandTotal);

  const items = Array.from(totalsByCat.entries())
    .map(([catId, amount]) => {
      const cat = state.categories.find((c) => c.id === catId) || {
        id: catId,
        name: 'Terhapus',
        emoji: '📌',
        color: '#64748b'
      };
      return {
        cat,
        amount,
        percent: grandTotal > 0 ? (amount / grandTotal) * 100 : 0
      };
    })
    .sort((a, b) => b.amount - a.amount);

  // Render SVG Donut
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  let svgContent = `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="#0f172a" stroke-width="22" />`;
  for (const item of items) {
    const dash = (item.percent / 100) * circumference;
    svgContent += `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="${item.cat.color}" stroke-width="22" stroke-dasharray="${dash} ${circumference}" stroke-dashoffset="${-offset}" />`;
    offset += dash;
  }
  els.donutChart.innerHTML = svgContent;

  // Render Breakdown List
  els.categoryBreakdown.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'breakdown-row';
    row.innerHTML = `
      <div class="breakdown-top">
        <span class="breakdown-name">
          <span>${item.cat.emoji}</span>
          <span>${escapeHtml(item.cat.name)}</span>
          <span class="muted-text">(${Math.round(item.percent)}%)</span>
        </span>
        <strong>${formatRupiah(item.amount)}</strong>
      </div>
      <div class="breakdown-bar-bg">
        <div class="breakdown-bar-fill" style="width: ${item.percent.toFixed(1)}%; background: ${item.cat.color}"></div>
      </div>
    `;
    els.categoryBreakdown.appendChild(row);
  }
}

function renderTransactions() {
  const filtered = state.transactions.filter((tx) => {
    if (state.filter === 'all') return true;
    return tx.type === state.filter;
  });

  els.transactionList.innerHTML = '';

  if (filtered.length === 0) {
    els.historyEmptyState.classList.remove('hidden');
  } else {
    els.historyEmptyState.classList.add('hidden');
  }

  for (const tx of filtered) {
    const isIncome = tx.type === 'income';
    const cat = isIncome
      ? { name: 'Tabungan Masuk', emoji: '💰' }
      : state.categories.find((c) => c.id === tx.categoryId) || { name: 'Kategori', emoji: '📌' };

    const title = tx.note ? tx.note : cat.name;
    const meta = tx.note ? `${cat.name} • ${formatDate(tx.createdAt)}` : formatDate(tx.createdAt);

    const li = document.createElement('li');
    li.className = 'tx-item';
    li.innerHTML = `
      <div class="tx-left">
        <div class="tx-icon">${cat.emoji}</div>
        <div class="tx-info">
          <div class="tx-title">${escapeHtml(title)}</div>
          <div class="tx-meta">${escapeHtml(meta)}</div>
        </div>
      </div>
      <div class="tx-right">
        <span class="tx-amount ${tx.type}">${isIncome ? '+' : '-'}${formatRupiah(tx.amount)}</span>
        <button class="btn-delete-tx" type="button" aria-label="Hapus transaksi" title="Hapus">✕</button>
      </div>
    `;

    li.querySelector('.btn-delete-tx').addEventListener('click', () => {
      state.transactions = state.transactions.filter((item) => item.id !== tx.id);
      saveTransactions();
      renderAll();
      showToast('Transaksi dihapus');
    });

    els.transactionList.appendChild(li);
  }
}

function renderManageCategories() {
  els.manageCatList.innerHTML = '';
  for (const cat of state.categories) {
    const li = document.createElement('li');
    li.className = 'manage-cat-item';
    li.innerHTML = `
      <div class="manage-cat-left">
        <span class="color-dot" style="background: ${cat.color}"></span>
        <span>${cat.emoji}</span>
        <span>${escapeHtml(cat.name)}</span>
      </div>
      <button class="btn-delete-tx" type="button" title="Hapus kategori">✕</button>
    `;

    li.querySelector('button').addEventListener('click', () => {
      if (state.categories.length <= 1) {
        showToast('Minimal harus ada 1 kategori');
        return;
      }
      state.categories = state.categories.filter((c) => c.id !== cat.id);
      if (state.selectedCategoryId === cat.id) {
        state.selectedCategoryId = state.categories[0].id;
      }
      saveCategories();
      renderManageCategories();
      renderAll();
      showToast(`Kategori "${cat.name}" dihapus`);
    });

    els.manageCatList.appendChild(li);
  }
}

function renderAll() {
  renderBalance();
  renderCategoryChips();
  renderSummaryAndChart();
  renderTransactions();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Mode Switching
function setMode(mode) {
  state.mode = mode;
  const isExpense = mode === 'expense';
  els.tabExpense.classList.toggle('active', isExpense);
  els.tabIncome.classList.toggle('active', !isExpense);
  els.tabExpense.setAttribute('aria-selected', String(isExpense));
  els.tabIncome.setAttribute('aria-selected', String(!isExpense));
  els.categoryFieldWrap.classList.toggle('hidden', !isExpense);
  els.submitBtn.textContent = isExpense ? 'Simpan Pengeluaran' : 'Tambah ke Tabungan';
  els.submitBtn.classList.toggle('income-mode', !isExpense);
  els.noteInput.placeholder = isExpense
    ? 'Misal: Makan siang, beli headset...'
    : 'Misal: Gaji bulanan, uang saku...';
}

// Events
els.tabExpense.addEventListener('click', () => setMode('expense'));
els.tabIncome.addEventListener('click', () => setMode('income'));

els.amountInput.addEventListener('input', (e) => {
  const num = parseAmount(e.target.value);
  e.target.value = num > 0 ? num.toLocaleString('id-ID') : '';
});

els.transactionForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = parseAmount(els.amountInput.value);
  if (amount <= 0) {
    showToast('Masukkan jumlah uang yang valid');
    els.amountInput.focus();
    return;
  }

  const newTx = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: state.mode,
    amount,
    categoryId: state.mode === 'expense' ? state.selectedCategoryId : null,
    note: els.noteInput.value.trim(),
    createdAt: new Date().toISOString()
  };

  state.transactions.unshift(newTx);
  saveTransactions();

  els.amountInput.value = '';
  els.noteInput.value = '';
  renderAll();
  showToast(state.mode === 'expense' ? 'Pengeluaran dicatat!' : 'Tabungan ditambahkan!');
});

els.filterPills.forEach((pill) => {
  pill.addEventListener('click', () => {
    state.filter = pill.dataset.filter;
    els.filterPills.forEach((p) => p.classList.toggle('active', p === pill));
    renderTransactions();
  });
});

els.resetAllBtn.addEventListener('click', () => {
  if (state.transactions.length === 0) {
    showToast('Belum ada data untuk dihapus');
    return;
  }
  if (confirm('Yakin mau hapus semua catatan tabungan & pengeluaran?')) {
    state.transactions = [];
    saveTransactions();
    renderAll();
    showToast('Semua catatan dihapus');
  }
});

// Category Modal
els.manageCatBtn.addEventListener('click', () => {
  renderManageCategories();
  els.categoryModal.classList.remove('hidden');
});

els.closeCatModal.addEventListener('click', () => {
  els.categoryModal.classList.add('hidden');
});

els.categoryModal.addEventListener('click', (e) => {
  if (e.target === els.categoryModal) els.categoryModal.classList.add('hidden');
});

els.addCategoryForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = els.catNameInput.value.trim();
  const emoji = els.catEmojiInput.value.trim() || '🏷️';
  const color = els.catColorInput.value || '#10b981';

  if (!name) return;

  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Date.now().toString(36).slice(-3);
  state.categories.push({ id, name, emoji, color });
  state.selectedCategoryId = id;
  saveCategories();

  els.catNameInput.value = '';
  renderManageCategories();
  renderAll();
  showToast(`Kategori "${name}" ditambahkan`);
});

// Help & Install PWA
els.helpInstallBtn.addEventListener('click', () => {
  els.installHelpModal.classList.remove('hidden');
});

els.closeHelpModal.addEventListener('click', () => {
  els.installHelpModal.classList.add('hidden');
});

els.installHelpModal.addEventListener('click', (e) => {
  if (e.target === els.installHelpModal) els.installHelpModal.classList.add('hidden');
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  els.installBtn.classList.remove('hidden');
});

els.installBtn.addEventListener('click', async () => {
  if (!state.deferredInstallPrompt) return;
  state.deferredInstallPrompt.prompt();
  const choice = await state.deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    els.installBtn.classList.add('hidden');
    showToast('HEMATiN sedang dipasang...');
  }
  state.deferredInstallPrompt = null;
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Init
loadData();
setMode('expense');
renderAll();
