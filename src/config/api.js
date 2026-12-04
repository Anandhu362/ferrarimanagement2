import axios from 'axios';
import { auth } from './firebase';

// Create a central instance
const api = axios.create({
  // This automatically uses your Cloud Run URL in production, and localhost locally!
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080',
  timeout: 60000, // ✅ Fix: Give the backend up to 60 seconds to process massive batches
  headers: {
    'Content-Type': 'application/json',
  },
});

// ✅ Interceptor: Dynamically retrieve and pass fresh Firebase ID tokens to the backend
api.interceptors.request.use(async (config) => {
  try {
    let token = null;
    if (auth && auth.currentUser) {
      token = await auth.currentUser.getIdToken(/* forceRefresh */ false);
      localStorage.setItem('firebase_token', token);
    } else {
      token = localStorage.getItem('firebase_token');
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (err) {
    console.warn('[API Interceptor] Failed to retrieve fresh auth token:', err.message);
    const cachedToken = localStorage.getItem('firebase_token');
    if (cachedToken) {
      config.headers.Authorization = `Bearer ${cachedToken}`;
    }
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

// ✅ Centralized endpoint dictionary for clean referencing across frontend services
export const ENDPOINTS = {
  CUSTOMERS: '/api/customers',
  ORDERS: '/api/orders',       // Note: Mass Excel-style delivery uses /api/orders/bulk-excel
  INVENTORY: '/api/inventory',
  DASHBOARD: '/api/dashboard',
  BULK_HISTORY: '/api/orders/bulk-history',
  BULK_UPDATE: '/api/orders/bulk-excel/update',
  // DISPATCH endpoint removed as part of the Delivery Form Gen architectural pivot
  
  // ✅ NEW: Reserve Vault Endpoints
  RESERVE_REVERSAL: '/api/reserve/reverse-inflow',

  // ✅ NEW: Mail Configuration Endpoints
  MAIL_CONFIG: '/api/mail-config',
};

// ----------------------------------------------------------------------
// ✅ MASTER LEDGER LOGGING & EDITING
// ----------------------------------------------------------------------

// Comprehensive Inflow Edit (Triggers Backend Audit Log)
export const editInflowRecord = async (branchId, recordId, payload) => {
  return await api.patch(`/api/ledger/edit/inflow/${encodeURIComponent(branchId)}/${encodeURIComponent(recordId)}`, payload);
};

// Comprehensive Expense Edit (Triggers Backend Audit Log)
export const editExpenseRecord = async (branchId, recordId, payload) => {
  return await api.patch(`/api/ledger/edit/expense/${encodeURIComponent(branchId)}/${encodeURIComponent(recordId)}`, payload);
};

// Toggle Master Ledger Audit Tick (isNoted)
export const toggleLedgerNotedRecord = async (branchId, recordId, isNoted) => {
  return await api.patch(`/api/logs/${encodeURIComponent(branchId)}/${encodeURIComponent(recordId)}/toggle-noted`, { isNoted });
};

// ----------------------------------------------------------------------
// PRE-EXISTING ENDPOINTS
// ----------------------------------------------------------------------

// ✅ NEW: Exported API function to handle the Reserve Inflow Reversal
export const reverseReserveInflow = async (payload) => {
  return await api.post(ENDPOINTS.RESERVE_REVERSAL, payload);
};

// ✅ UPDATED: Exported API function to fetch the bank closing balance for a specific date
export const getBankBalanceForDate = async (branchId, date) => {
  return await api.get('/api/vault/closing-balance', { 
    params: { branchId, date } 
  });
};

// ✅ NEW: Exported API function to trigger a manual WhatsApp document expiry alert
export const sendManualEmployeeAlert = async (branchId, employeeId) => {
  return await api.post(`/api/employees/${branchId}/alert/${employeeId}`);
};

// ✅ NEW: Exported API function to handle updating employee compliance documents
export const updateEmployeeDocuments = async (branchId, employeeId, payload) => {
  return await api.patch(`/api/employees/${encodeURIComponent(branchId)}/${encodeURIComponent(employeeId)}`, payload);
};

// ✅ NEW: Exported API function to delete an employee record
export const deleteEmployee = async (branchId, employeeId) => {
  return await api.delete(`/api/employees/${encodeURIComponent(branchId)}/${encodeURIComponent(employeeId)}`);
};

// ----------------------------------------------------------------------
// ✅ NEW: Vehicle Fleet Tracking API Helpers
// ----------------------------------------------------------------------

export const getVehicles = async (branchId) => {
  return await api.get(`/api/vehicles/${encodeURIComponent(branchId)}`);
};

export const addVehicle = async (branchId, payload) => {
  return await api.post(`/api/vehicles/${encodeURIComponent(branchId)}`, payload);
};

export const updateVehicleDocuments = async (branchId, vehicleId, payload) => {
  return await api.patch(`/api/vehicles/${encodeURIComponent(branchId)}/${encodeURIComponent(vehicleId)}`, payload);
};

export const deleteVehicle = async (branchId, vehicleId) => {
  return await api.delete(`/api/vehicles/${encodeURIComponent(branchId)}/${encodeURIComponent(vehicleId)}`);
};

export const sendManualVehicleAlert = async (branchId, vehicleId) => {
  return await api.post(`/api/vehicles/${encodeURIComponent(branchId)}/alert/${encodeURIComponent(vehicleId)}`);
};

// ----------------------------------------------------------------------
// ✅ NEW: Procurement Delivery Orders & Agent Dispatch API Helpers
// ----------------------------------------------------------------------

export const getBranchAgentsForOrders = async (branchId) => {
  return await api.get(`/api/delivery-orders/${encodeURIComponent(branchId)}/agents`);
};

export const createDeliveryOrder = async (branchId, payload) => {
  return await api.post(`/api/delivery-orders/${encodeURIComponent(branchId)}`, payload);
};

export const getBranchDeliveryOrders = async (branchId, params = {}) => {
  return await api.get(`/api/delivery-orders/${encodeURIComponent(branchId)}`, { params });
};

export const getAgentDeliveryOrders = async (branchId) => {
  return await api.get(`/api/delivery-orders/${encodeURIComponent(branchId)}/my-orders`);
};

export const updateDeliveryOrderStatus = async (branchId, orderId, status) => {
  return await api.patch(
    `/api/delivery-orders/${encodeURIComponent(branchId)}/${encodeURIComponent(orderId)}/status`,
    { status }
  );
};

export const deleteDeliveryOrder = async (branchId, orderId) => {
  return await api.delete(
    `/api/delivery-orders/${encodeURIComponent(branchId)}/${encodeURIComponent(orderId)}`
  );
};

// ----------------------------------------------------------------------
// ✅ NEW: Mail Configuration API Helpers
// ----------------------------------------------------------------------

export const getMailConfig = async (branchId) => {
  return await api.get(`${ENDPOINTS.MAIL_CONFIG}/${encodeURIComponent(branchId)}`);
};

export const saveMailConfig = async (branchId, payload) => {
  return await api.post(`${ENDPOINTS.MAIL_CONFIG}/${encodeURIComponent(branchId)}`, payload);
};

export const testMailConfig = async (branchId) => {
  return await api.post(`${ENDPOINTS.MAIL_CONFIG}/${encodeURIComponent(branchId)}/test`);
};

export default api;