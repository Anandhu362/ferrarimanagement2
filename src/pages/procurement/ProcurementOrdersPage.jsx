// frontend/src/pages/procurement/ProcurementOrdersPage.jsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ref, onValue } from 'firebase/database';
import { rtdb } from '../../config/firebase';
import PremiumCalendar from '../../components/shared/PremiumCalendar';
import LPOItemTypeahead from '../../components/operations/LPOItemTypeahead';
import { fetchWithCache } from '../../utils/cacheUtils';
import api, {
  getBranchAgentsForOrders,
  createDeliveryOrder,
  getBranchDeliveryOrders,
  updateDeliveryOrderStatus,
  deleteDeliveryOrder
} from '../../config/api';

const toSafeRtdbBranchKey = (str) => {
  let clean = String(str || '').trim().replace(/[.#$[\]/]/g, '_').toLowerCase();
  if (clean === 'sharjah') clean = 'sharjha';
  return clean;
};

const getTodayIso = () => new Date().toISOString().split('T')[0];

const createEmptyProduct = () => ({
  key: `PRD-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  productName: '',
  quantity: ''
});

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return 'All Dates';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatTime = (isoStr) => {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
};

export default function ProcurementOrdersPage() {
  const [activeBranch, setActiveBranch] = useState(null);

  // --- Form State (Top Container) ---
  const [orderDate, setOrderDate] = useState(getTodayIso());
  const [isFormCalendarOpen, setIsFormCalendarOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [products, setProducts] = useState([createEmptyProduct()]);
  const [masterInventory, setMasterInventory] = useState([]);
  const [agents, setAgents] = useState([]);
  const [selectedAgentUid, setSelectedAgentUid] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const submitLock = useRef(false);
  const formContainerRef = useRef(null);
  const pendingFocusRef = useRef(null);

  // --- Order History State (Bottom Container) ---
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [filterDate, setFilterDate] = useState(getTodayIso());
  const [isFilterCalendarOpen, setIsFilterCalendarOpen] = useState(false);
  const [filterAgentUid, setFilterAgentUid] = useState('ALL');
  const [isAgentDropdownOpen, setIsAgentDropdownOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // --- Action & Modal State ---
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [orderToDelete, setOrderToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  // Resolve Active Branch
  useEffect(() => {
    let branch = localStorage.getItem('active_branch') || localStorage.getItem('activeBranch');
    if (branch) {
      try {
        const parsed = JSON.parse(branch);
        branch = parsed?.id || parsed?.branchId || parsed;
      } catch {
        // Plain string
      }
      if (typeof branch === 'string') {
        branch = branch.replace(/['"]+/g, '');
      }
      setActiveBranch(branch);
    } else {
      setLoadingOrders(false);
    }
  }, []);

  const fetchAgents = useCallback(async (branchId) => {
    if (!branchId) return;
    try {
      const res = await getBranchAgentsForOrders(branchId);
      if (res.data?.success) {
        setAgents(res.data.data || []);
      }
    } catch (err) {
      console.error('Error fetching branch agents:', err);
    }
  }, []);

  const fetchOrders = useCallback(
    async (branchId, silent = false) => {
      if (!branchId) return;
      if (!silent) setLoadingOrders(true);
      try {
        const params = {};
        if (filterDate) params.date = filterDate;
        const res = await getBranchDeliveryOrders(branchId, params);
        if (res.data?.success) {
          setOrders(res.data.data || []);
        }
      } catch (err) {
        console.error('Error fetching delivery orders:', err);
      } finally {
        if (!silent) setLoadingOrders(false);
      }
    },
    [filterDate]
  );

  // Initial Load
  useEffect(() => {
    if (!activeBranch) return;
    fetchAgents(activeBranch);
  }, [activeBranch, fetchAgents]);

  useEffect(() => {
    if (!activeBranch) return;
    fetchOrders(activeBranch);
  }, [activeBranch, fetchOrders]);

  // Zero-Polling, Zero-Extra-Read Instant Sync via Firebase RTDB Signal
  useEffect(() => {
    if (!activeBranch || !rtdb) return;
    const safeBranch = toSafeRtdbBranchKey(activeBranch);
    const signalRef = ref(rtdb, `order_signals/${safeBranch}/lastUpdated`);
    let isInitial = true;

    const unsubscribe = onValue(
      signalRef,
      (snapshot) => {
        if (isInitial) {
          isInitial = false;
          return;
        }
        if (!snapshot.exists()) return;
        const sig = snapshot.val();

        // Direct zero-read state patch for status updates & deletes
        if (sig?.action === 'STATUS_UPDATED' && sig.orderId && sig.status) {
          setOrders((prev) =>
            prev.map((o) => (o.id === sig.orderId ? { ...o, status: sig.status } : o))
          );
          return;
        }
        if (sig?.action === 'DELETED' && sig.orderId) {
          setOrders((prev) => prev.filter((o) => o.id !== sig.orderId));
          return;
        }
        if (sig?.action === 'ASSIGNED' && sig.order) {
          setOrders((prev) => {
            if (prev.some((o) => o.id === sig.order.id)) return prev;
            if (filterDate && sig.order.orderDate && sig.order.orderDate !== filterDate) return prev;
            return [sig.order, ...prev];
          });
          return;
        }

        fetchOrders(activeBranch, true);
      },
      (err) => {
        console.warn('[ProcurementOrders] RTDB live sync warning:', err.message);
      }
    );

    return () => unsubscribe();
  }, [activeBranch, filterDate, fetchOrders]);

  // Load Master Inventory for LPO-style Product Typeahead (60-min cache)
  useEffect(() => {
    const loadInventory = async () => {
      try {
        const response = await fetchWithCache('ferrari_inventory_cache', () => api.get('/api/inventory'), 60);
        if (response?.data) {
          setMasterInventory(Array.isArray(response.data) ? response.data : []);
        }
      } catch (err) {
        console.error('Failed to load inventory for product dropdown:', err);
      }
    };
    loadInventory();
  }, []);

  // Consume pending keyboard focus after adding/removing product rows
  useEffect(() => {
    if (!pendingFocusRef.current) return;
    const selector = pendingFocusRef.current;
    pendingFocusRef.current = null;
    requestAnimationFrame(() => {
      try {
        const target = formContainerRef.current?.querySelector(selector);
        if (target) {
          target.focus();
          if (typeof target.select === 'function') {
            target.select();
          }
        }
      } catch {
        // Ignore selection errors on unsupported input types
      }
    });
  }, [products]);

  // --- Product Row Handlers ---
  const handleProductChange = (key, field, value) => {
    setProducts((prev) =>
      prev.map((item) => (item.key === key ? { ...item, [field]: value } : item))
    );
  };

  const handleAddProductRow = () => {
    const newRow = createEmptyProduct();
    pendingFocusRef.current = `[data-focus-id="order-prod-${newRow.key}"]`;
    setProducts((prev) => [...prev, newRow]);
  };

  const handleRemoveProductRow = (key) => {
    if (products.length <= 1) return;
    setProducts((prev) => prev.filter((item) => item.key !== key));
  };

  const focusEl = (el) => {
    if (!el) return;
    try {
      el.focus();
      if (typeof el.select === 'function') {
        el.select();
      }
    } catch {
      // Ignore selection errors on unsupported input types
    }
  };

  // --- Full Tally-Style Keyboard Navigation Engine across Customer, Products, Qty & Agents ---
  const handleFormKeyDown = (e, meta = {}) => {
    const container = formContainerRef.current;
    if (!container || !e || !e.key) return;

    // 1. Ctrl + Enter -> Assign Order immediately
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      const submitBtn = container.querySelector('[data-nav-submit="true"]');
      if (submitBtn && !submitBtn.disabled) submitBtn.click();
      return;
    }

    // 2. Conflict-free Add Product shortcut: F2, Insert, or '+' inside Quantity (avoids Electron/OS Alt conflicts)
    if (
      e.key === 'F2' ||
      e.key === 'Insert' ||
      (meta.type === 'qty' && (e.key === '+' || e.key === '='))
    ) {
      e.preventDefault();
      handleAddProductRow();
      return;
    }

    const allInputs = Array.from(container.querySelectorAll('input:not([disabled])'));
    const currentIndex = allInputs.indexOf(e.target);

    // 3. Backspace on empty input -> Delete empty extra product row OR step backward
    if (e.key === 'Backspace' && e.target.value === '') {
      if (meta.type === 'product' && meta.index > 0 && products.length > 1) {
        e.preventDefault();
        const prevKey = products[meta.index - 1]?.key;
        if (prevKey) {
          pendingFocusRef.current = `[data-focus-id="order-qty-${prevKey}"]`;
        }
        handleRemoveProductRow(meta.key);
        return;
      }
      if (currentIndex > 0) {
        e.preventDefault();
        focusEl(allInputs[currentIndex - 1]);
      }
      return;
    }

    // 4. Enter (Next) / Shift + Enter (Previous)
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        if (currentIndex > 0) focusEl(allInputs[currentIndex - 1]);
        return;
      }
      if (currentIndex > -1 && currentIndex < allInputs.length - 1) {
        focusEl(allInputs[currentIndex + 1]);
      } else if (currentIndex === allInputs.length - 1) {
        const firstAgentBtn = container.querySelector('[data-nav-agent="true"]');
        if (firstAgentBtn) {
          firstAgentBtn.focus();
        } else {
          const submitBtn = container.querySelector('[data-nav-submit="true"]');
          if (submitBtn && !submitBtn.disabled) submitBtn.focus();
        }
      }
      return;
    }

    // 5. ArrowUp / ArrowDown -> 2D Vertical Navigation across rows & sections
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const groupEls = Array.from(container.querySelectorAll('[data-nav-group]'));
      const rows = groupEls
        .map((g) => Array.from(g.querySelectorAll('input:not([disabled]), button[data-nav-agent="true"]')))
        .filter((r) => r.length > 0);

      let rowIdx = -1;
      let colIdx = -1;
      for (let r = 0; r < rows.length; r++) {
        const c = rows[r].indexOf(e.target);
        if (c !== -1) {
          rowIdx = r;
          colIdx = c;
          break;
        }
      }

      if (rowIdx !== -1) {
        if (e.key === 'ArrowDown') {
          if (rowIdx < rows.length - 1) {
            const targetRow = rows[rowIdx + 1];
            focusEl(targetRow[Math.min(colIdx, targetRow.length - 1)]);
          } else {
            const submitBtn = container.querySelector('[data-nav-submit="true"]');
            if (submitBtn && !submitBtn.disabled) submitBtn.focus();
          }
        } else if (rowIdx > 0) {
          const targetRow = rows[rowIdx - 1];
          focusEl(targetRow[Math.min(colIdx, targetRow.length - 1)]);
        }
      }
      return;
    }

    // 6. ArrowLeft / ArrowRight -> Smart Horizontal Navigation
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const isNumber = e.target.type === 'number';
      const val = e.target.value || '';
      const selStart = isNumber ? (e.key === 'ArrowRight' ? val.length : 0) : e.target.selectionStart;
      const selEnd = isNumber ? (e.key === 'ArrowRight' ? val.length : 0) : e.target.selectionEnd;
      const isAllSelected = !isNumber && val.length > 0 && selStart === 0 && selEnd === val.length;

      if (e.key === 'ArrowRight') {
        const isAtEnd = isNumber || val.length === 0 || isAllSelected || (selStart === val.length && selEnd === val.length);
        if (isAtEnd && currentIndex > -1 && currentIndex < allInputs.length - 1) {
          e.preventDefault();
          focusEl(allInputs[currentIndex + 1]);
        }
      } else {
        const isAtStart = isNumber || val.length === 0 || isAllSelected || (selStart === 0 && selEnd === 0);
        if (isAtStart && currentIndex > 0) {
          e.preventDefault();
          focusEl(allInputs[currentIndex - 1]);
        }
      }
    }
  };

  // Keyboard navigation across Agent selection cards
  const handleAgentKeyDown = (e, idx, agentUid) => {
    const container = formContainerRef.current;
    if (!container || !e || !e.key) return;

    if (e.key === 'F2' || e.key === 'Insert') {
      e.preventDefault();
      handleAddProductRow();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      setSelectedAgentUid(agentUid);
      setTimeout(() => {
        const submitBtn = container.querySelector('[data-nav-submit="true"]');
        if (submitBtn && !submitBtn.disabled) submitBtn.click();
      }, 20);
      return;
    }

    const agentBtns = Array.from(container.querySelectorAll('button[data-nav-agent="true"]'));

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (idx < agentBtns.length - 1) agentBtns[idx + 1].focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (idx > 0) agentBtns[idx - 1].focus();
    } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
      e.preventDefault();
      const allInputs = Array.from(container.querySelectorAll('input:not([disabled])'));
      if (allInputs.length > 0) focusEl(allInputs[allInputs.length - 1]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const submitBtn = container.querySelector('[data-nav-submit="true"]');
      if (submitBtn && !submitBtn.disabled) submitBtn.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedAgentUid(agentUid);
      const submitBtn = container.querySelector('[data-nav-submit="true"]');
      if (submitBtn && !submitBtn.disabled) submitBtn.focus();
    }
  };

  // --- Assign Order (Idempotent) ---
  const handleAssignOrder = async (e) => {
    e.preventDefault();
    if (!activeBranch || submitLock.current) return;

    const cleanCustomer = customerName.trim();
    if (cleanCustomer.length < 2) {
      showToast('error', 'Please enter a valid Customer Name.');
      return;
    }

    const validItems = products
      .map((p) => ({
        productName: p.productName.trim(),
        quantity: parseFloat(p.quantity)
      }))
      .filter((p) => p.productName.length > 0 && !isNaN(p.quantity) && p.quantity > 0);

    if (validItems.length === 0) {
      showToast('error', 'Add at least one product with a valid quantity greater than 0.');
      return;
    }

    if (!selectedAgentUid) {
      showToast('error', 'Please select a registered agent to assign this order.');
      return;
    }

    submitLock.current = true;
    setIsAssigning(true);

    try {
      const idempotencyKey = `DORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const res = await createDeliveryOrder(activeBranch, {
        customerName: cleanCustomer,
        items: validItems,
        agentUid: selectedAgentUid,
        orderDate,
        idempotencyKey,
        clientTxId: idempotencyKey
      });

      if (res.data?.success) {
        showToast('success', res.data.message || 'Order assigned successfully.');
        setCustomerName('');
        setProducts([createEmptyProduct()]);
        setSelectedAgentUid('');
        // Sync history table if same date or all dates
        if (!filterDate || filterDate === orderDate) {
          fetchOrders(activeBranch, true);
        } else {
          setFilterDate(orderDate);
        }
      }
    } catch (err) {
      console.error('Assign order failed:', err);
      showToast('error', err.response?.data?.message || 'Failed to assign order.');
    } finally {
      submitLock.current = false;
      setIsAssigning(false);
    }
  };

  // --- Status Update Handler (Office) ---
  const handleStatusChange = async (order, nextStatus) => {
    if (!activeBranch || updatingOrderId) return;
    if (order.status === nextStatus) return;

    setUpdatingOrderId(order.id);
    try {
      const res = await updateDeliveryOrderStatus(activeBranch, order.id, nextStatus);
      if (res.data?.success) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o))
        );
        showToast('success', `Order for ${order.customerName} marked as ${nextStatus}.`);
      }
    } catch (err) {
      console.error('Status update failed:', err);
      showToast('error', err.response?.data?.message || 'Failed to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // --- Delete Order Handler (Office Only) ---
  const handleConfirmDelete = async () => {
    if (!activeBranch || !orderToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await deleteDeliveryOrder(activeBranch, orderToDelete.id);
      if (res.data?.success) {
        setOrders((prev) => prev.filter((o) => o.id !== orderToDelete.id));
        showToast('success', `Order deleted and removed from ${orderToDelete.agentName}'s app.`);
        setOrderToDelete(null);
      }
    } catch (err) {
      console.error('Delete order failed:', err);
      showToast('error', err.response?.data?.message || 'Failed to delete order.');
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Client-side Filtering ---
  const filteredOrders = orders.filter((ord) => {
    if (filterAgentUid !== 'ALL' && ord.agentUid !== filterAgentUid) return false;
    if (filterStatus !== 'ALL' && ord.status !== filterStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchCustomer = String(ord.customerName || '').toLowerCase().includes(q);
      const matchAgent = String(ord.agentName || '').toLowerCase().includes(q);
      const matchProduct = (ord.items || []).some((it) =>
        String(it.productName || '').toLowerCase().includes(q)
      );
      if (!matchCustomer && !matchAgent && !matchProduct) return false;
    }
    return true;
  });

  const selectedFilterAgentLabel =
    filterAgentUid === 'ALL'
      ? 'All Drivers'
      : agents.find((a) => a.uid === filterAgentUid)?.fullName || 'Selected Driver';

  const statusLabels = {
    ALL: 'All Statuses',
    ASSIGNED: 'Assigned',
    PACKED: 'Packed',
    DELIVERED: 'Delivered'
  };

  return (
    <div className="space-y-8 max-w-[1600px] mx-auto pb-12 relative">
      {/* Minimal White & Navy Toast Notification */}
      {toast && (
        <div className="fixed top-6 right-6 z-50">
          <div
            className={`px-5 py-3.5 rounded-2xl shadow-lg bg-white border border-slate-200 text-slate-900 text-sm font-semibold flex items-center gap-3 border-l-4 ${
              toast.type === 'success' ? 'border-l-[#2B2640]' : 'border-l-rose-600'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                toast.type === 'success' ? 'bg-[#2B2640] text-white' : 'bg-rose-600 text-white'
              }`}
            >
              {toast.type === 'success' ? (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01" />
                </svg>
              )}
            </span>
            <span className="text-slate-900">{toast.message}</span>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[1.75rem] font-semibold text-slate-900 tracking-tight leading-tight">
            Procurement Orders
          </h2>
          <p className="text-slate-500 text-sm mt-1.5 font-light tracking-wide">
            Create customer dispatch orders, assign registered branch drivers, and track live loading &amp; delivery status.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-white px-4 py-2 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-2 text-xs font-semibold text-[#2B2640]">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            Live Dispatch Sync
          </div>
        </div>
      </div>

      {/* =====================================================================
          TOP CONTAINER: CREATE ORDER & ASSIGN AGENT (SOLID WHITE & NAVY)
          ===================================================================== */}
      <div
        ref={formContainerRef}
        className="bg-white rounded-[2rem] border border-slate-200/80 shadow-[0_8px_30px_rgb(0,0,0,0.03)] overflow-visible"
      >
        <div className="px-8 py-5 bg-[#2B2640] text-white rounded-t-[2rem] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold tracking-tight">Create &amp; Assign Order</h3>
            <p className="text-xs text-white/70 mt-0.5">
              Enter customer details, select products with quantities, and dispatch directly to a branch driver.
            </p>
          </div>

          {/* Order Date Picker (Custom PremiumCalendar) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsFormCalendarOpen(!isFormCalendarOpen)}
              className="bg-white/10 hover:bg-white/20 border border-white/20 text-white px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors"
            >
              <svg className="w-4 h-4 text-white/80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span>Order Date: {formatDisplayDate(orderDate)}</span>
            </button>
            <PremiumCalendar
              isOpen={isFormCalendarOpen}
              onClose={() => setIsFormCalendarOpen(false)}
              selectedDates={orderDate ? [orderDate] : []}
              onDateSelect={(dates) => {
                if (dates && dates.length > 0) setOrderDate(dates[0]);
                setIsFormCalendarOpen(false);
              }}
              accentColor="brand"
            />
          </div>
        </div>

        <form onSubmit={handleAssignOrder} className="p-8 space-y-7">
          {/* 1. Customer Name */}
          <div data-nav-group="customer">
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">
              Customer Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              onKeyDown={(e) => handleFormKeyDown(e, { type: 'customer' })}
              placeholder="Enter customer or company name..."
              className="w-full px-4 py-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2B2640] focus:ring-2 focus:ring-[#2B2640]/15 rounded-xl text-sm font-semibold text-slate-900 outline-none transition-all uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400"
            />
          </div>

          {/* 2. Multi-Product & Quantity Builder (LPO Product Dropdown Model) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                Products &amp; Quantities <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                tabIndex={-1}
                onClick={handleAddProductRow}
                className="text-xs font-bold text-[#2B2640] hover:bg-slate-100 bg-white border border-slate-200 px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                </svg>
                Add Product
              </button>
            </div>

            <div className="space-y-3">
              {products.map((item, idx) => (
                <div
                  key={item.key}
                  data-nav-group={`product-${idx}`}
                  className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
                >
                  <LPOItemTypeahead
                    containerClassName="flex-1"
                    value={item.productName}
                    onChange={(val) => handleProductChange(item.key, 'productName', val)}
                    onSelect={(product) => {
                      if (!product) return;
                      const pName = String(product.product_name || '').trim();
                      const label = product.weight ? `${pName} (${product.weight})` : pName;
                      handleProductChange(item.key, 'productName', label);
                    }}
                    inventory={masterInventory}
                    placeholder={`Search Product #${idx + 1} (e.g. Basmati Rice)...`}
                    baseInputClasses="w-full px-4 py-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2B2640] focus:ring-2 focus:ring-[#2B2640]/15 rounded-xl text-sm font-medium text-slate-900 outline-none transition-all placeholder:normal-case placeholder:text-slate-400"
                    parentOnKeyDown={(e) => handleFormKeyDown(e, { type: 'product', key: item.key, index: idx })}
                    inputProps={{ 'data-focus-id': `order-prod-${item.key}` }}
                  />
                  <div className="w-full sm:w-44">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      data-order-qty="true"
                      data-focus-id={`order-qty-${item.key}`}
                      value={item.quantity}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
                        handleProductChange(item.key, 'quantity', clean);
                      }}
                      onKeyDown={(e) => handleFormKeyDown(e, { type: 'qty', key: item.key, index: idx })}
                      placeholder="Quantity"
                      className="w-full px-4 py-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2B2640] focus:ring-2 focus:ring-[#2B2640]/15 rounded-xl text-sm font-bold text-[#2B2640] outline-none transition-colors text-right placeholder:text-left placeholder:font-normal placeholder:text-slate-400"
                    />
                  </div>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => handleRemoveProductRow(item.key)}
                    disabled={products.length === 1}
                    title="Remove product row"
                    className="w-11 h-11 shrink-0 rounded-xl border border-slate-200 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="h-px bg-slate-100"></div>

          {/* 3. Select Registered Branch Agent */}
          <div data-nav-group="agents">
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                Select Branch Agent / Driver <span className="text-rose-500">*</span>
              </label>
              <span className="text-xs font-semibold text-slate-400">
                {agents.length} registered {agents.length === 1 ? 'agent' : 'agents'}
              </span>
            </div>

            {agents.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-500">
                No active agents registered under this branch yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {agents.map((agent, idx) => {
                  const isSelected = selectedAgentUid === agent.uid;
                  return (
                    <button
                      key={agent.uid}
                      type="button"
                      data-nav-agent="true"
                      onClick={() => setSelectedAgentUid(agent.uid)}
                      onKeyDown={(e) => handleAgentKeyDown(e, idx, agent.uid)}
                      className={`p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 outline-none focus:ring-4 focus:ring-[#2B2640]/20 ${
                        isSelected
                          ? 'bg-[#2B2640] text-white border-[#2B2640] shadow-md'
                          : 'bg-white text-slate-800 border-slate-200 hover:border-[#2B2640]/40 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{agent.fullName}</div>
                        <div className={`text-xs mt-0.5 truncate ${isSelected ? 'text-white/75' : 'text-slate-400'}`}>
                          {agent.mobileNumber ? `+971 ${agent.mobileNumber}` : 'Registered Driver'}
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected ? 'border-white bg-white text-[#2B2640]' : 'border-slate-300'
                        }`}
                      >
                        {isSelected && (
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Assign Action Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-medium select-none">
              <span><kbd className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-600">Enter</kbd> Next</span>
              <span className="text-slate-300">·</span>
              <span><kbd className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-600">↑↓←→</kbd> Move</span>
              <span className="text-slate-300">·</span>
              <span><kbd className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-600">Backspace</kbd> Prev / Remove Empty</span>
              <span className="text-slate-300">·</span>
              <span><kbd className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-600">F2</kbd> / <kbd className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-600">+</kbd> Add Product</span>
              <span className="text-slate-300">·</span>
              <span><kbd className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-600">Ctrl+Enter</kbd> Assign</span>
            </div>

            <button
              type="submit"
              data-nav-submit="true"
              disabled={isAssigning || agents.length === 0}
              className="px-8 py-3.5 rounded-xl bg-[#2B2640] hover:bg-[#3A3356] text-white text-sm font-bold shadow-md transition-all flex items-center gap-2 shrink-0 outline-none focus:ring-4 focus:ring-[#2B2640]/25 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isAssigning ? (
                <>
                  <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Assigning Order...
                </>
              ) : (
                <>
                  <span>Assign Order to Agent</span>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* =====================================================================
          BOTTOM CONTAINER: ORDER HISTORY TABLE (4 ACTION BUTTONS WITH EMOJIS)
          ===================================================================== */}
      <div className="bg-white rounded-[2rem] border border-slate-200/80 shadow-[0_8px_30px_rgb(0,0,0,0.03)] overflow-hidden">
        <div className="p-8 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 tracking-tight">Order History</h3>
            <p className="text-sm text-slate-500 mt-0.5 font-light">
              Live status synchronized with assigned drivers ({filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'}).
            </p>
          </div>

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search */}
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer, driver, product..."
              className="bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 rounded-xl px-4 py-2.5 outline-none focus:border-[#2B2640] w-56 transition-colors"
            />

            {/* Date Filter (Custom PremiumCalendar) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsFilterCalendarOpen(!isFilterCalendarOpen);
                  setIsAgentDropdownOpen(false);
                  setIsStatusDropdownOpen(false);
                }}
                className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors ${
                  filterDate
                    ? 'bg-[#2B2640] text-white border-[#2B2640]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <span>{formatDisplayDate(filterDate)}</span>
              </button>
              <PremiumCalendar
                isOpen={isFilterCalendarOpen}
                onClose={() => setIsFilterCalendarOpen(false)}
                selectedDates={filterDate ? [filterDate] : []}
                onDateSelect={(dates) => {
                  setFilterDate(dates && dates.length > 0 ? dates[0] : '');
                  setIsFilterCalendarOpen(false);
                }}
                accentColor="brand"
              />
            </div>

            {/* Custom Agent Filter Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsAgentDropdownOpen(!isAgentDropdownOpen);
                  setIsStatusDropdownOpen(false);
                  setIsFilterCalendarOpen(false);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-2 transition-colors"
              >
                <span>{selectedFilterAgentLabel}</span>
                <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {isAgentDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setIsAgentDropdownOpen(false)}></div>
                  <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 z-20 max-h-60 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterAgentUid('ALL');
                        setIsAgentDropdownOpen(false);
                      }}
                      className={`w-full text-left px-4 py-2 text-xs font-semibold ${
                        filterAgentUid === 'ALL' ? 'bg-[#2B2640] text-white' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      All Drivers
                    </button>
                    {agents.map((a) => (
                      <button
                        key={a.uid}
                        type="button"
                        onClick={() => {
                          setFilterAgentUid(a.uid);
                          setIsAgentDropdownOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-xs font-semibold ${
                          filterAgentUid === a.uid ? 'bg-[#2B2640] text-white' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {a.fullName}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Custom Status Filter Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsStatusDropdownOpen(!isStatusDropdownOpen);
                  setIsAgentDropdownOpen(false);
                  setIsFilterCalendarOpen(false);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-2 transition-colors"
              >
                <span>{statusLabels[filterStatus]}</span>
                <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {isStatusDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setIsStatusDropdownOpen(false)}></div>
                  <div className="absolute right-0 mt-2 w-44 bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 z-20">
                    {['ALL', 'ASSIGNED', 'PACKED', 'DELIVERED'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setFilterStatus(st);
                          setIsStatusDropdownOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-xs font-semibold ${
                          filterStatus === st ? 'bg-[#2B2640] text-white' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {statusLabels[st]}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 text-[11px] font-bold uppercase tracking-wider border-b border-slate-100">
                <th className="px-6 py-4 whitespace-nowrap">Driver Name</th>
                <th className="px-6 py-4 whitespace-nowrap">Customer Name</th>
                <th className="px-6 py-4 whitespace-nowrap">Products &amp; Qty</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Actions (Created / Packed / Delivered / Delete)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loadingOrders ? (
                <tr>
                  <td colSpan="5" className="px-6 py-12 text-center text-slate-400 font-medium">
                    Loading order history...
                  </td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-6 py-12 text-center text-slate-500 font-medium">
                    No delivery orders found for the selected filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const isPackedOrBeyond = ord.status === 'PACKED' || ord.status === 'DELIVERED';
                  const isDelivered = ord.status === 'DELIVERED';
                  const isBusy = updatingOrderId === ord.id;

                  return (
                    <tr key={ord.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Driver Name */}
                      <td className="px-6 py-4 align-top whitespace-nowrap">
                        <div className="font-bold text-[#2B2640] text-[13px]">{ord.agentName}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {formatDisplayDate(ord.orderDate)} · {formatTime(ord.assignedAt)}
                        </div>
                      </td>

                      {/* Customer Name */}
                      <td className="px-6 py-4 align-top">
                        <div className="font-bold text-slate-900 text-[13px] uppercase">{ord.customerName}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">{ord.id}</div>
                      </td>

                      {/* Products & Qty */}
                      <td className="px-6 py-4 align-top">
                        <div className="flex flex-wrap gap-1.5 max-w-md">
                          {(ord.items || []).map((it, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/80 text-xs font-semibold text-slate-800"
                            >
                              <span>{it.productName}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#2B2640] text-white text-[10px] font-bold">
                                × {it.quantity}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* Status Pill */}
                      <td className="px-6 py-4 align-top whitespace-nowrap">
                        {isDelivered ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
                            <span>✓</span> Delivered
                          </span>
                        ) : ord.status === 'PACKED' ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-900 text-xs font-bold">
                            <span>✓</span> Packed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2B2640] text-white text-xs font-bold">
                            Assigned
                          </span>
                        )}
                      </td>

                      {/* 4 Action Buttons (Standard Minimal Monochrome Icons) */}
                      <td className="px-6 py-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {/* 1. Order Created (Ticked Automatically) */}
                          <button
                            type="button"
                            onClick={() => handleStatusChange(ord, 'ASSIGNED')}
                            disabled={isBusy}
                            title="Order Created & Assigned"
                            className="px-2.5 py-1.5 rounded-xl text-xs font-bold border bg-[#2B2640] text-white border-[#2B2640] transition-colors flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                            </svg>
                            <span className="hidden xl:inline">Created</span>
                          </button>

                          {/* 2. Packed Action */}
                          <button
                            type="button"
                            onClick={() => handleStatusChange(ord, 'PACKED')}
                            disabled={isBusy}
                            title="Mark as Packed"
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 disabled:opacity-50 ${
                              isPackedOrBeyond
                                ? 'bg-amber-400 text-slate-900 border-amber-500 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-amber-400 hover:bg-amber-50'
                            }`}
                          >
                            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                            </svg>
                            <span className="hidden xl:inline">Packed</span>
                          </button>

                          {/* 3. Delivered Action */}
                          <button
                            type="button"
                            onClick={() => handleStatusChange(ord, 'DELIVERED')}
                            disabled={isBusy}
                            title="Mark as Delivered"
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 disabled:opacity-50 ${
                              isDelivered
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-500 hover:bg-emerald-50'
                            }`}
                          >
                            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1" />
                            </svg>
                            <span className="hidden xl:inline">Delivered</span>
                          </button>

                          {/* 4. Office-Only Delete Action */}
                          <button
                            type="button"
                            onClick={() => setOrderToDelete(ord)}
                            disabled={isBusy}
                            title="Delete Order (Removes from Agent App)"
                            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors flex items-center justify-center disabled:opacity-50"
                          >
                            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {orderToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 animate-in fade-in duration-150">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={!isDeleting ? () => setOrderToDelete(null) : undefined}
          ></div>
          <div className="bg-white rounded-[2rem] p-8 max-w-sm w-full relative z-10 shadow-2xl">
            <div className="text-center">
              <div className="w-14 h-14 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">Delete Delivery Order?</h3>
              <p className="text-sm text-slate-500 mb-6 leading-relaxed">
                This will permanently cancel the order for <strong className="text-slate-900">{orderToDelete.customerName}</strong> and remove it immediately from <strong className="text-slate-900">{orderToDelete.agentName}</strong>&apos;s app.
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setOrderToDelete(null)}
                  disabled={isDeleting}
                  className="flex-1 py-3 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  className="flex-1 py-3 rounded-xl text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 transition-colors disabled:opacity-60"
                >
                  {isDeleting ? 'Deleting...' : 'Delete Order'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
