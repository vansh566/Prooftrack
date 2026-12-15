const BACKEND_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:5000'
  : 'https://prooftrack-e5jv.onrender.com';

const API_BASE = `${BACKEND_URL}/api`;

let token = localStorage.getItem('pt_token') || '';
let currentUser = JSON.parse(localStorage.getItem('pt_user') || 'null');
let isRegisterMode = false;
let activeItemId = null;

// DOM Elements
const authSection = document.getElementById('auth-section');
const dashboardSection = document.getElementById('dashboard-section');
const navUser = document.getElementById('nav-user');
const userGreeting = document.getElementById('user-greeting');
const itemsGrid = document.getElementById('items-grid');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount || 0);
}

// ==================== AUTH FLOW ====================

document.getElementById('tab-login').addEventListener('click', () => setAuthMode(false));
document.getElementById('tab-register').addEventListener('click', () => setAuthMode(true));

function setAuthMode(register) {
  isRegisterMode = register;
  document.getElementById('tab-login').classList.toggle('active', !register);
  document.getElementById('tab-register').classList.toggle('active', register);
  document.getElementById('name-group').classList.toggle('hidden', !register);
  document.getElementById('auth-submit').textContent = register ? 'Create Vault Account' : 'Unlock Vault';
  document.getElementById('auth-error').textContent = '';
}

document.getElementById('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const name = document.getElementById('auth-name').value.trim();

  const endpoint = isRegisterMode ? '/auth/register' : '/auth/login';
  const payload = isRegisterMode ? { name, email, password } : { email, password };

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Authentication failed');

    token = data.token;
    currentUser = data.user;
    localStorage.setItem('pt_token', token);
    localStorage.setItem('pt_user', JSON.stringify(currentUser));
    showDashboard();
  } catch (err) {
    document.getElementById('auth-error').textContent = err.message;
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  token = '';
  currentUser = null;
  localStorage.removeItem('pt_token');
  localStorage.removeItem('pt_user');
  authSection.classList.remove('hidden');
  dashboardSection.classList.add('hidden');
  navUser.classList.add('hidden');
});

function showDashboard() {
  authSection.classList.add('hidden');
  dashboardSection.classList.remove('hidden');
  navUser.classList.remove('hidden');
  userGreeting.textContent = `Member: ${currentUser.name}`;
  loadItems();
}

// ==================== ITEMS CRUD & RENDERING ====================

