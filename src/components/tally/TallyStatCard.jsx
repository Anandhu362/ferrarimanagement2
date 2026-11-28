// frontend/src/components/tally/TallyStatCard.jsx
import React from 'react';

export default function TallyStatCard({ label, value, hint, accent = 'brand' }) {
  const accents = {
    brand: 'text-brand-dark',
    emerald: 'text-emerald-600',
    rose: 'text-rose-600',
    slate: 'text-slate-900',
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{label}</p>
      <p className={`mt-2 text-2xl font-semibold tracking-tight ${accents[accent] || accents.brand}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-400 font-light">{hint}</p>}
    </div>
  );
}
