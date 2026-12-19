/**
 * LEON STORE — Sistema de Inventario Visual y Ventas
 * Muestra las prendas disponibles directamente al frente de cada prenda,
 * permite subir logo desde galería y guarda fotos comprimidas en IndexedDB.
 */

const DB_NAME = 'LeonStoreDB';
const DB_VERSION = 2;
const STORE_GARMENTS = 'garments';
const STORE_MOVEMENTS = 'movements';
const STORE_SETTINGS = 'settings';

let db = null;
let garments = [];
let movements = [];
let alertsOnly = false;
let currentPhotoDataUrl = '';

// Referencias del DOM
const tableBody = document.getElementById('tableBody');
const mobileList = document.getElementById('mobileList');

const searchInput = document.getElementById('searchInput');
const categorySelect = document.getElementById('categorySelect');
const sizeSelect = document.getElementById('sizeSelect');
const sortSelect = document.getElementById('sortSelect');
const btnOnlyAlerts = document.getElementById('btnOnlyAlerts');

const garmentModal = document.getElementById('garmentModal');
const garmentForm = document.getElementById('garmentForm');
const movementModal = document.getElementById('movementModal');
const movementForm = document.getElementById('movementForm');
const kardexModal = document.getElementById('kardexModal');
const photoLightbox = document.getElementById('photoLightbox');

// Controles del Logo de la tienda
const btnBrandLogo = document.getElementById('btnBrandLogo');
const btnLogoTextTrigger = document.getElementById('btnLogoTextTrigger');
const logoFileInput = document.getElementById('logoFileInput');
const brandLogoImg = document.getElementById('brandLogoImg');
const brandInitials = document.getElementById('brandInitials');

// Controles de foto de prenda
const fPhoto = document.getElementById('fPhoto');
const btnSelectPhoto = document.getElementById('btnSelectPhoto');
const btnChangePhoto = document.getElementById('btnChangePhoto');
const btnRemovePhoto = document.getElementById('btnRemovePhoto');
const photoPreviewWrap = document.getElementById('photoPreviewWrap');
const photoPreviewImg = document.getElementById('photoPreviewImg');

/**
 * Inicializa IndexedDB con almacenes para prendas, movimientos y configuración (logo)
 */
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORE_GARMENTS)) {
        database.createObjectStore(STORE_GARMENTS, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(STORE_MOVEMENTS)) {
        database.createObjectStore(STORE_MOVEMENTS, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(STORE_SETTINGS)) {
        database.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = event => {
      db = event.target.result;
      resolve(db);
    };

    request.onerror = event => {
      console.error('Error abriendo IndexedDB:', event.target.error);
      reject(event.target.error);
    };
  });
}

function getAllFromStore(storeName) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve([]);
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function saveAllToStore(storeName, items) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    items.forEach(item => store.put(item));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getSetting(key) {
  return new Promise(resolve => {
    if (!db) return resolve(null);
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => resolve(null);
  });
}

function setSetting(key, value) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function persistAll() {
  try {
    await Promise.all([
      saveAllToStore(STORE_GARMENTS, garments),
      saveAllToStore(STORE_MOVEMENTS, movements)
    ]);
  } catch (err) {
    console.error('Error al guardar datos:', err);
    toast('Error al guardar los cambios en el dispositivo');
  }
}

/**
 * Comprime y redimensiona imágenes automáticamente (ideal para fotos de celular)
 */
function compressImageFile(file, maxWidth = 800, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const compressedDataUrl = canvas.toDataURL(outputType, quality);
        resolve(compressedDataUrl);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* =========================================================
   GESTIÓN DEL LOGO PERSONALIZADO DE LA TIENDA
   ========================================================= */
function applyBrandLogo(logoDataUrl) {
  if (logoDataUrl) {
    brandLogoImg.src = logoDataUrl;
    brandLogoImg.hidden = false;
    brandInitials.hidden = true;
    btnLogoTextTrigger.textContent = 'Cambiar logo';
  } else {
    brandLogoImg.src = '';
    brandLogoImg.hidden = true;
    brandInitials.hidden = false;
    btnLogoTextTrigger.textContent = '+ Subir logo';
  }
}

btnBrandLogo.addEventListener('click', () => logoFileInput.click());
btnLogoTextTrigger.addEventListener('click', () => logoFileInput.click());

logoFileInput.addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    toast('Selecciona una imagen válida para el logo');
    return;
  }

  try {
    const optimizedLogo = await compressImageFile(file, 320, 0.88);
    await setSetting('storeLogo', optimizedLogo);
    applyBrandLogo(optimizedLogo);
    toast('Logo de LEON STORE actualizado');
  } catch (err) {
    console.error('Error al guardar el logo:', err);
    toast('No se pudo cargar el logo');
  }
});

/* =========================================================
   GESTIÓN DE FOTOS DE PRENDAS
   ========================================================= */
function updatePhotoUI(dataUrl) {
  currentPhotoDataUrl = dataUrl || '';
  if (currentPhotoDataUrl) {
    photoPreviewImg.src = currentPhotoDataUrl;
    photoPreviewWrap.hidden = false;
    btnSelectPhoto.hidden = true;
  } else {
    photoPreviewImg.src = '';
    photoPreviewWrap.hidden = true;
    btnSelectPhoto.hidden = false;
  }
}

btnSelectPhoto.addEventListener('click', () => fPhoto.click());
btnChangePhoto.addEventListener('click', () => fPhoto.click());
btnRemovePhoto.addEventListener('click', () => {
  fPhoto.value = '';
  updatePhotoUI('');
});

fPhoto.addEventListener('change', async e => {
  const file = e.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    toast('Por favor selecciona una imagen válida');
    return;
  }

  try {
    toast('Procesando foto...');
    const optimized = await compressImageFile(file, 800, 0.78);
    updatePhotoUI(optimized);
  } catch (err) {
    console.error('Error al procesar imagen:', err);
    toast('No se pudo cargar la foto seleccionada');
  }
});

function formatCOP(amount) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}

