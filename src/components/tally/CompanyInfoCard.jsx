// frontend/src/components/tally/CompanyInfoCard.jsx
import React from 'react';

function Row({ label, value }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{label}</span>
      <span className="text-sm font-medium text-slate-900">{value}</span>
    </div>
  );
}

export default function CompanyInfoCard({ company, loading, loaded }) {
  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400 shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
        Fetching company details from TallyPrime…
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-400 shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
        Click <span className="font-semibold text-slate-600">Load Data</span> to fetch the current Tally company details.
      </div>
    );
  }
  if (!company) return null;

  const address = Array.isArray(company.address) ? company.address.filter(Boolean).join(', ') : company.address;
  const location = [company.state, company.country, company.pincode].filter(Boolean).join(', ');

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_2px_12px_rgb(0,0,0,0.03)]">
      {/* Banner */}
      <div className="bg-brand-dark text-white px-6 py-5">
        <p className="text-[11px] font-semibold text-white/50 uppercase tracking-wider">Tally Company</p>
        <h2 className="text-2xl font-semibold tracking-tight mt-1">{company.name || '—'}</h2>
        {company.financialYearFrom && (
          <p className="text-sm text-white/60 mt-1">
            FY {company.financialYearFrom} → {company.financialYearTo}
          </p>
        )}
      </div>

      {/* Details grid */}
      <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <Row label="Company Name" value={company.name} />
        <Row label="Mailing Name" value={company.mailingName} />
        <Row label="Company Number" value={company.companyNumber} />
        <Row label="Address" value={address} />
        <Row label="Location" value={location} />
        <Row label="State" value={company.state} />
        <Row label="Country" value={company.country} />
        <Row label="Pincode" value={company.pincode} />
        <Row label="Phone" value={company.phone} />
        <Row label="Email" value={company.email} />
        <Row label="Books From" value={company.booksFrom} />
        <Row label="Financial Year" value={company.financialYearFrom ? `${company.financialYearFrom} → ${company.financialYearTo}` : ''} />
        <Row label="GST Number" value={company.gstNumber} />
        <Row label="Tax Number" value={company.taxNumber} />
      </div>
    </div>
  );
}
