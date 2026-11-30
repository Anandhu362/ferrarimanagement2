// frontend/src/pages/tally/TallyDashboard.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import tallyApi from '../../config/tallyApi';
import { useTallyAuth } from '../../context/TallyAuthContext';
import PremiumDropdown from '../../components/shared/PremiumDropdown';
import SyncStatusCard from '../../components/tally/SyncStatusCard';
import CompanyInfoCard from '../../components/tally/CompanyInfoCard';
import TallyAuditData from '../../components/tally/TallyAuditData';

const SELECTED_BRANCH_KEY = 'tally_selected_branch';

export default function TallyDashboard() {
  const { admin, logout } = useTallyAuth();
  const navigate = useNavigate();

  // Branches come from Firestore (the DB), NOT from Tally.
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState(null); // { id, customer_name, branchName }

  // Per-branch Tally address map { branchId: tallyUrl }.
  const [connectors, setConnectors] = useState({});
  const [tallyUrlInput, setTallyUrlInput] = useState('http://localhost:9000');
  const [savingConnector, setSavingConnector] = useState(false);

  // Tally connectivity for the selected branch's device.
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Current Tally company profile (loaded on demand).
  const [company, setCompany] = useState(null);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [companyLoaded, setCompanyLoaded] = useState(false);
  const [error, setError] = useState('');

  const handleLogout = () => { logout(); navigate('/tallydashboard'); };

  // Ping the selected branch's configured Tally.
  const checkConnection = useCallback(async (branchId) => {
    setStatusLoading(true);
    try {
      const res = await tallyApi.get('/api/tally/status', { params: { branchId } });
      setStatus(res.data);
    } catch (e) {
      if (e?.response) {
        setStatus({ reachable: false, message: e.response.data?.message || `Backend error ${e.response.status}` });
      } else {
        setStatus({
          reachable: false,
          backendDown: true,
          message: 'Cannot reach the backend API server. Make sure it is running (port 8080).',
        });
      }
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const selectBranch = useCallback((b, connMap) => {
    setBranch(b);
    setCompany(null);
    setCompanyLoaded(false);
    setError('');
    try { localStorage.setItem(SELECTED_BRANCH_KEY, b.id); } catch (_) { /* noop */ }
    const map = connMap || connectors;
    setTallyUrlInput(map[b.id] || 'http://localhost:9000');
    checkConnection(b.id);
  }, [connectors, checkConnection]);

  // Load branches (de-duplicated) + connector map, then restore last selection.
  const bootstrap = useCallback(async () => {
    try {
      const [bRes, cRes] = await Promise.all([
        tallyApi.get('/api/tally/branches'),
        tallyApi.get('/api/tally/connectors'),
      ]);
      const seen = new Set();
      const list = [];
      for (const b of bRes.data?.branches || []) {
        const key = (b.branchName || '').toLowerCase().trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        list.push({ id: b.id, customer_name: b.branchName, branchName: b.branchName });
      }
      setBranches(list);
      const connMap = cRes.data?.connectors || {};
      setConnectors(connMap);

      // Restore the previously selected branch for this browser/machine.
      let savedId = null;
      try { savedId = localStorage.getItem(SELECTED_BRANCH_KEY); } catch (_) { /* noop */ }
      const saved = savedId && list.find((x) => x.id === savedId);
      if (saved) selectBranch(saved, connMap);
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to load branches.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveConnector = useCallback(async () => {
    if (!branch) return;
    setSavingConnector(true);
    setError('');
    try {
      await tallyApi.post('/api/tally/connectors', { branchId: branch.id, tallyUrl: tallyUrlInput.trim() });
      setConnectors((m) => ({ ...m, [branch.id]: tallyUrlInput.trim() }));
      await checkConnection(branch.id);
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to save Tally address.');
    } finally {
      setSavingConnector(false);
    }
  }, [branch, tallyUrlInput, checkConnection]);

  // Load Data -> fetch the selected branch's Tally company details.
  const loadCompanyInfo = useCallback(async () => {
    if (!branch) { setError('Select a branch first.'); return; }
    setCompanyLoading(true);
    setError('');
    try {
      const res = await tallyApi.get('/api/tally/company-info', { params: { branchId: branch.id } });
      setCompany(res.data?.company || null);
      setCompanyLoaded(true);
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to fetch company details from Tally.');
      setCompany(null);
      setCompanyLoaded(false);
    } finally {
      setCompanyLoading(false);
    }
  }, [branch]);

  useEffect(() => { bootstrap(); }, [bootstrap]);

  const connected = status?.reachable;
  const hasConnector = branch ? !!connectors[branch.id] : false;

  return (
    <div className="min-h-screen bg-brand-bg font-sans antialiased">
      {/* HEADER */}
      <header className="bg-brand-dark text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white rounded-xl flex items-center justify-center">
              <span className="text-sm font-bold text-brand-dark">FF</span>
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight leading-none">Tally Monitoring</h1>
              <p className="text-[11px] text-white/50 mt-0.5">Admin Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:block text-sm text-white/70">{admin?.email || 'admin'}</span>
            <button
              onClick={handleLogout}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-white/10 hover:bg-white/20 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* SYNC STATUS */}
        <SyncStatusCard
          status={status}
          loading={statusLoading}
          branchName={branch?.branchName}
          onRefresh={branch ? () => checkConnection(branch.id) : undefined}
        />

        {/* CONTROLS — branch + Load Data (no dates) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Branch</label>
              <PremiumDropdown
                options={branches}
                value={branch}
                onChange={(b) => selectBranch(b)}
                placeholder="Select branch"
              />
              {branch && (
                <div className="mt-2 flex items-center gap-2 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${
                    statusLoading ? 'bg-amber-400' : connected ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}></span>
                  <span className={statusLoading ? 'text-amber-600' : connected ? 'text-emerald-600' : 'text-rose-600'}>
                    {statusLoading
                      ? 'Checking Tally…'
                      : connected
                        ? 'Tally connected'
                        : status?.backendDown
                          ? 'Backend not running'
                          : status?.notConfigured
                            ? 'Tally address not set for this branch'
                            : 'Tally not reachable'}
                  </span>
                </div>
              )}
            </div>

            <button
              onClick={loadCompanyInfo}
              disabled={companyLoading || !branch || !connected}
              title={!branch ? 'Select a branch' : !connected ? 'Tally not reachable' : 'Load company details'}
              className="w-full py-3.5 rounded-2xl font-medium bg-brand-dark text-white hover:bg-[#1E1A2F] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {companyLoading ? 'Loading…' : 'Load Data'}
            </button>
          </div>

          {/* Per-branch Tally address config */}
          {branch && (
            <div className="mt-4 pt-4 border-t border-slate-100">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Tally address for {branch.branchName}
                {hasConnector ? '' : ' (not set yet)'}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={tallyUrlInput}
                  onChange={(e) => setTallyUrlInput(e.target.value)}
                  placeholder="http://localhost:9000"
                  className="flex-1 px-4 py-2.5 bg-brand-bg border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-dark/20 focus:border-brand-dark"
                />
                <button
                  onClick={saveConnector}
                  disabled={savingConnector || !tallyUrlInput.trim()}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium bg-brand-light/10 text-brand-dark border border-brand-light/30 hover:bg-brand-light/20 transition-colors disabled:opacity-50"
                >
                  {savingConnector ? 'Saving…' : 'Save & Connect'}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Where this branch's TallyPrime gateway is reachable from the server. On the branch's own PC this is <span className="font-mono">http://localhost:9000</span>.
              </p>
            </div>
          )}
        </div>

        {error && (
          <div className="p-4 bg-red-50 text-red-700 text-sm rounded-2xl border border-red-100">{error}</div>
        )}

        {/* COMPANY DETAILS */}
        <CompanyInfoCard company={company} loading={companyLoading} loaded={companyLoaded} />

        {/* STAGE 1: categorized audit data (sync + tabs) */}
        {branch && (
          <TallyAuditData branchId={branch.id} branchName={branch.branchName} connected={connected} />
        )}
      </main>
    </div>
  );
}