function formatDateTime(ts) {
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(ts));
}

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg) {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function recordMovement({ garmentId, name, type, deltaQty, unitPrice, reason, payMethod = 'Efectivo', buyerName = '', paidAmount = null }) {
  const totalValue = type === 'SALE' ? Math.round(Math.abs(deltaQty) * (Number(unitPrice) || 0)) : 0;
  const finalPaid = type === 'SALE'
    ? (paidAmount !== null ? Math.round(Math.min(totalValue, Math.max(0, Number(paidAmount) || 0))) : totalValue)
    : 0;
  const remainingBalance = type === 'SALE' ? Math.max(0, totalValue - finalPaid) : 0;

  movements.unshift({
    id: 'mov-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    garmentId,
    name,
    type, // 'CREATE' | 'SALE' | 'RESTOCK' | 'ADJUST' | 'EDIT' | 'EXPENSE'
    deltaQty,
    unitPrice: Number(unitPrice) || 0,
    totalValue,
    paidAmount: finalPaid,
    remainingBalance,
    payMethod: type === 'SALE' ? payMethod : '',
    buyerName: type === 'SALE' ? String(buyerName || '').trim() : '',
    reason: (reason || '').trim(),
    at: Date.now()
  });
  if (movements.length > 300) {
    movements = movements.slice(0, 300);
  }
}

/**
 * Etiqueta de disponibilidad que aparece justo al frente del nombre de cada prenda
 */
function getGarmentTotalReceived(garment) {
  const gId = garment.id;
  const gMovs = movements.filter(m => m.garmentId === gId);
  const fromMovs = gMovs
    .filter(m => m.type === 'CREATE' || m.type === 'RESTOCK' || (m.type === 'ADJUST' && Number(m.deltaQty) > 0))
    .reduce((sum, m) => sum + Math.max(0, Number(m.deltaQty) || 0), 0);
  const soldQty = gMovs
    .filter(m => m.type === 'SALE')
    .reduce((sum, m) => sum + Math.abs(Number(m.deltaQty) || 0), 0);
  const baseline = Math.max(Number(garment.totalReceived || 0), Number(garment.stock || 0) + soldQty);
  return Math.max(fromMovs, baseline);
}

function getFrontAvailabilityBadge(g) {
  const n = Number(g.stock) || 0;
  const min = Number(g.minStock) || 0;
  if (n === 0) {
    return '<span class="front-avail-pill out">0 disponibles</span>';
  }
  const label = n === 1 ? '1 disponible' : `${n} disponibles`;
  const extraClass = n <= min ? ' low' : '';
  return `<span class="front-avail-pill${extraClass}">${label}</span>`;
}

function renderMetrics() {
  const totalUnits = garments.reduce((sum, g) => sum + Number(g.stock), 0);
  const remainingStockCost = garments.reduce((sum, g) => sum + Number(g.cost) * Number(g.stock), 0);
  const expenseMovs = movements.filter(m => m.type === 'EXPENSE');
  const totalExpenses = expenseMovs.reduce((sum, m) => sum + Number(m.totalValue || 0), 0);
  const saleMovs = movements.filter(m => m.type === 'SALE');
  const soldCost = saleMovs.reduce((sum, m) => {
    const g = garments.find(item => item.id === m.garmentId);
    const unitCost = g ? Number(g.cost || 0) : 0;
    return sum + Math.abs(Number(m.deltaQty || 0)) * unitCost;
  }, 0);
  // Capital en costo: inversión acumulada (stock actual + costo de lo vendido), solo baja con EGRESOS
  const investedBase = remainingStockCost + soldCost;
  const totalCost = Math.max(0, investedBase - totalExpenses);
  const remainingStockRetail = garments.reduce((sum, g) => sum + Number(g.price) * Number(g.stock), 0);
  const soldRetail = saleMovs.reduce((sum, m) => {
    const total = Math.round(Number(m.totalValue || 0));
    if (total > 0) return sum + total;
    const g = garments.find(item => item.id === m.garmentId);
    const unitPrice = Number(m.unitPrice || (g ? g.price : 0) || 0);
    return sum + Math.abs(Number(m.deltaQty || 0)) * unitPrice;
  }, 0);
  // Total que se tendrá al vender todos los productos (lo ya vendido + el valor de venta del stock restante)
  const totalRetail = remainingStockRetail + soldRetail;
  const margin = totalRetail - remainingStockCost;

  const lowCount = garments.filter(g => g.stock > 0 && g.stock <= g.minStock).length;
  const outCount = garments.filter(g => g.stock === 0).length;

  const soldUnits = saleMovs.reduce((sum, m) => sum + Math.abs(Number(m.deltaQty)), 0);
  const soldRevenue = saleMovs.reduce((sum, m) => sum + Number(m.totalValue || 0), 0);
  const collectedRevenue = saleMovs.reduce((sum, m) => {
    const total = Math.round(Number(m.totalValue || 0));
    const rawPaid = m.paidAmount !== undefined && m.paidAmount !== null ? Number(m.paidAmount) : total;
    const paid = Math.round(Math.min(total, Math.max(0, rawPaid)));
    return sum + paid;
  }, 0);
  const netProfit = collectedRevenue - totalExpenses;

  const creditMovs = saleMovs.filter(m => Number(m.remainingBalance || 0) > 0);
  const totalPending = creditMovs.reduce((sum, m) => sum + Number(m.remainingBalance || 0), 0);

  document.getElementById('mUnits').textContent = totalUnits.toLocaleString('es-CO');
  document.getElementById('mRefs').textContent = `${garments.length} ${garments.length === 1 ? 'referencia activa' : 'referencias activas'}`;
  document.getElementById('mCost').textContent = formatCOP(totalCost);
  const mCostCard = document.getElementById('mCost')?.closest('.metric-card');
  const mCostHint = mCostCard?.querySelector('.metric-hint');
  if (mCostHint) {
    mCostHint.textContent = `Stock actual: ${formatCOP(remainingStockCost)} · Egresos: -${formatCOP(totalExpenses)}`;
  }
  document.getElementById('mRetail').textContent = formatCOP(totalRetail);
  document.getElementById('mMargin').textContent = `Stock por vender: ${formatCOP(remainingStockRetail)} · Margen est.: ${formatCOP(margin)}`;
  document.getElementById('mSoldRevenue').textContent = formatCOP(collectedRevenue);
  document.getElementById('mSoldUnits').textContent = `${soldUnits} ${soldUnits === 1 ? 'prenda vendida' : 'prendas vendidas'} · Facturado: ${formatCOP(soldRevenue)}`;

  const mExpensesEl = document.getElementById('mExpenses');
  const mExpensesDetailEl = document.getElementById('mExpensesDetail');
  const mNetProfitEl = document.getElementById('mNetProfit');
  if (mExpensesEl) mExpensesEl.textContent = formatCOP(totalExpenses);
  if (mExpensesDetailEl) mExpensesDetailEl.textContent = `${expenseMovs.length} ${expenseMovs.length === 1 ? 'compra / gasto' : 'compras / gastos'}`;
  if (mNetProfitEl) mNetProfitEl.textContent = formatCOP(netProfit);

  const mPendingEl = document.getElementById('mPendingBalance');
  const mPendingDetailEl = document.getElementById('mPendingDetail');
  const creditCountEl = document.getElementById('creditCount');
  if (mPendingEl) mPendingEl.textContent = formatCOP(totalPending);
  if (mPendingDetailEl) mPendingDetailEl.textContent = `${creditMovs.length} ${creditMovs.length === 1 ? 'venta con saldo pendiente' : 'ventas con saldo pendiente'}`;
  if (creditCountEl) creditCountEl.textContent = creditMovs.length;
  document.getElementById('mAlerts').textContent = lowCount + outCount;
  document.getElementById('mAlertsDetail').textContent = `${lowCount} bajas · 0 agotadas`.replace('0 agotadas', `${outCount} agotadas`);
  document.getElementById('movCount').textContent = movements.length;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todaySales = saleMovs.filter(m => Number(m.at) >= todayStart.getTime());
  const todayRevenue = todaySales.reduce((sum, m) => {
    const total = Number(m.totalValue || 0);
    const paid = m.paidAmount !== undefined ? Number(m.paidAmount) : total;
    return sum + Math.min(total, Math.max(0, paid));
  }, 0);
  const todayCash = todaySales
    .filter(m => (m.payMethod || 'Efectivo') === 'Efectivo')
    .reduce((sum, m) => {
      const total = Number(m.totalValue || 0);
      const paid = m.paidAmount !== undefined ? Number(m.paidAmount) : total;
      return sum + Math.min(total, Math.max(0, paid));
    }, 0);
  const todayDigital = todayRevenue - todayCash;

  const mTodayRev = document.getElementById('mTodayRevenue');
  const mTodayDet = document.getElementById('mTodayDetail');
  if (mTodayRev && mTodayDet) {
    mTodayRev.textContent = formatCOP(todayRevenue);
    mTodayDet.textContent = `${todaySales.length} ventas · Efectivo ${formatCOP(todayCash)} · Digital ${formatCOP(todayDigital)}`;
  }
}

function getStockBadge(g) {
  if (Number(g.stock) === 0) {
    return '<span class="badge b-out">Agotado</span>';
  }
  if (Number(g.stock) <= Number(g.minStock)) {
    return '<span class="badge b-low">Stock bajo</span>';
  }
  return '<span class="badge b-ok">Disponible</span>';
}

function getVisibleGarments() {
  const q = searchInput.value.trim().toLowerCase();
  const cat = categorySelect.value;
  const sz = sizeSelect.value;
  const sort = sortSelect.value;

  const filtered = garments.filter(g => {
    const matchQuery =
      !q ||
      g.name.toLowerCase().includes(q) ||
      (g.brand || '').toLowerCase().includes(q) ||
      g.color.toLowerCase().includes(q) ||
      (g.notes || '').toLowerCase().includes(q);

    const matchCat = cat === 'ALL' || g.category === cat;
    const matchSize = sz === 'ALL' || String(g.size).toUpperCase() === sz.toUpperCase();
    const matchAlert = !alertsOnly || Number(g.stock) <= Number(g.minStock);

    return matchQuery && matchCat && matchSize && matchAlert;
  });

  filtered.sort((a, b) => {
    switch (sort) {
      case 'stock-asc': return a.stock - b.stock;
      case 'stock-desc': return b.stock - a.stock;
      case 'price-desc': return b.price - a.price;
      case 'name-asc': return a.name.localeCompare(b.name, 'es');
      default: return (b.updatedAt || 0) - (a.updatedAt || 0);
    }
  });

  return filtered;
}

window.openPhotoLightbox = function(id) {
  const g = garments.find(item => item.id === id);
  if (!g || !g.photo) return;
  const n = Number(g.stock) || 0;
  const availTxt = n === 1 ? '1 disponible' : `${n} disponibles`;
  document.getElementById('lightboxImg').src = g.photo;
  document.getElementById('lightboxCaption').textContent = `${g.name} (${availTxt}) — Talla ${g.size} (${g.color}) · ${formatCOP(g.price)}`;
  photoLightbox.classList.add('open');
};

function closeLightbox() {
  photoLightbox.classList.remove('open');
}

function render() {
  renderMetrics();
  const list = getVisibleGarments();

  if (list.length === 0) {
    const emptyMsg = garments.length === 0
      ? `<div class="empty-box">
           <p style="font-weight:600; color:var(--ink); margin-bottom:6px;">Aún no has registrado prendas en LEON STORE</p>
           <p style="font-size:0.84rem;">Toca "+ Registrar Prenda" arriba para agregar tu primera prenda.</p>
         </div>`
      : `<div class="empty-box">
           <p style="font-weight:600; color:var(--ink); margin-bottom:6px;">Sin coincidencias con los filtros actuales</p>
           <p style="font-size:0.84rem;">Cambia el término de búsqueda o restablece los filtros.</p>
         </div>`;

    tableBody.innerHTML = `<tr><td colspan="9">${emptyMsg}</td></tr>`;
    mobileList.innerHTML = emptyMsg;
    return;
  }

  tableBody.innerHTML = list.map(g => {
    const unitGain = Number(g.price) - Number(g.cost);
    const stockNum = Number(g.stock) || 0;
    const thumbHtml = g.photo
      ? `<img src="${g.photo}" alt="${escapeText(g.name)}" class="garment-thumb" onclick="openPhotoLightbox('${g.id}')" title="Clic para ampliar foto" />`
      : `<div class="garment-thumb-placeholder" title="Sin foto">👕</div>`;

    return `
      <tr>
        <td>${thumbHtml}</td>
        <td>
          <div class="garment-name-row">
            <span class="item-title">${escapeText(g.name)}</span>
            ${getFrontAvailabilityBadge(g)}
          </div>
          <span class="item-sub">${escapeText(g.brand || 'LEON STORE')}${g.notes ? ' · ' + escapeText(g.notes) : ''}</span>
        </td>
        <td>${escapeText(g.category)}</td>
        <td>
          <span class="size-tag">${escapeText(g.size)}</span>
          <span>${escapeText(g.color)}</span>
        </td>
        <td class="money">${formatCOP(g.cost)}</td>
        <td class="money">
          ${formatCOP(g.price)}
          <span class="gain-line">${unitGain >= 0 ? '+' : ''}${formatCOP(unitGain)} / u.</span>
        </td>
        <td>
          <div class="stock-box">
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', -1)" title="Restar 1 prenda">−</button>
            <span class="qty-num">${stockNum}</span>
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', 1)" title="Sumar 1 prenda">+</button>
          </div>
          <span class="item-sub" style="display:block; margin-top:4px;">Histórico: ${getGarmentTotalReceived(g)} u.</span>
        </td>
        <td>${getStockBadge(g)}</td>
        <td class="align-right">
          <div class="action-group">
            <button type="button" class="mini-btn sell" onclick="openMovementModal('${g.id}', 'SALE')">Venta / Entrada</button>
            <button type="button" class="mini-btn" title="Quitar 1 unidad del stock y del histórico si la registraste por error" onclick="undoMistakeEntry('${g.id}')">Quitar error (-1)</button>
            <button type="button" class="mini-btn del" title="Eliminar la última venta registrada de esta prenda y devolver stock" onclick="undoLastSaleForGarment('${g.id}')">Eliminar venta</button>
            <button type="button" class="mini-btn" onclick="openEditGarment('${g.id}')">Editar</button>
            <button type="button" class="mini-btn del" onclick="removeGarment('${g.id}')">Borrar</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  mobileList.innerHTML = list.map(g => {
    const unitGain = Number(g.price) - Number(g.cost);
    const stockNum = Number(g.stock) || 0;
    const mobileThumb = g.photo
      ? `<img src="${g.photo}" alt="${escapeText(g.name)}" class="m-thumb" onclick="openPhotoLightbox('${g.id}')" />`
      : `<div class="m-thumb-placeholder">👕</div>`;

    return `
      <article class="m-item">
        <div class="m-top">
          <div class="m-top-left">
            ${mobileThumb}
            <div>
              <div class="garment-name-row">
                <h3 style="font-size:0.98rem;">${escapeText(g.name)}</h3>
                ${getFrontAvailabilityBadge(g)}
              </div>
              <p style="font-size:0.78rem; color:var(--ink-dim); margin-top:2px;">${escapeText(g.brand || 'LEON STORE')} · ${escapeText(g.category)}</p>
            </div>
          </div>
          ${getStockBadge(g)}
        </div>

        <div class="m-meta">
          <div><span>Talla / Color</span><strong>${escapeText(g.size)}</strong> · ${escapeText(g.color)}</div>
          <div><span>Venta</span><strong style="color:var(--cyan);">${formatCOP(g.price)}</strong></div>
          <div><span>Costo</span>${formatCOP(g.cost)}</div>
          <div><span>Margen / u.</span><span style="color:var(--green);">${unitGain >= 0 ? '+' : ''}${formatCOP(unitGain)}</span></div>
        </div>

        <div class="m-foot">
          <div class="stock-box">
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', -1)">−</button>
            <span class="qty-num">${stockNum}</span>
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', 1)">+</button>
            <span class="item-sub" style="margin-left:6px;">Hist.: ${getGarmentTotalReceived(g)} u.</span>
          </div>
          <div class="action-group">
            <button type="button" class="mini-btn sell" onclick="openMovementModal('${g.id}', 'SALE')">Venta / Entrada</button>
            <button type="button" class="mini-btn" onclick="undoMistakeEntry('${g.id}')">Quitar error (-1)</button>
            <button type="button" class="mini-btn del" onclick="undoLastSaleForGarment('${g.id}')">Eliminar venta</button>
            <button type="button" class="mini-btn" onclick="openEditGarment('${g.id}')">Editar</button>
            <button type="button" class="mini-btn del" onclick="removeGarment('${g.id}')">Borrar</button>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

// Ajuste rápido -1 / +1
window.quickStep = async function(id, delta) {
  const g = garments.find(item => item.id === id);
  if (!g) return;

  if (delta < 0 && g.stock <= 0) {
    toast(`"${g.name}" ya está agotado`);
    return;
  }

  g.stock = Math.max(0, Number(g.stock) + delta);
  if (delta > 0) {
    g.totalReceived = getGarmentTotalReceived(g) + delta;
  }
  g.updatedAt = Date.now();

  recordMovement({
    garmentId: g.id,
    name: g.name,
    type: delta < 0 ? 'SALE' : 'RESTOCK',
    deltaQty: delta,
    unitPrice: g.price,
    reason: delta < 0 ? 'Salida rápida (-1)' : 'Entrada rápida (+1)'
  });

  await persistAll();
  render();
};

// Modal de prenda (crear / editar)
function openNewGarment() {
  garmentForm.reset();
  updatePhotoUI('');
  document.getElementById('editId').value = '';
  document.getElementById('fMinStock').value = '5';
  document.getElementById('fStock').value = '1';
  document.getElementById('garmentModalTitle').textContent = 'Registrar Prenda — LEON STORE';
  garmentModal.classList.add('open');
}

window.openEditGarment = function(id) {
  const g = garments.find(item => item.id === id);
  if (!g) return;

  document.getElementById('editId').value = g.id;
  document.getElementById('fName').value = g.name;
  document.getElementById('fBrand').value = g.brand || '';
  document.getElementById('fCategory').value = g.category;
  document.getElementById('fSize').value = g.size;
  document.getElementById('fColor').value = g.color;
  document.getElementById('fMinStock').value = g.minStock ?? 5;
  document.getElementById('fStock').value = g.stock;
  document.getElementById('fCost').value = g.cost;
  document.getElementById('fPrice').value = g.price;
  document.getElementById('fNotes').value = g.notes || '';
  updatePhotoUI(g.photo || '');

  document.getElementById('garmentModalTitle').textContent = `Editar: ${g.name}`;
  garmentModal.classList.add('open');
};

function closeGarmentModal() {
  garmentModal.classList.remove('open');
}

let isSavingGarment = false;
garmentForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (isSavingGarment) return;
  isSavingGarment = true;
  const submitBtn = garmentForm.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
  try {
  const editId = document.getElementById('editId').value;

  const nextData = {
    id: editId || 'g-' + Date.now(),
    photo: currentPhotoDataUrl,
    name: document.getElementById('fName').value.trim(),
    brand: document.getElementById('fBrand').value.trim(),
    category: document.getElementById('fCategory').value,
    size: document.getElementById('fSize').value.trim(),
    color: document.getElementById('fColor').value.trim(),
    minStock: Math.max(0, parseInt(document.getElementById('fMinStock').value, 10) || 0),
    stock: Math.max(0, parseInt(document.getElementById('fStock').value, 10) || 0),
    cost: Math.max(0, parseFloat(document.getElementById('fCost').value) || 0),
    price: Math.max(0, parseFloat(document.getElementById('fPrice').value) || 0),
    notes: document.getElementById('fNotes').value.trim(),
    updatedAt: Date.now()
  };

  if (editId) {
    const prev = garments.find(g => g.id === editId);
    const stockDiff = prev ? nextData.stock - Number(prev.stock) : 0;
    const prevHist = prev ? getGarmentTotalReceived(prev) : nextData.stock;
    nextData.totalReceived = stockDiff > 0 ? prevHist + stockDiff : prevHist;
    garments = garments.map(g => (g.id === editId ? nextData : g));
    recordMovement({
      garmentId: nextData.id,
      name: nextData.name,
      type: 'EDIT',
      deltaQty: stockDiff,
      unitPrice: nextData.price,
      reason: stockDiff !== 0 ? `Edición con cambio de stock (${stockDiff > 0 ? '+' : ''}${stockDiff})` : 'Actualización de prenda'
    });
    toast(`Prenda "${nextData.name}" actualizada`);
  } else {
    nextData.totalReceived = nextData.stock;
    garments.unshift(nextData);
    recordMovement({
      garmentId: nextData.id,
      name: nextData.name,
      type: 'CREATE',
      deltaQty: nextData.stock,
      unitPrice: nextData.price,
      reason: 'Alta inicial en inventario'
    });
    toast(`Prenda "${nextData.name}" registrada`);
  }

  await persistAll();
  render();
  closeGarmentModal();
  } finally {
    isSavingGarment = false;
    if (submitBtn) submitBtn.disabled = false;
  }
});

window.removeGarment = async function(id) {
  const g = garments.find(item => item.id === id);
  if (!g) return;
  if (!confirm(`¿Eliminar "${g.name}" del inventario?`)) return;

  garments = garments.filter(item => item.id !== id);
  await persistAll();
  render();
  toast(`"${g.name}" eliminado`);
};

// Modal de movimiento detallado (Venta / Entrada / Ajuste)
window.openMovementModal = function(id, defaultType = 'SALE') {
  const g = garments.find(item => item.id === id);
  if (!g) return;

  const n = Number(g.stock) || 0;
  const availTxt = n === 1 ? '1 disponible' : `${n} disponibles`;

  movementForm.reset();
  document.getElementById('movGarmentId').value = g.id;
  document.getElementById('movType').value = defaultType;
  document.getElementById('movQty').value = '1';
  document.getElementById('movGarmentSummary').innerHTML =
    `<strong>${escapeText(g.name)}</strong> (${availTxt}) · Talla ${escapeText(g.size)} · Venta: <strong>${formatCOP(g.price)}</strong>`;

  document.getElementById('movPayMethod').value = 'Efectivo';
  document.getElementById('movCashReceived').value = '';
  document.getElementById('movChangePreview').textContent = '';
  const abonoInput = document.getElementById('movAbonoAmount');
  if (abonoInput) abonoInput.value = '';
  const pendingPrev = document.getElementById('movPendingPreview');
  if (pendingPrev) pendingPrev.textContent = '';
  document.getElementById('movBuyer').value = '';
  refreshBuyerSuggestions();

  movementModal.classList.add('open');
  updateSaleCalculator();
  document.getElementById('movQty').focus();
};

function updateSaleCalculator() {
  const id = document.getElementById('movGarmentId').value;
  const type = document.getElementById('movType').value;
  const qty = Math.max(1, parseInt(document.getElementById('movQty').value, 10) || 1);
  const g = garments.find(item => item.id === id);

  const payMethodWrap = document.getElementById('payMethodWrap');
  const saleTotalWrap = document.getElementById('saleTotalWrap');
  const cashCalcWrap = document.getElementById('cashCalcWrap');
  const buyerNameWrap = document.getElementById('buyerNameWrap');
  const payVal = document.getElementById('movPayMethod').value;
  const isSale = type === 'SALE';
  const isCash = payVal === 'Efectivo';
  const isAbono = payVal === 'Abono';
  const abonoWrap = document.getElementById('abonoWrap');

  payMethodWrap.hidden = !isSale;
  payMethodWrap.style.display = isSale ? '' : 'none';

  saleTotalWrap.hidden = !isSale;
  saleTotalWrap.style.display = isSale ? '' : 'none';

  cashCalcWrap.hidden = !(isSale && isCash);
  cashCalcWrap.style.display = (isSale && isCash) ? '' : 'none';

  if (abonoWrap) {
    abonoWrap.hidden = !(isSale && isAbono);
    abonoWrap.style.display = (isSale && isAbono) ? '' : 'none';
  }

  if (buyerNameWrap) {
    buyerNameWrap.hidden = !isSale;
    buyerNameWrap.style.display = isSale ? '' : 'none';
  }

  if (!isSale || !g) return;

  const total = qty * Number(g.price || 0);
  document.getElementById('movSaleTotal').textContent = formatCOP(total);

  if (isAbono) {
    const abono = Math.max(0, Number(document.getElementById('movAbonoAmount').value) || 0);
    const pending = Math.max(0, total - abono);
    const pendingPrev = document.getElementById('movPendingPreview');
    if (pendingPrev) {
      if (abono <= 0) {
        pendingPrev.style.color = 'var(--amber)';
        pendingPrev.textContent = `Saldo pendiente: ${formatCOP(total)}`;
      } else if (pending === 0) {
        pendingPrev.style.color = 'var(--green)';
        pendingPrev.textContent = '¡Pago completo! No queda saldo pendiente.';
      } else {
        pendingPrev.style.color = 'var(--amber)';
        pendingPrev.textContent = `Saldo pendiente: ${formatCOP(pending)}`;
      }
    }
    return;
  }

  const received = Number(document.getElementById('movCashReceived').value) || 0;
  const preview = document.getElementById('movChangePreview');

  if (received <= 0) {
    preview.textContent = '';
    return;
  }

  const diff = received - total;
  if (diff >= 0) {
    preview.style.color = 'var(--green)';
    preview.textContent = `Devuelta al cliente: ${formatCOP(diff)}`;
  } else {
    preview.style.color = 'var(--amber)';
    preview.textContent = `Faltan ${formatCOP(Math.abs(diff))} por cubrir`;
  }
}

document.getElementById('movType').addEventListener('change', updateSaleCalculator);
document.getElementById('movQty').addEventListener('input', updateSaleCalculator);
document.getElementById('movPayMethod').addEventListener('change', updateSaleCalculator);
document.getElementById('movCashReceived').addEventListener('input', updateSaleCalculator);
const movAbonoEl = document.getElementById('movAbonoAmount');
if (movAbonoEl) movAbonoEl.addEventListener('input', updateSaleCalculator);

document.querySelectorAll('.quick-cash-row button').forEach(btn => {
  btn.addEventListener('click', () => {
    const id = document.getElementById('movGarmentId').value;
    const qty = Math.max(1, parseInt(document.getElementById('movQty').value, 10) || 1);
    const g = garments.find(item => item.id === id);
    const total = g ? qty * Number(g.price || 0) : 0;
    document.getElementById('movCashReceived').value =
      btn.dataset.cash === 'exact' ? total : Number(btn.dataset.cash);
    updateSaleCalculator();
  });
});

function closeMovementModal() {
  movementModal.classList.remove('open');
}

movementForm.addEventListener('submit', async e => {
  e.preventDefault();
  const id = document.getElementById('movGarmentId').value;
  const type = document.getElementById('movType').value;
  const qty = Math.max(1, parseInt(document.getElementById('movQty').value, 10) || 1);
  const reason = document.getElementById('movReason').value.trim();

  const g = garments.find(item => item.id === id);
  if (!g) return;

  let delta = 0;
  if (type === 'SALE') {
    if (qty > g.stock) {
      alert(`Solo hay ${g.stock} prendas disponibles de "${g.name}".`);
      return;
    }
    delta = -qty;
    g.stock = Math.max(0, Number(g.stock) + delta);
  } else if (type === 'RESTOCK') {
    delta = qty;
    g.totalReceived = getGarmentTotalReceived(g) + qty;
    g.stock = Math.max(0, Number(g.stock) + delta);
  } else {
    const newStock = Math.max(0, parseInt(document.getElementById('movQty').value, 10) || 0);
    delta = newStock - Number(g.stock);
    if (delta > 0) {
      g.totalReceived = getGarmentTotalReceived(g) + delta;
    }
    g.stock = newStock;
  }
  g.updatedAt = Date.now();

  const selectedPayMethod = document.getElementById('movPayMethod').value;
  const abonoVal = selectedPayMethod === 'Abono'
    ? Math.max(0, Number(document.getElementById('movAbonoAmount').value) || 0)
    : null;

  recordMovement({
    garmentId: g.id,
    name: g.name,
    type,
    deltaQty: delta,
    unitPrice: g.price,
    payMethod: selectedPayMethod,
    buyerName: document.getElementById('movBuyer').value.trim(),
    reason,
    paidAmount: abonoVal
  });

  await persistAll();
  render();
  closeMovementModal();
  toast(type === 'SALE' ? `Venta de ${qty} u. registrada (${g.name})` : `Stock actualizado (${g.name})`);
});

window.deleteMovement = async function(movId) {
  const m = movements.find(item => item.id === movId);
  if (!m) return;

  const esVenta = m.type === 'SALE';
  const msg = esVenta
    ? `¿Eliminar esta venta de ${Math.abs(Number(m.deltaQty) || 0)} u. de "${m.name}" y devolver esas unidades al stock?`
    : `¿Eliminar este movimiento de "${m.name}" del historial?`;

  if (!confirm(msg)) return;

  if (esVenta && m.garmentId) {
    const g = garments.find(item => item.id === m.garmentId);
    if (g) {
      const unitsToRestore = Math.abs(Number(m.deltaQty) || 0);
      g.stock = Number(g.stock || 0) + unitsToRestore;
      g.updatedAt = Date.now();
    }
  }

  movements = movements.filter(item => item.id !== movId);
  await persistAll();
  render();
  if (kardexModal.classList.contains('open')) openKardex();
  toast(esVenta ? `Venta eliminada y stock restaurado (${m.name})` : 'Movimiento eliminado');
};

window.undoMistakeEntry = async function(garmentId) {
  const g = garments.find(item => item.id === garmentId);
  if (!g) return;
  const currentStock = Number(g.stock) || 0;
  const currentHist = getGarmentTotalReceived(g);
  if (currentStock <= 0 && currentHist <= 0) {
    toast(`"${g.name}" ya está en 0`);
    return;
  }
  if (!confirm(`¿Eliminar 1 unidad registrada por error de "${g.name}"? Se restará 1 del stock y del histórico.`)) return;

  g.stock = Math.max(0, currentStock - 1);
  g.totalReceived = Math.max(g.stock, currentHist - 1);
  g.updatedAt = Date.now();

  // Si el último movimiento fue una entrada/alta/ajuste positivo, lo marcamos o registramos corrección
  const lastEntryIdx = movements.findIndex(m =>
    m.garmentId === garmentId &&
    (m.type === 'RESTOCK' || m.type === 'CREATE' || (m.type === 'ADJUST' && Number(m.deltaQty) > 0))
  );
  if (lastEntryIdx !== -1) {
    const m = movements[lastEntryIdx];
    const qty = Number(m.deltaQty) || 0;
    if (qty > 1) {
      m.deltaQty = qty - 1;
      m.reason = (m.reason ? m.reason + ' · ' : '') + 'Corrección (-1)';
    } else {
      movements.splice(lastEntryIdx, 1);
    }
  } else {
    recordMovement({
      garmentId: g.id,
      name: g.name,
      type: 'ADJUST',
      deltaQty: -1,
      unitPrice: g.price,
      reason: 'Corrección por registro equivocado (-1)'
    });
  }

  await persistAll();
  render();
  toast(`Se eliminó 1 unidad registrada de "${g.name}"`);
};

window.undoLastSaleForGarment = async function(garmentId) {
  const lastSale = movements.find(item => item.garmentId === garmentId && item.type === 'SALE');
  if (!lastSale) {
    toast('No hay ventas registradas para esta prenda');
    return;
  }
  await window.deleteMovement(lastSale.id);
};

// Modal Kardex / Historial
function openKardex() {
  const listEl = document.getElementById('kardexList');
  if (movements.length === 0) {
    listEl.innerHTML = `<div class="empty-box"><p>No hay movimientos registrados todavía.</p></div>`;
  } else {
    const labels = {
      CREATE: 'Alta',
      SALE: 'Venta',
      EXPENSE: 'Egreso',
      RESTOCK: 'Entrada',
      ADJUST: 'Ajuste',
      EDIT: 'Edición'
    };
    listEl.innerHTML = movements.map(m => {
      const isExpense = m.type === 'EXPENSE';
      const sign = m.deltaQty > 0 ? `+${m.deltaQty}` : `${m.deltaQty}`;
      const pendingBal = Number(m.remainingBalance || 0);
      const pendingBadge = (m.type === 'SALE' && pendingBal > 0)
        ? ` <span style="color:var(--amber); font-weight:700;">(Debe: ${formatCOP(pendingBal)})</span>`
        : '';
      const totalTag = isExpense
        ? `<strong>- ${formatCOP(m.totalValue || 0)}</strong>`
        : (m.type === 'SALE' && m.totalValue > 0 ? ` · <strong>${formatCOP(m.totalValue)}</strong>${pendingBadge}` : '');
      const delTitle = m.type === 'SALE' ? 'Eliminar venta y devolver stock' : 'Eliminar movimiento';
      const qtyHtml = isExpense ? `<span class="qty-pill" style="color:var(--red);">Egreso</span>` : `<span class="qty-pill">${sign} u.</span>`;
      const valColor = isExpense ? 'var(--red)' : 'var(--green)';
      return `
        <div class="kardex-row">
          <div>
            <strong>[${escapeText(labels[m.type] || m.type)}] ${escapeText(m.name)}</strong>
            <small>${formatDateTime(m.at)}${m.payMethod && isExpense ? ' · ' + escapeText(m.payMethod) : ''}${m.buyerName ? ' · <strong>Comprador: ' + escapeText(m.buyerName) + '</strong>' : ''}${m.reason ? ' · ' + escapeText(m.reason) : ''}</small>
          </div>
          <div style="text-align:right; white-space:nowrap;">
            ${qtyHtml}
            <div style="font-size:0.78rem; color:${valColor}; margin-top:3px;">${totalTag}</div>
            <div class="kardex-actions">
              ${m.type === 'SALE' ? `<button type="button" class="mini-btn" style="padding:4px 8px; font-size:0.74rem;" onclick="openReceiptModal('${escapeText(m.id)}')">Recibo</button>` : ''}
              <button type="button" class="kardex-del-btn" title="${delTitle}" onclick="deleteMovement('${escapeText(m.id)}')">Eliminar</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }
  kardexModal.classList.add('open');
}

function closeKardex() {
  kardexModal.classList.remove('open');
}

document.getElementById('btnClearHistory').addEventListener('click', async () => {
  if (!movements.length) return;
  if (!confirm('¿Borrar todo el historial de movimientos? El stock actual de las prendas no cambiará.')) return;
  movements = [];
  await persistAll();
  renderMetrics();
  openKardex();
  toast('Historial limpiado');
});

// Listeners generales
document.getElementById('btnNewGarment').addEventListener('click', openNewGarment);
document.getElementById('closeGarmentModal').addEventListener('click', closeGarmentModal);
document.getElementById('cancelGarmentModal').addEventListener('click', closeGarmentModal);

document.getElementById('closeMovementModal').addEventListener('click', closeMovementModal);
document.getElementById('cancelMovementModal').addEventListener('click', closeMovementModal);

document.getElementById('btnKardex').addEventListener('click', openKardex);
document.getElementById('closeKardexModal').addEventListener('click', closeKardex);
document.getElementById('closeLightbox').addEventListener('click', closeLightbox);

[garmentModal, movementModal, kardexModal, photoLightbox].forEach(backdrop => {
  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeGarmentModal();
    closeMovementModal();
    closeKardex();
    closeLightbox();
    closeExpenseModal();
    closeCreditsModal();
    closeReceiptModal();
  }
});

[searchInput, categorySelect, sizeSelect, sortSelect].forEach(ctrl => {
  ctrl.addEventListener('input', render);
  ctrl.addEventListener('change', render);
});

btnOnlyAlerts.addEventListener('click', () => {
  alertsOnly = !alertsOnly;
  btnOnlyAlerts.classList.toggle('active', alertsOnly);
  render();
});

// Arranque inicial cargando logo, prendas e historial guardados
(async function boot() {
  try {
    await initDB();
    const savedLogo = await getSetting('storeLogo');
    applyBrandLogo(savedLogo);

    garments = await getAllFromStore(STORE_GARMENTS);
    movements = (await getAllFromStore(STORE_MOVEMENTS)).map(m => {
      if (m.type === 'SALE') {
        const total = Math.round(Number(m.totalValue || 0));
        const pending = Math.round(Number(m.remainingBalance || 0));
        const paid = m.paidAmount !== undefined && m.paidAmount !== null
          ? Math.round(Math.min(total, Math.max(0, Number(m.paidAmount))))
          : Math.max(0, total - pending);
        return {
          ...m,
          totalValue: total,
          paidAmount: paid,
          remainingBalance: Math.max(0, total - paid)
        };
      }
      return m;
    });
    garments.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    movements.sort((a, b) => (b.at || 0) - (a.at || 0));
  } catch (err) {
    console.error('Fallo al iniciar almacenamiento:', err);
  }
  render();
})();

(() => {
  const USUARIO_VALIDO = "ferney";
  const CONTRASENA_VALIDA = "ferney";
  const CLAVE_SESION = "ls_sesion_iniciada";

  const overlay = document.getElementById("ls-login-overlay");
  const form = document.getElementById("ls-login-form");
  const userInput = document.getElementById("ls-login-user");
  const passInput = document.getElementById("ls-login-pass");
  const errorMsg = document.getElementById("ls-login-error");

  if (!overlay || !form || !userInput || !passInput || !errorMsg) return;

  if (sessionStorage.getItem(CLAVE_SESION) === "1") {
    overlay.hidden = true;
    return;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const usuario = userInput.value.trim();
    const contrasena = passInput.value;

    if (usuario === USUARIO_VALIDO && contrasena === CONTRASENA_VALIDA) {
      sessionStorage.setItem(CLAVE_SESION, "1");
      errorMsg.hidden = true;
      overlay.hidden = true;
      return;
    }

    errorMsg.hidden = false;
    passInput.value = "";
    passInput.focus();
  });
})();


/* =========================================================
   EXPORTAR E IMPORTAR COPIA DE SEGURIDAD (.json)
   ========================================================= */
const btnExportBackup = document.getElementById('btnExportBackup');
const btnImportBackup = document.getElementById('btnImportBackup');
const importBackupInput = document.getElementById('importBackupInput');

if (btnExportBackup) {
  btnExportBackup.addEventListener('click', async () => {
    try {
      const storeLogo = await getSetting('storeLogo');
      const payload = {
        app: 'LEON STORE',
        version: 1,
        exportedAt: new Date().toISOString(),
        storeLogo: storeLogo || null,
        garments,
        movements
      };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `leon-store-respaldo-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Respaldo descargado correctamente');
    } catch (err) {
      console.error('Error al exportar respaldo:', err);
      toast('No se pudo exportar el respaldo');
    }
  });
}

if (btnImportBackup && importBackupInput) {
  btnImportBackup.addEventListener('click', () => importBackupInput.click());

  importBackupInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data.garments) || !Array.isArray(data.movements)) {
        toast('El archivo no es un respaldo válido de LEON STORE');
        return;
      }

      const confirmMsg = `¿Cargar respaldo con ${data.garments.length} prendas y ${data.movements.length} movimientos? Esto reemplazará los datos actuales en este dispositivo.`;
      if (!confirm(confirmMsg)) return;

      garments = data.garments;
      movements = data.movements;
      garments.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      movements.sort((a, b) => (b.at || 0) - (a.at || 0));

      await persistAll();
      if (typeof data.storeLogo === 'string' && data.storeLogo) {
        await setSetting('storeLogo', data.storeLogo);
        applyBrandLogo(data.storeLogo);
      }

      render();
      toast('Respaldo importado correctamente');
    } catch (err) {
      console.error('Error al importar respaldo:', err);
      toast('No se pudo leer el archivo de respaldo');
    }
  });
}