async function loadItems() {
  const search = document.getElementById('search-input').value.trim();
  const status = document.getElementById('status-filter').value;
  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (status) params.append('status', status);

  const res = await fetch(`${API_BASE}/items?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const items = await res.json();
  updateStats(items);
  renderItems(items);
}

function updateStats(items) {
  const totalValue = items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
  const activeWarranties = items.filter(item => item.warrantyInfo?.status !== 'Expired').length;

  document.getElementById('stat-value').textContent = formatINR(totalValue);
  document.getElementById('stat-count').textContent = items.length;
  document.getElementById('stat-warranties').textContent = activeWarranties;
}

function renderItems(items) {
  itemsGrid.replaceChildren();
  if (!items.length) {
    const emptyCard = el('div', 'card');
    emptyCard.appendChild(el('p', '', 'Your vault currently holds no matching records. Select "+ Register Asset" to archive your first item.'));
    itemsGrid.appendChild(emptyCard);
    return;
  }

  items.forEach(item => {
    const card = el('div', 'card item-card');
    const topSection = el('div');

    if (item.photoPath) {
      const img = el('img', 'item-photo');
      img.src = `${BACKEND_URL}${item.photoPath}`;
      img.alt = item.name;
      topSection.appendChild(img);
    } else {
      topSection.appendChild(el('div', 'item-photo-placeholder', '◆ ARCHIVED RECORD'));
    }

    const headerWrap = el('div', '');
    headerWrap.style.marginTop = '0.9rem';
    headerWrap.appendChild(el('span', 'item-category-tag', item.category));
    headerWrap.appendChild(el('h3', 'item-title', item.name));
    topSection.appendChild(headerWrap);

    const meta = el('div', 'item-meta');
    const snLine = el('span', '');
    snLine.textContent = 'Serial: ';
    snLine.appendChild(el('span', 'serial-code', item.serialNumber));
    meta.appendChild(snLine);
    meta.appendChild(el('span', '', `Valuation: ${formatINR(item.price)}  •  Acquired: ${item.purchaseDate.split('T')[0]}`));
    topSection.appendChild(meta);

    const badges = el('div', 'badge-row');
    badges.style.marginTop = '0.85rem';
    badges.appendChild(el('span', `badge badge-${item.status.toLowerCase()}`, item.status));

    const wStatus = item.warrantyInfo?.status || 'Expired';
    const wClass = wStatus === 'Active' ? 'active' : wStatus === 'Expiring Soon' ? 'expiring' : 'expired';
    badges.appendChild(el('span', `badge badge-${wClass}`, `Warranty: ${wStatus} (${item.warrantyInfo?.remainingDays || 0}d)`));
    topSection.appendChild(badges);

    card.appendChild(topSection);

    const actions = el('div', 'card-actions');

    const detailsBtn = el('button', 'btn btn-gold', 'Dossier & Service');
    detailsBtn.addEventListener('click', () => openDetailsModal(item));
    actions.appendChild(detailsBtn);

    const nextStatus = item.status === 'Lost' ? 'Recovered' : 'Lost';
    const statusBtn = el('button', 'btn btn-ghost', `Mark ${nextStatus}`);
    statusBtn.addEventListener('click', () => updateStatus(item._id, nextStatus));
    actions.appendChild(statusBtn);

    const reportBtn = el('button', 'btn btn-ghost', 'Export Certificate');
    reportBtn.addEventListener('click', () => downloadReport(item));
    actions.appendChild(reportBtn);

    const deleteBtn = el('button', 'btn btn-danger-ghost', 'Remove');
    deleteBtn.addEventListener('click', () => deleteItem(item._id));
    actions.appendChild(deleteBtn);

    card.appendChild(actions);
    itemsGrid.appendChild(card);
  });
}

document.getElementById('search-input').addEventListener('input', loadItems);
document.getElementById('status-filter').addEventListener('change', loadItems);

// ==================== ADD ITEM MODAL ====================

const addModal = document.getElementById('add-modal');
document.getElementById('open-add-modal').addEventListener('click', () => addModal.classList.remove('hidden'));
document.getElementById('close-add-modal').addEventListener('click', () => addModal.classList.add('hidden'));
document.getElementById('close-add-modal-x').addEventListener('click', () => addModal.classList.add('hidden'));

document.getElementById('add-item-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const formData = new FormData();
  formData.append('name', document.getElementById('item-name').value.trim());
  formData.append('category', document.getElementById('item-category').value.trim());
  formData.append('serialNumber', document.getElementById('item-serial').value.trim());
  formData.append('price', document.getElementById('item-price').value);
  formData.append('purchaseDate', document.getElementById('item-date').value);
  formData.append('warrantyMonths', document.getElementById('item-warranty').value);

  const receiptFile = document.getElementById('item-receipt').files[0];
  const photoFile = document.getElementById('item-photo').files[0];
  if (receiptFile) formData.append('receipt', receiptFile);
  if (photoFile) formData.append('photo', photoFile);

  try {
    const res = await fetch(`${API_BASE}/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Could not save item');

    e.target.reset();
    if (ocrStatus) ocrStatus.textContent = '';
    document.getElementById('add-error').textContent = '';
    addModal.classList.add('hidden');
    loadItems();
  } catch (err) {
    document.getElementById('add-error').textContent = err.message;
  }
});

// ==================== AUTO-READ RECEIPT (CLIENT-SIDE OCR) ====================

const receiptInput = document.getElementById('item-receipt');
const ocrStatus = document.getElementById('ocr-status');

