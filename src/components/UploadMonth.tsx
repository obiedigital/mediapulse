import { useState } from 'react';
import { parseCsv, type ParseResult } from '../data/parse';
import { reconciliation } from '../data/bases';
import { BRANDS, REQUIRED_COLUMNS, type Brand, type ChartTotals } from '../data/types';
import { useData } from '../state/DataContext';
import { fmtMonth, fmtP, fmtPctSigned } from '../lib/format';

export function UploadMonth() {
  const { months, rows, addUpload, uploads, clearUploads } = useData();
  const [file, setFile] = useState<string | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [charts, setCharts] = useState<Record<string, Partial<Record<Brand, string>>>>({});
  const [done, setDone] = useState<string | null>(null);

  const newMonths = result ? [...new Set(result.rows.map((r) => r.month))].sort() : [];
  const overlap = newMonths.filter((m) => months.includes(m));
  const valid = !!result && !result.missingColumns.length && !result.errors.length && result.rows.length > 0 && !overlap.length;

  const onFile = async (f: File | undefined) => {
    setDone(null);
    if (!f) return;
    const text = await f.text();
    setFile(f.name);
    setResult(parseCsv(text, f.name, 100000 * (uploads.length + 1)));
    setCharts({});
  };

  const chartTotals: ChartTotals = {};
  for (const m of newMonths) {
    const c = charts[m];
    if (c && BRANDS.every((b) => c[b] !== undefined && c[b] !== '' && Number.isFinite(Number(c[b])))) {
      chartTotals[m] = { Orange: Number(c.Orange), Mascom: Number(c.Mascom), BTC: Number(c.BTC) };
    }
  }
  const recon = valid ? reconciliation(result!.rows, chartTotals, newMonths) : [];

  return (
    <div className="rounded-lg border border-neutral-200 p-5 sm:p-6">
      <h2 className="text-base font-semibold text-ink">Add a month</h2>
      <p className="mt-1 max-w-3xl text-sm text-neutral-700">
        Upload a CSV with the same {REQUIRED_COLUMNS.length} columns as the base file. The data stays in this browser only (saved locally so it survives a refresh) and is never sent anywhere. Enter the report&rsquo;s chart totals if you have them; without them the Charts basis shows n/a for that month.
      </p>
      <label className="mt-4 inline-flex cursor-pointer items-center gap-3 rounded-md border border-ink px-3 py-2 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-orange">
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        Choose CSV file
      </label>
      {file && <span className="ml-3 text-sm text-neutral-700">{file}</span>}

      <div aria-live="polite">
        {result && (
          <div className="mt-4 space-y-3 text-sm">
            {result.missingColumns.length > 0 && (
              <p className="rounded-md border border-[#C0261B] bg-[#FDF2F1] px-3 py-2 text-[#8A1A12]">Missing columns: {result.missingColumns.join(', ')}. Nothing was added.</p>
            )}
            {result.extraColumns.length > 0 && <p className="text-neutral-700">Extra columns ignored: {result.extraColumns.join(', ')}.</p>}
            {result.errors.length > 0 && (
              <div className="rounded-md border border-[#C0261B] bg-[#FDF2F1] px-3 py-2 text-[#8A1A12]">
                <p className="font-semibold">{result.errors.length} problem{result.errors.length > 1 ? 's' : ''} found:</p>
                <ul className="mt-1 list-disc pl-5">{result.errors.slice(0, 10).map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {overlap.length > 0 && (
              <p className="rounded-md border border-[#C0261B] bg-[#FDF2F1] px-3 py-2 text-[#8A1A12]">
                {overlap.map((m) => fmtMonth(m)).join(', ')} already in the dataset. Upload only new months so nothing is counted twice.
              </p>
            )}
            {!result.missingColumns.length && !result.errors.length && !overlap.length && (
              <p className="text-neutral-800">Columns valid. {result.rows.length} rows for {newMonths.map((m) => fmtMonth(m)).join(', ')}. Flagged rows: {result.rows.filter((r) => r.quality_flag).length}. Rows with a date that does not match the month: {result.rows.filter((r) => r.dateMismatch).length}.</p>
            )}
          </div>
        )}
      </div>

      {valid && (
        <>
          <fieldset className="mt-5">
            <legend className="text-sm font-semibold text-ink">Chart totals from the report (optional)</legend>
            {newMonths.map((m) => (
              <div key={m} className="mt-2 flex flex-wrap items-end gap-3">
                <span className="w-24 text-sm text-neutral-700">{fmtMonth(m)}</span>
                {BRANDS.map((b) => (
                  <label key={b} className="flex flex-col gap-1 text-xs text-neutral-700">
                    {b}
                    <input
                      inputMode="decimal"
                      className="w-32 rounded-md border border-neutral-300 px-2 py-1 text-sm tabular"
                      value={charts[m]?.[b] ?? ''}
                      onChange={(e) => setCharts((c) => ({ ...c, [m]: { ...c[m], [b]: e.target.value.replace(/[^0-9.]/g, '') } }))}
                    />
                  </label>
                ))}
              </div>
            ))}
          </fieldset>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <caption className="mb-2 text-left text-sm font-semibold text-ink">Reconciliation for the new month</caption>
              <thead><tr className="border-b border-neutral-200 text-left text-xs text-neutral-600">
                <th scope="col" className="py-1.5">Month</th><th scope="col">Brand</th>
                <th scope="col" className="text-right">Tables</th><th scope="col" className="text-right">Charts</th><th scope="col" className="text-right">Adjusted</th>
                <th scope="col" className="text-right">Charts vs tables</th><th scope="col" className="text-right">Adjusted vs tables</th>
              </tr></thead>
              <tbody>
                {recon.map((r) => (
                  <tr key={r.month + r.brand} className="border-b border-neutral-100">
                    <td className="py-1.5">{fmtMonth(r.month)}</td><td>{r.brand}</td>
                    <td className="text-right tabular">{fmtP(r.tables, 2)}</td>
                    <td className="text-right tabular">{fmtP(r.charts, 2)}</td>
                    <td className="text-right tabular">{fmtP(r.adjusted, 2)}</td>
                    <td className="text-right tabular">{r.chartsVsTables === null ? 'n/a' : `${fmtP(r.chartsVsTables, 2)} (${fmtPctSigned(r.chartsVsTablesPct)})`}</td>
                    <td className="text-right tabular">{fmtP(r.adjustedVsTables, 2)} ({fmtPctSigned(r.adjustedVsTablesPct)})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="mt-4 rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            onClick={() => {
              addUpload({ name: file ?? 'upload.csv', rows: result!.rows, chartTotals });
              setDone(`Added ${result!.rows.length} rows for ${newMonths.map((m) => fmtMonth(m)).join(', ')}. Widen the month filter to include them.`);
              setResult(null);
              setFile(null);
            }}
          >
            Add to dataset
          </button>
        </>
      )}
      {done && <p className="mt-3 text-sm font-medium text-[#1E7B34]" role="status">{done}</p>}

      {uploads.length > 0 && (
        <div className="mt-5 border-t border-neutral-100 pt-4 text-sm text-neutral-800">
          <p>Uploaded in this browser: {uploads.map((u) => `${u.name} (${u.rows.length} rows)`).join(', ')}. Total rows now {rows.length}.</p>
          <button type="button" onClick={clearUploads} className="mt-2 rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:border-ink">Remove uploaded months</button>
        </div>
      )}
    </div>
  );
}