/* =========================================================
   SUGERENCIAS DE COMPRADORES FRECUENTES
   ========================================================= */
function refreshBuyerSuggestions() {
  const datalist = document.getElementById('buyerSuggestions');
  if (!datalist) return;
  const uniqueBuyers = [];
  const seen = new Set();
  movements.forEach(m => {
    if (m.type === 'SALE' && m.buyerName) {
      const normalized = m.buyerName.trim();
      const key = normalized.toLowerCase();
      if (normalized && !seen.has(key)) {
        seen.add(key);
        uniqueBuyers.push(normalized);
      }
    }
  });
  datalist.innerHTML = uniqueBuyers
    .map(name => `<option value="${escapeText(name)}"></option>`)
    .join('');
}


/* =========================================================
   REGISTRO DE EGRESOS / COMPRAS DEL LOCAL
   ========================================================= */
const btnNewExpense = document.getElementById('btnNewExpense');
const expenseModal = document.getElementById('expenseModal');
const closeExpenseModalBtn = document.getElementById('closeExpenseModal');
const cancelExpenseModalBtn = document.getElementById('cancelExpenseModal');
const expenseForm = document.getElementById('expenseForm');

function openExpenseModal() {
  if (!expenseForm || !expenseModal) return;
  expenseForm.reset();
  expenseModal.classList.add('open');
  const conceptInput = document.getElementById('eConcept');
  if (conceptInput) conceptInput.focus();
}