function parseReceiptText(rawText) {
  const lines = rawText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 2);

  // 1. Extract Total / Grand Total Price (supports ₹, Rs., INR, or Total lines)
  let detectedPrice = '';
  const totalRegex = /(?:grand\s*total|net\s*amount|total\s*amount|amount\s*payable|total)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i;
  const totalMatch = rawText.match(totalRegex);
  if (totalMatch) {
    detectedPrice = Math.round(parseFloat(totalMatch[1].replace(/,/g, '')));
  } else {
    const currencyMatches = [...rawText.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi)];
    if (currencyMatches.length) {
      const amounts = currencyMatches
        .map(m => parseFloat(m[1].replace(/,/g, '')))
        .filter(n => !isNaN(n) && n > 0);
      if (amounts.length) detectedPrice = Math.round(Math.max(...amounts));
    }
  }

  // 2. Extract Purchase Date & normalize to YYYY-MM-DD for <input type="date">
  let detectedDate = '';
  const ymdMatch = rawText.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  const dmyMatch = rawText.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2})\b/);
  if (ymdMatch) {
    detectedDate = `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
  } else if (dmyMatch) {
    detectedDate = `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  // 3. Extract Serial Number / IMEI (handles "Serial No.:", "S/N:", "IMEI:", etc.)
  let detectedSerial = '';
  const serialMatch = rawText.match(/(?:serial\s*(?:no\.?|number|#)?|s\/n|imei)\s*[:\-]?\s*([A-Z0-9-]{6,25})/i);
  if (serialMatch) {
    detectedSerial = serialMatch[1].toUpperCase();
  }

  // 4. Extract Product Name: look right after "Description of Goods" / "Item" table header first
  let candidateLine = '';
  const goodsHeaderIdx = lines.findIndex(l => /description\s*of\s*goods|item\s*description|particulars|product\s*name/i.test(l));
  if (goodsHeaderIdx !== -1) {
    for (let i = goodsHeaderIdx + 1; i < Math.min(goodsHeaderIdx + 5, lines.length); i++) {
      // Strip leading serial row number like "1 " and trailing HSN/Qty columns
      const cleaned = lines[i]
        .replace(/^\d+\s+/, '')
        .replace(/\b\d{6,8}\b.*$/, '')
        .trim();
      if (cleaned.length >= 4 && !/^(serial|sl\.?\s*no|hsn|sac|qty|rate|amount)/i.test(cleaned)) {
        candidateLine = cleaned;
        break;
      }
    }
  }

  // Fallback if no table header is found: skip store/GST/buyer metadata lines
  if (!candidateLine) {
    const skipWords = /^(tax\s*invoice|retail\s*invoice|invoice|receipt|bill|gst|store\s*name|store\s*address|state\s*name|e-?mail|phn|phone|buyer|place\s*of|contact|date|total|cash|memo|iconcept)/i;
    candidateLine = lines.find(l => !skipWords.test(l) && /[a-zA-Z]{4,}/.test(l)) || '';
  }

  return { detectedPrice, detectedDate, detectedSerial, candidateLine };
}


if (receiptInput) {
  receiptInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file || !file.type.startsWith('image/')) {
      if (ocrStatus) ocrStatus.textContent = file ? 'PDF attached (auto-scan supports JPG/PNG images).' : '';
      return;
    }

    if (typeof Tesseract === 'undefined') return;

    try {
      if (ocrStatus) ocrStatus.textContent = 'Scanning receipt with OCR...';
      const result = await Tesseract.recognize(file, 'eng');
      const { detectedPrice, detectedDate, detectedSerial, candidateLine } = parseReceiptText(result.data.text);

      const nameField = document.getElementById('item-name');
      const priceField = document.getElementById('item-price');
      const dateField = document.getElementById('item-date');
      const serialField = document.getElementById('item-serial');

      const filled = [];
      if (candidateLine && !nameField.value) {
        nameField.value = candidateLine.slice(0, 45);
        filled.push('Name');
      }
      if (detectedPrice && !priceField.value) {
        priceField.value = detectedPrice;
        filled.push('Price');
      }
      if (detectedDate && !dateField.value) {
        dateField.value = detectedDate;
        filled.push('Date');
      }
      if (detectedSerial && !serialField.value) {
        serialField.value = detectedSerial;
        filled.push('Serial');
      }

      if (ocrStatus) {
        ocrStatus.textContent = filled.length
          ? `Auto-filled from receipt: ${filled.join(', ')} (review before saving)`
          : 'Receipt scanned — please verify or enter details manually.';
      }
    } catch (err) {
      if (ocrStatus) ocrStatus.textContent = 'Could not auto-read image — enter details manually.';
    }
  });
}

