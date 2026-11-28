// frontend/src/components/tally/SyncStatusCard.jsx
import React from 'react';

export default function SyncStatusCard({ status, loading, branchName, onRefresh }) {
  const reachable = status?.reachable;
  const idle = !branchName && !status;

  let dotClass = 'bg-slate-300';
  let title = 'Select a branch to check Tally';
  if (loading) { dotClass = 'bg-amber-400'; title = 'Checking TallyPrime…'; }
  else if (status) {
    dotClass = reachable ? 'bg-emerald-500' : status.notConfigured ? 'bg-slate-400' : 'bg-rose-500';
    title = reachable
      ? `Tally Connector Live${branchName ? ` · ${branchName}` : ''}`
      : status.backendDown
        ? 'Backend API Not Running'
        : status.notConfigured
          ? `Tally Address Not Set${branchName ? ` · ${branchName}` : ''}`
          : `Tally Unreachable${branchName ? ` · ${branchName}` : ''}`;
  } else if (branchName) {
    title = `${branchName} · not checked yet`;
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_2px_12px_rgb(0,0,0,0.03)] flex items-center justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-3">
        <span className="relative flex h-3 w-3">
          {reachable && !loading && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          )}
          <span className={`relative inline-flex rounded-full h-3 w-3 ${dotClass}`}></span>
        </span>
        <div>
          <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            {title}
            {reachable && status?.via && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
                status.via === 'agent' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
              }`}>
                {status.via === 'agent' ? 'via agent' : 'direct'}
              </span>
            )}
          </p>
          <p className="text-xs text-slate-400 font-light">
            {status && (
              <span className={`font-semibold ${status.agentOnline ? 'text-emerald-600' : 'text-slate-500'}`}>
                {status.agentOnline ? '● agent online' : '○ agent offline'}
              </span>
            )}
            {status && ' · '}
            {status?.via === 'agent' ? 'branch connector agent' : (status?.url || 'http://localhost:9000')}
            {reachable && status?.latencyMs != null && ` · ${status.latencyMs}ms`}
            {reachable && status?.companyCount != null && ` · ${status.companyCount} companies`}
            {!reachable && status?.message && ` · ${status.message}`}
          </p>
        </div>
      </div>
      {onRefresh && (
        <button
          onClick={onRefresh}
          disabled={loading}
          className="px-4 py-2 rounded-xl text-sm font-medium bg-brand-dark text-white hover:bg-[#1E1A2F] transition-colors disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      )}
    </div>
  );
}