function closeExpenseModal() {
  if (expenseModal) expenseModal.classList.remove('open');
}

if (btnNewExpense) btnNewExpense.addEventListener('click', openExpenseModal);
if (closeExpenseModalBtn) closeExpenseModalBtn.addEventListener('click', closeExpenseModal);
if (cancelExpenseModalBtn) cancelExpenseModalBtn.addEventListener('click', closeExpenseModal);

if (expenseModal) {
  expenseModal.addEventListener('click', e => {
    if (e.target === expenseModal) closeExpenseModal();
  });
}

if (expenseForm) {
  expenseForm.addEventListener('submit', async e => {
    e.preventDefault();
    const concept = document.getElementById('eConcept').value.trim();
    const amount = Math.max(0, parseFloat(document.getElementById('eAmount').value) || 0);
    const payMethod = document.getElementById('eMethod').value;
    const reason = document.getElementById('eReason').value.trim();

    if (!concept || amount <= 0) {
      toast('Ingresa un concepto y un monto válido');
      return;
    }

    movements.unshift({
      id: 'exp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      garmentId: null,
      name: concept,
      type: 'EXPENSE',
      deltaQty: 0,
      unitPrice: amount,
      totalValue: amount,
      payMethod,
      buyerName: '',
      reason,
      at: Date.now()
    });

    if (movements.length > 300) {
      movements = movements.slice(0, 300);
    }

    await persistAll();
    renderMetrics();
    closeExpenseModal();
    toast(`Egreso registrado: -${formatCOP(amount)}`);
  });
}


