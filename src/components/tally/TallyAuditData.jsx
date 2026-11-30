// frontend/src/components/tally/TallyAuditData.jsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { startTallySync, getTallyJob, getTallySummary, getTallyCategory } from '../../config/tallyApi';
import PremiumCalendar from '../shared/PremiumCalendar';
import TallyStatCard from './TallyStatCard';

const aed = (n) => 'AED ' + new Intl.NumberFormat('en-AE', { maximumFractionDigits: 0 }).format(Number(n || 0));
const num = (n) => new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n || 0));
const todayIso = () => new Date().toISOString().slice(0, 10);
const yearAgoIso = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
const firstStr = (v) => (Array.isArray(v) ? v[0] : v) || '';
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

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

  // Date-range picker modal
  const [showRange, setShowRange] = useState(false);
  const [fromDate, setFromDate] = useState(yearAgoIso());
  const [toDate, setToDate] = useState(todayIso());
  const [fromOpen, setFromOpen] = useState(false);
  const [toOpen, setToOpen] = useState(false);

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

  const runSync = async (from, to) => {
    setShowRange(false);
    setError(''); setSyncing(true); setJob({ progress: 0, step: 'starting' });
    try {
      const res = await startTallySync(branchId, from, to);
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
      {/* Date-range picker modal */}
      {showRange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-dark/50 backdrop-blur-sm p-4" onClick={() => setShowRange(false)}>
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-slate-900">Select date range</h3>
            <p className="text-xs text-slate-400 mt-1">Only vouchers in this range are pulled from Tally. Groups &amp; ledgers (masters) are always included.</p>
            <div className="grid grid-cols-2 gap-4 mt-5">
              <div className="relative">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">From</label>
                <button type="button" onClick={() => { setFromOpen((o) => !o); setToOpen(false); }}
                  className="w-full text-left px-4 py-3 bg-brand-bg border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 hover:border-slate-300">
                  {fmtDate(fromDate)}
                </button>
                <PremiumCalendar isOpen={fromOpen} onClose={() => setFromOpen(false)} selectedDate={fromDate} accentColor="brand"
                  onDateSelect={(d) => { setFromDate(firstStr(d)); setFromOpen(false); }}
                  onSelectDate={(d) => { setFromDate(firstStr(d)); setFromOpen(false); }} />
              </div>
              <div className="relative">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">To</label>
                <button type="button" onClick={() => { setToOpen((o) => !o); setFromOpen(false); }}
                  className="w-full text-left px-4 py-3 bg-brand-bg border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 hover:border-slate-300">
                  {fmtDate(toDate)}
                </button>
                <PremiumCalendar isOpen={toOpen} onClose={() => setToOpen(false)} selectedDate={toDate} accentColor="brand"
                  onDateSelect={(d) => { setToDate(firstStr(d)); setToOpen(false); }}
                  onSelectDate={(d) => { setToDate(firstStr(d)); setToOpen(false); }} />
              </div>
            </div>
            {fromDate > toDate && <p className="mt-3 text-xs text-rose-600">From date must be on or before To date.</p>}
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setShowRange(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
              <button onClick={() => runSync(fromDate, toDate)} disabled={!fromDate || !toDate || fromDate > toDate}
                className="px-5 py-2 rounded-xl text-sm font-medium bg-brand-dark text-white hover:bg-[#1E1A2F] disabled:opacity-50 disabled:cursor-not-allowed">
                Start Sync
              </button>
            </div>
          </div>
        </div>
      )}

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
            onClick={() => { setError(''); setShowRange(true); }}
            disabled={syncing || !connected}
            title={!connected ? 'Tally not reachable' : 'Choose a date range and sync'}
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