// ==================== STATUS, SERVICE, DELETE & REPORT ====================

async function updateStatus(id, status) {
  await fetch(`${API_BASE}/items/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status })
  });
  loadItems();
}

async function deleteItem(id) {
  if (!confirm('Permanently expunge this asset record from your vault?')) return;
  await fetch(`${API_BASE}/items/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  loadItems();
}

const detailsModal = document.getElementById('details-modal');
document.getElementById('close-details-modal').addEventListener('click', () => detailsModal.classList.add('hidden'));

function openDetailsModal(item) {
  activeItemId = item._id;
  document.getElementById('detail-title').textContent = `${item.name} • ${item.serialNumber}`;
  const body = document.getElementById('detail-body');
  body.replaceChildren();

  body.appendChild(el('p', '', `Vault Status: ${item.status}  |  Warranty Valid Until: ${item.warrantyInfo?.endDate} (${item.warrantyInfo?.status})`));

  if (item.receiptPath) {
    const link = el('a', 'receipt-link', '↗ Inspect Original Purchase Receipt');
    link.href = `${BACKEND_URL}${item.receiptPath}`;
    link.target = '_blank';
    body.appendChild(link);
  }

  body.appendChild(el('h3', 'section-heading', 'Maintenance & Appraisal History'));
  const serviceList = el('ul', 'history-list');
  if (item.serviceHistory.length) {
    item.serviceHistory.forEach(s => {
      serviceList.appendChild(el('li', '', `${s.date.split('T')[0]} — ${s.description} (${formatINR(s.cost)})`));
    });
  } else {
    serviceList.appendChild(el('li', '', 'No service or appraisal records logged.'));
  }
  body.appendChild(serviceList);

  body.appendChild(el('h3', 'section-heading', 'Immutable Audit Trail'));
  const historyList = el('ul', 'history-list');
  item.history.slice().reverse().forEach(h => {
    historyList.appendChild(el('li', '', `[${new Date(h.timestamp).toLocaleDateString()}] ${h.action}: ${h.details}`));
  });
  body.appendChild(historyList);

  detailsModal.classList.remove('hidden');
}

document.getElementById('service-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    date: document.getElementById('service-date').value,
    cost: document.getElementById('service-cost').value,
    description: document.getElementById('service-desc').value.trim()
  };

  const res = await fetch(`${API_BASE}/items/${activeItemId}/service`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    const updatedItem = await res.json();
    e.target.reset();
    openDetailsModal(updatedItem);
    loadItems();
  }
});

function downloadReport(item) {
  const lines = [
    `PROOFTRACK PRIVATE VAULT — OWNERSHIP CERTIFICATE`,
    `================================================`,
    `Asset Designation : ${item.name}`,
    `Classification    : ${item.category}`,
    `Serial Number     : ${item.serialNumber}`,
    `Current Status    : ${item.status}`,
    `Acquisition Date  : ${item.purchaseDate.split('T')[0]}`,
    `Declared Value    : ${formatINR(item.price)}`,
    `Warranty Coverage : ${item.warrantyInfo?.status} (Expires: ${item.warrantyInfo?.endDate})`,
    ``,
    `MAINTENANCE & SERVICE LOG:`,
    ...(item.serviceHistory.length
      ? item.serviceHistory.map(s => `- ${s.date.split('T')[0]}: ${s.description} (${formatINR(s.cost)})`)
      : ['- None recorded']),
    ``,
    `AUDIT TRAIL:`,
    ...item.history.map(h => `- ${new Date(h.timestamp).toLocaleString()} | ${h.action}: ${h.details}`)
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ProofTrack_Certificate_${item.serialNumber}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// Initialize app
if (token && currentUser) showDashboard();