/* =========================================================
   GESTIÓN DE ABONOS Y SALDOS PENDIENTES
   ========================================================= */
const btnCredits = document.getElementById('btnCredits');
const creditsModal = document.getElementById('creditsModal');
const closeCreditsModalBtn = document.getElementById('closeCreditsModal');

function openCreditsModal() {
  const listEl = document.getElementById('creditsList');
  if (!listEl || !creditsModal) return;

  const creditMovs = movements.filter(m => m.type === 'SALE' && Number(m.remainingBalance || 0) > 0);

  if (creditMovs.length === 0) {
    listEl.innerHTML = `<div class="empty-box"><p>No hay saldos pendientes por cobrar.</p></div>`;
  } else {
    listEl.innerHTML = creditMovs.map(m => {
      const total = Number(m.totalValue || 0);
      const paid = Number(m.paidAmount || 0);
      const pending = Number(m.remainingBalance || 0);
      const buyerLabel = m.buyerName ? escapeText(m.buyerName) : 'Sin nombre registrado';
      const buyerBadgeStyle = m.buyerName
        ? 'display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; background:var(--cyan-soft); color:var(--cyan); font-size:0.76rem; font-weight:700; margin-left:6px;'
        : 'display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:var(--ink-faint); font-size:0.74rem; font-weight:600; margin-left:6px;';
      return `
        <div class="kardex-row">
          <div>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
              <strong>${escapeText(m.name)}</strong>
              <span style="${buyerBadgeStyle}">👤 ${buyerLabel}</span>
            </div>
            <small>Deudor: <strong>${buyerLabel}</strong> · ${formatDateTime(m.at)} · Total: ${formatCOP(total)} · Abonado: ${formatCOP(paid)}</small>
          </div>
          <div style="text-align:right; white-space:nowrap;">
            <span class="qty-pill" style="color:var(--amber);">Debe: ${formatCOP(pending)}</span>
            <div class="kardex-actions">
              <button type="button" class="mini-btn" onclick="editCreditBuyer('${escapeText(m.id)}')">${m.buyerName ? 'Cambiar nombre' : 'Agregar nombre'}</button>
              <button type="button" class="mini-btn sell" onclick="addPaymentToCredit('${escapeText(m.id)}')">Registrar abono</button>
              <button type="button" class="mini-btn" onclick="markCreditPaid('${escapeText(m.id)}')">Saldar todo</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }
  creditsModal.classList.add('open');
}

function closeCreditsModal() {
  if (creditsModal) creditsModal.classList.remove('open');
}


window.editCreditBuyer = async function(movId) {
  const m = movements.find(item => item.id === movId);
  if (!m) return;
  const nextName = prompt('Nombre de la persona que debe:', m.buyerName || '');
  if (nextName === null) return;
  m.buyerName = nextName.trim();
  await persistAll();
  render();
  openCreditsModal();
  toast(m.buyerName ? `Deudor actualizado: ${m.buyerName}` : 'Nombre de deudor eliminado');
};

window.addPaymentToCredit = async function(movId) {
  const m = movements.find(item => item.id === movId);
  if (!m) return;
  const pending = Number(m.remainingBalance || 0);
  const input = prompt(`¿Cuánto abona el cliente? (Saldo pendiente: ${formatCOP(pending)})`, String(pending));
  if (input === null) return;
  const amount = Math.max(0, parseFloat(input) || 0);
  if (amount <= 0) {
    toast('Ingresa un monto válido');
    return;
  }
  const totalVal = Math.round(Number(m.totalValue || 0));
  const currentPaid = Math.round(Number(m.paidAmount || 0));
  const cleanAmount = Math.round(amount);
  m.paidAmount = Math.min(totalVal, currentPaid + cleanAmount);
  m.remainingBalance = Math.max(0, totalVal - m.paidAmount);
  await persistAll();
  render();
  openCreditsModal();
  toast(m.remainingBalance === 0 ? `¡Saldo completado para ${m.name}!` : `Abono registrado: ${formatCOP(amount)}`);
};

window.markCreditPaid = async function(movId) {
  const m = movements.find(item => item.id === movId);
  if (!m) return;
  m.paidAmount = Number(m.totalValue || 0);
  m.remainingBalance = 0;
  await persistAll();
  render();
  openCreditsModal();
  toast(`¡Venta saldada: ${m.name}!`);
};

if (btnCredits) btnCredits.addEventListener('click', openCreditsModal);
if (closeCreditsModalBtn) closeCreditsModalBtn.addEventListener('click', closeCreditsModal);
if (creditsModal) {
  creditsModal.addEventListener('click', e => {
    if (e.target === creditsModal) closeCreditsModal();
  });
}
/* =========================================================
   PANEL DE ANALÍTICA (BI): GRÁFICA 7 DÍAS + TOP PRENDAS
   ========================================================= */
function renderAnalytics() {
  const chartEl = document.getElementById('salesBarChart');
  const weekTotalEl = document.getElementById('biWeekTotal');
  const topListEl = document.getElementById('topProductsList');
  if (!chartEl || !topListEl) return;

  const saleMovs = movements.filter(m => m.type === 'SALE');
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  const days = [];
  let weekSum = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const start = d.getTime();
    const end = start + 86400000;
    const total = saleMovs
      .filter(m => Number(m.at) >= start && Number(m.at) < end)
      .reduce((s, m) => {
        const total = Number(m.totalValue || 0);
        const paid = m.paidAmount !== undefined ? Number(m.paidAmount) : total;
        return s + Math.min(total, Math.max(0, paid));
      }, 0);
    weekSum += total;
    days.push({
      label: i === 0 ? 'Hoy' : dayNames[d.getDay()],
      total
    });
  }

  if (weekTotalEl) weekTotalEl.textContent = formatCOP(weekSum);
  const maxVal = Math.max(...days.map(d => d.total), 1);

  chartEl.innerHTML = days.map(d => {
    const pct = d.total > 0 ? Math.max(8, Math.round((d.total / maxVal) * 100)) : 2;
    const shortVal = d.total >= 1000000
      ? '$' + (d.total / 1000000).toFixed(1) + 'M'
      : (d.total >= 1000 ? '$' + Math.round(d.total / 1000) + 'k' : (d.total > 0 ? '$' + d.total : '$0'));
    return `
      <div class="bar-col" title="${d.label}: ${formatCOP(d.total)}">
        <span class="bar-val">${shortVal}</span>
        <div class="bar-track">
          <div class="bar-fill${d.total === 0 ? ' zero' : ''}" style="height:${pct}%"></div>
        </div>
        <span class="bar-label">${d.label}</span>
      </div>
    `;
  }).join('');

  const agg = {};
  saleMovs.forEach(m => {
    const key = m.name || 'Prenda';
    if (!agg[key]) agg[key] = { name: key, units: 0, rev: 0 };
    agg[key].units += Math.abs(Number(m.deltaQty) || 0);
    const total = Number(m.totalValue || 0);
    const paid = m.paidAmount !== undefined ? Number(m.paidAmount) : total;
    agg[key].rev += Math.min(total, Math.max(0, paid));
  });

  const topArr = Object.values(agg).sort((a, b) => b.units - a.units || b.rev - a.rev).slice(0, 5);

  if (topArr.length === 0) {
    topListEl.innerHTML = `<div class="muted-text" style="padding:18px 0; text-align:center;">Registra ventas para ver tus prendas estrella aquí.</div>`;
  } else {
    topListEl.innerHTML = topArr.map((item, idx) => `
      <div class="top-item">
        <span class="top-rank">#${idx + 1}</span>
        <div class="top-info">
          <strong>${escapeText(item.name)}</strong>
          <small>${item.units} ${item.units === 1 ? 'unidad vendida' : 'unidades vendidas'}</small>
        </div>
        <span class="top-rev">${formatCOP(item.rev)}</span>
      </div>
    `).join('');
  }
}

const _origRenderMetrics = renderMetrics;
renderMetrics = function() {
  _origRenderMetrics();
  renderAnalytics();
};

/* =========================================================
   EXPORTAR A EXCEL / CSV
   ========================================================= */
const btnExportCSV = document.getElementById('btnExportCSV');
if (btnExportCSV) {
  btnExportCSV.addEventListener('click', () => {
    if (!garments.length && !movements.length) {
      toast('No hay datos para exportar');
      return;
    }
    const headers = ['Prenda', 'Marca', 'Categoría', 'Talla', 'Color', 'Stock', 'Costo COP', 'Precio Venta COP', 'Ganancia Unit COP', 'Notas'];
    const rows = garments.map(g => [
      `"${String(g.name || '').replace(/"/g, '""')}"`,
      `"${String(g.brand || '').replace(/"/g, '""')}"`,
      `"${String(g.category || '').replace(/"/g, '""')}"`,
      `"${String(g.size || '').replace(/"/g, '""')}"`,
      `"${String(g.color || '').replace(/"/g, '""')}"`,
      Number(g.stock) || 0,
      Number(g.cost) || 0,
      Number(g.price) || 0,
      (Number(g.price) || 0) - (Number(g.cost) || 0),
      `"${String(g.notes || '').replace(/"/g, '""')}"`
    ].join(','));

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leon-store-inventario-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Inventario exportado a Excel (.csv)');
  });
}

