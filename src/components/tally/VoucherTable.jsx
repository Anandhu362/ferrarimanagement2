// frontend/src/components/tally/VoucherTable.jsx
import React from 'react';

const fmt = (n) =>
  new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(Number(n || 0));

export default function VoucherTable({ rows = [], loading }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">Vouchers (Day Book)</h3>
        <span className="text-xs text-slate-400">{rows.length} records</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 bg-slate-50/60">
              <th className="px-5 py-3 font-semibold">Date</th>
              <th className="px-5 py-3 font-semibold">Type</th>
              <th className="px-5 py-3 font-semibold">Voucher #</th>
              <th className="px-5 py-3 font-semibold">Party</th>
              <th className="px-5 py-3 font-semibold text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">Loading vouchers…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">No vouchers for this range.</td></tr>
            ) : (
              rows.map((v, i) => (
                <tr key={i} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{v.date || '—'}</td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-0.5 rounded-lg bg-brand-light/10 text-brand-dark text-xs font-medium">
                      {v.voucherType || '—'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-600">{v.voucherNumber || '—'}</td>
                  <td className="px-5 py-3 text-slate-700">{v.party || '—'}</td>
                  <td className="px-5 py-3 text-right font-medium text-slate-900 whitespace-nowrap">{fmt(v.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
