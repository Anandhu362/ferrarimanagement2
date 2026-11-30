// frontend/src/components/tally/TallyAuditData.jsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { startTallySync, getTallyJob, getTallySummary, getTallyCategory } from '../../config/tallyApi';
import TallyStatCard from './TallyStatCard';

const aed = (n) => 'AED ' + new Intl.NumberFormat('en-AE', { maximumFractionDigits: 0 }).format(Number(n || 0));
const num = (n) => new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n || 0));

const TABS = [
  { key: 'inflow', label: 'Inflows' },
  { key: 'expense', label: 'Expenses' },
  { key: 'customer', label: 'Customers' },
  { key: 'vendor', label: 'Vendors' },
];

export default function TallyAuditData({ branchId, branchName, connected }) {
  const [summary, setSummary] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [job, setJob] = useState(null);
  const [tab, setTab] = useState('inflow');
  const [rows, setRows] = useState([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError] = useState('');
  const pollRef = useRef(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await getTallySummary(branchId);
      setSummary(res.data?.summary || null);
    } catch (_) { /* no sync yet */ }
  }, [branchId]);

  const loadTab = useCallback(async (key) => {
    setLoadingRows(true);
    try {
      const res = await getTallyCategory(branchId, key);
      setRows(res.data?.rows || []);
    } catch (e) {
      setRows([]);
    } finally {
      setLoadingRows(false);
    }
  }, [branchId]);

  useEffect(() => {
    setSummary(null); setRows([]); setJob(null);
    if (branchId) loadSummary();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [branchId, loadSummary]);

  useEffect(() => { if (summary) loadTab(tab); }, [tab, summary, loadTab]);

  const runSync = async () => {
    setError(''); setSyncing(true); setJob({ progress: 0, step: 'starting' });
    try {
      const res = await startTallySync(branchId);
      const jobId = res.data?.jobId;
      pollRef.current = setInterval(async () => {
        try {
          const s = await getTallyJob(jobId);
          const j = s.data?.job;
          setJob(j);
          if (j && (j.status === 'completed' || j.status === 'failed')) {
            clearInterval(pollRef.current);
            setSyncing(false);
            if (j.status === 'failed') setError(j.error || 'Sync failed.');
            else { await loadSummary(); await loadTab(tab); }
          }
        } catch (_) { /* keep polling */ }
      }, 2000);
    } catch (e) {
      setSyncing(false);
      setError(e?.response?.data?.message || 'Failed to start sync.');
    }
  };

  const isParty = tab === 'customer' || tab === 'vendor';

  return (
    <div className="space-y-5">
      {/* Sync control */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Audit Data</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Pull & categorize groups, ledgers and vouchers into the analytics store.
              {summary?.lastSyncAt && ` · Last sync ${new Date(summary.lastSyncAt).toLocaleString('en-GB')}`}
            </p>
          </div>
          <button
            onClick={runSync}
            disabled={syncing || !connected}
            title={!connected ? 'Tally not reachable' : 'Pull & categorize'}
            className="px-5 py-2.5 rounded-xl text-sm font-medium bg-brand-dark text-white hover:bg-[#1E1A2F] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {syncing ? 'Syncing…' : 'Sync Full Data'}
          </button>
        </div>

        {syncing && job && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-500 mb-1">
              <span>{job.step || 'working'}…</span><span>{job.progress || 0}%</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-brand-light transition-all duration-500" style={{ width: `${job.progress || 0}%` }} />
            </div>
          </div>
        )}
        {error && <div className="mt-3 p-3 bg-red-50 text-red-700 text-sm rounded-xl border border-red-100">{error}</div>}
      </div>

      {summary && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <TallyStatCard label="Inflows" value={aed(summary.totalInflow)} accent="emerald" />
            <TallyStatCard label="Expenses" value={aed(summary.totalExpense)} accent="rose" />
            <TallyStatCard label="Net" value={aed(summary.net)} accent={summary.net >= 0 ? 'emerald' : 'rose'} />
            <TallyStatCard label="Customers" value={summary.customerCount} accent="brand" />
            <TallyStatCard label="Vendors" value={summary.vendorCount} accent="slate" />
          </div>

          {/* Tabs */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
            <div className="flex border-b border-slate-100">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`px-5 py-3 text-sm font-medium transition-colors ${
                    tab === t.key ? 'text-brand-dark border-b-2 border-brand-dark' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 bg-slate-50/60">
                    {isParty ? (
                      <>
                        <th className="px-5 py-3 font-semibold">Name</th>
                        <th className="px-5 py-3 font-semibold text-right">Outstanding (closing)</th>
                      </>
                    ) : (
                      <>
                        <th className="px-5 py-3 font-semibold">Date</th>
                        <th className="px-5 py-3 font-semibold">Type</th>
                        <th className="px-5 py-3 font-semibold">Party</th>
                        <th className="px-5 py-3 font-semibold text-right">Amount</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRows ? (
                    <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-400">Loading…</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-400">No data. Run a sync.</td></tr>
                  ) : isParty ? (
                    rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-slate-800">{r.name}</td>
                        <td className="px-5 py-3 text-right font-medium text-slate-900">{num(Math.abs(r.closing_balance))}</td>
                      </tr>
                    ))
                  ) : (
                    rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{r.vch_date?.value || r.vch_date || '—'}</td>
                        <td className="px-5 py-3"><span className="px-2 py-0.5 rounded-lg bg-brand-light/10 text-brand-dark text-xs font-medium">{r.vch_type}</span></td>
                        <td className="px-5 py-3 text-slate-700">{r.party || '—'}</td>
                        <td className="px-5 py-3 text-right font-medium text-slate-900">{num(r.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