/* =========================================================
   COMPROBANTE DE VENTA / ENVIAR POR WHATSAPP
   ========================================================= */
const receiptModal = document.getElementById('receiptModal');
const closeReceiptModalBtn = document.getElementById('closeReceiptModal');
const btnCopyReceipt = document.getElementById('btnCopyReceipt');
const btnWhatsAppReceipt = document.getElementById('btnWhatsAppReceipt');
let currentReceiptText = '';

window.openReceiptModal = function(movId) {
  const m = movements.find(item => item.id === movId);
  if (!m || !receiptModal) return;

  const qty = Math.abs(Number(m.deltaQty) || 0);
  const total = Number(m.totalValue || 0);
  const paid = m.paidAmount !== undefined ? Number(m.paidAmount) : total;
  const pending = Number(m.remainingBalance || 0);
  const dateStr = formatDateTime(m.at);

  currentReceiptText = [
    'LEON STORE — Comprobante de Venta',
    'Fecha: ' + dateStr,
    m.buyerName ? 'Cliente: ' + m.buyerName : null,
    '--------------------------------',
    'Prenda: ' + m.name,
    'Cantidad: ' + qty + ' u.',
    'Método: ' + (m.payMethod || 'Efectivo'),
    'Total: ' + formatCOP(total),
    pending > 0 ? 'Abonado: ' + formatCOP(paid) : null,
    pending > 0 ? 'Saldo pendiente: ' + formatCOP(pending) : null,
    '--------------------------------',
    '¡Gracias por tu compra en LEON STORE!'
  ].filter(Boolean).join('\n');

  const paper = document.getElementById('receiptPaper');
  if (paper) {
    paper.innerHTML = `
      <div class="r-center">
        <strong style="font-size:1.1rem; color:var(--cyan);">LEON STORE</strong><br />
        <small style="color:var(--ink-faint);">${escapeText(dateStr)}</small>
      </div>
      ${m.buyerName ? `<div class="r-line"><span>Cliente:</span><strong>${escapeText(m.buyerName)}</strong></div>` : ''}
      <div class="r-line"><span>Prenda:</span><strong>${escapeText(m.name)}</strong></div>
      <div class="r-line"><span>Cantidad:</span><span>${qty} u.</span></div>
      <div class="r-line"><span>Método de pago:</span><span>${escapeText(m.payMethod || 'Efectivo')}</span></div>
      <div class="r-line r-total"><span>Total:</span><span>${formatCOP(total)}</span></div>
      ${pending > 0 ? `<div class="r-line"><span>Abonado:</span><span>${formatCOP(paid)}</span></div>` : ''}
      ${pending > 0 ? `<div class="r-line" style="color:var(--amber);"><span>Saldo pendiente:</span><strong>${formatCOP(pending)}</strong></div>` : ''}
      <div class="r-center" style="margin-top:12px; margin-bottom:0; color:var(--ink-dim); font-size:0.78rem;">
        ¡Gracias por tu compra en LEON STORE!
      </div>
    `;
  }
  receiptModal.classList.add('open');
};

function closeReceiptModal() {
  if (receiptModal) receiptModal.classList.remove('open');
}

if (closeReceiptModalBtn) closeReceiptModalBtn.addEventListener('click', closeReceiptModal);
if (receiptModal) {
  receiptModal.addEventListener('click', e => {
    if (e.target === receiptModal) closeReceiptModal();
  });
}

if (btnCopyReceipt) {
  btnCopyReceipt.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(currentReceiptText);
      toast('Comprobante copiado al portapapeles');
    } catch {
      toast('No se pudo copiar el texto');
    }
  });
}

if (btnWhatsAppReceipt) {
  btnWhatsAppReceipt.addEventListener('click', () => {
    const url = 'https://wa.me/?text=' + encodeURIComponent(currentReceiptText);
    window.open(url, '_blank', 'noopener,noreferrer');
  });
}
