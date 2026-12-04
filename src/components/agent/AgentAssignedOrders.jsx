// frontend/src/components/agent/AgentAssignedOrders.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { ref, onValue } from 'firebase/database';
import { Preferences } from '@capacitor/preferences';
import { auth, rtdb } from '../../config/firebase';
import { getAgentDeliveryOrders, updateDeliveryOrderStatus } from '../../config/api';

const toSafeRtdbKey = (str, isBranch = false) => {
  let clean = String(str || '').trim().replace(/[.#$[\]/]/g, '_');
  if (isBranch) {
    clean = clean.toLowerCase();
    if (clean === 'sharjah') clean = 'sharjha';
  }
  return clean;
};

const formatOrderDate = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function AgentAssignedOrders() {
  const [branchId, setBranchId] = useState(null);
  const [agentUid, setAgentUid] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [newOrderBanner, setNewOrderBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Resolve branchId & authenticated agent UID
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const { value: prefBranch } = await Preferences.get({ key: 'active_branch' });
        let branch = prefBranch || localStorage.getItem('active_branch') || localStorage.getItem('activeBranch');
        if (branch) {
          try {
            const parsed = JSON.parse(branch);
            branch = parsed?.id || parsed?.branchId || parsed;
          } catch (_) {
            // Plain string
          }
          if (typeof branch === 'string') {
            branch = branch.replace(/['"]+/g, '');
          }
        }

        const uid = auth.currentUser?.uid || null;
        if (mounted) {
          setBranchId(branch || null);
          setAgentUid(uid);
          if (!branch) setLoading(false);
        }
      } catch (err) {
        console.error('Error initializing agent orders:', err);
        if (mounted) setLoading(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, []);

  const fetchMyOrders = useCallback(async (targetBranch, silent = false) => {
    if (!targetBranch) return;
    if (!silent) setLoading(true);
    try {
      const res = await getAgentDeliveryOrders(targetBranch);
      if (res.data?.success) {
        setOrders(res.data.data || []);
        setErrorMsg('');
      }
    } catch (err) {
      console.error('Failed to load assigned orders:', err);
      if (!silent) setErrorMsg('Could not load assigned orders.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (branchId) {
      fetchMyOrders(branchId);
    }
  }, [branchId, fetchMyOrders]);

  // Zero-Polling, Zero-Extra-Read Instant RTDB Listener for New Assignments, Status Updates & Office Deletions
  useEffect(() => {
    if (!branchId || !agentUid || !rtdb) return;

    const safeBranch = toSafeRtdbKey(branchId, true);
    const safeAgent = toSafeRtdbKey(agentUid, false);
    const signalRef = ref(rtdb, `order_signals/${safeBranch}/agents/${safeAgent}/lastUpdated`);
    let isInitial = true;

    const unsubscribe = onValue(
      signalRef,
      (snapshot) => {
        if (isInitial) {
          isInitial = false;
          return;
        }
        if (!snapshot.exists()) return;
        const data = snapshot.val();

        if (data?.action === 'ASSIGNED') {
          setNewOrderBanner({
            customerName: data.customerName || 'New Customer',
            totalProducts: data.totalProducts || 1
          });
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate([150, 80, 150]);
            } catch (_) {}
          }
          setTimeout(() => setNewOrderBanner(null), 8000);

          if (data.order) {
            setOrders((prev) =>
              prev.some((o) => o.id === data.order.id) ? prev : [data.order, ...prev]
            );
            return;
          }
        }

        if (data?.action === 'STATUS_UPDATED' && data.orderId && data.status) {
          setOrders((prev) =>
            prev.map((o) => (o.id === data.orderId ? { ...o, status: data.status } : o))
          );
          return;
        }

        if (data?.action === 'DELETED' && data.orderId) {
          setOrders((prev) => prev.filter((o) => o.id !== data.orderId));
          return;
        }

        fetchMyOrders(branchId, true);
      },
      (err) => {
        console.warn('[AgentAssignedOrders] RTDB live sync warning:', err.message);
      }
    );

    return () => unsubscribe();
  }, [branchId, agentUid, fetchMyOrders]);

  const handleStatusUpdate = async (order, nextStatus) => {
    if (!branchId || updatingOrderId) return;
    setUpdatingOrderId(order.id);
    try {
      const res = await updateDeliveryOrderStatus(branchId, order.id, nextStatus);
      if (res.data?.success) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o))
        );
      }
    } catch (err) {
      console.error('Driver status update failed:', err);
      alert(err.response?.data?.message || 'Failed to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">
            Assigned Delivery Orders
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Tap an order to view items to load onto your vehicle.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchMyOrders(branchId)}
          className="text-xs font-bold text-[#2B2640] bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* Live New Order Notification Banner */}
      {newOrderBanner && (
        <div className="p-4 rounded-2xl bg-[#2B2640] text-white shadow-md flex items-center justify-between gap-3 animate-in slide-in-from-top-2 fade-in duration-200">
          <div className="flex items-center gap-3">
            <span className="text-lg">🔔</span>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                New Order Assigned
              </div>
              <div className="text-sm font-bold">
                {newOrderBanner.customerName} ({newOrderBanner.totalProducts}{' '}
                {newOrderBanner.totalProducts === 1 ? 'item' : 'items'})
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNewOrderBanner(null)}
            className="text-white/70 hover:text-white text-xs font-bold px-2 py-1"
          >
            ✕
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-600">
          {errorMsg}
        </div>
      )}

      {/* Orders List */}
      {loading ? (
        <div className="p-8 text-center text-sm text-slate-400 font-medium bg-slate-50 rounded-2xl border border-slate-100">
          Syncing assigned orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-100">
          <div className="text-2xl mb-2">📦</div>
          <p className="text-sm font-semibold text-slate-700">No Assigned Orders</p>
          <p className="text-xs text-slate-400 mt-1">
            Orders dispatched to you by the branch office will appear here instantly.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => {
            const isExpanded = expandedOrderId === ord.id;
            const isPacked = ord.status === 'PACKED';
            const isDelivered = ord.status === 'DELIVERED';
            const isBusy = updatingOrderId === ord.id;

            return (
              <div
                key={ord.id}
                className={`bg-white rounded-2xl border transition-all overflow-hidden shadow-xs ${
                  isDelivered
                    ? 'border-emerald-200'
                    : isPacked
                      ? 'border-amber-300'
                      : 'border-slate-200'
                }`}
              >
                {/* Order Summary Row (Tap to expand vehicle loading checklist) */}
                <button
                  type="button"
                  onClick={() => setExpandedOrderId(isExpanded ? null : ord.id)}
                  className="w-full p-4 text-left flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm uppercase truncate">
                        {ord.customerName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                      <span>{formatOrderDate(ord.orderDate)}</span>
                      <span>·</span>
                      <span className="font-semibold text-[#2B2640]">
                        {ord.totalProducts} {ord.totalProducts === 1 ? 'Product' : 'Products'} (Qty: {ord.totalQuantity})
                      </span>
                    </div>
                  </div>

                  {/* Status Check Mark Indicator */}
                  <div className="flex items-center gap-2 shrink-0">
                    {isDelivered ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
                        <span>✓</span> Delivered
                      </span>
                    ) : isPacked ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400 text-slate-900 text-xs font-bold">
                        <span>✓</span> Packed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#2B2640] text-white text-xs font-bold">
                        Load
                      </span>
                    )}

                    <svg
                      className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </button>

                {/* Expanded Vehicle Loading Checklist & Driver Actions */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/60 space-y-4">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">
                        Items to Load on Vehicle
                      </div>
                      <div className="space-y-1.5">
                        {(ord.items || []).map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between bg-white px-3.5 py-2.5 rounded-xl border border-slate-200/80"
                          >
                            <span className="text-xs font-bold text-slate-800 uppercase">
                              {item.productName}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-lg bg-[#2B2640] text-white text-xs font-bold">
                              Qty: {item.quantity}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Driver Status Action Buttons (No Delete — Office Only) */}
                    <div className="flex gap-2.5">
                      {!isPacked && !isDelivered && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(ord, 'PACKED')}
                          disabled={isBusy}
                          className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold text-xs shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          <span>📦</span>
                          <span>{isBusy ? 'Updating...' : 'Mark as Packed (Loaded on Vehicle)'}</span>
                        </button>
                      )}

                      {isPacked && !isDelivered && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(ord, 'DELIVERED')}
                          disabled={isBusy}
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          <span>🚚</span>
                          <span>{isBusy ? 'Updating...' : 'Mark as Delivered'}</span>
                        </button>
                      )}

                      {isDelivered && (
                        <div className="w-full py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs text-center">
                          ✅ Delivery Confirmed
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
