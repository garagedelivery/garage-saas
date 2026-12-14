'use client';
import { useState } from 'react';

type Out = {
  hours: number; low_hours: number; high_hours: number;
  reasoning: string; cached: boolean;
  parts: { description: string; part_number?: string; qty: number }[];
};

// The guide fills the hours box; it never writes a line by itself. That is
// deliberate -- the advisor has to look at the number before it becomes a
// price the shop is held to.
export default function LaborGuide({
  jobId, jobTitle, vehicle,
}: {
  jobId: string; jobTitle: string;
  vehicle: { year: number | null; make: string; model: string; engine: string };
}) {
  const [out, setOut] = useState<Out | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function ask() {
    setBusy(true); setErr(''); setOut(null);
    try {
      const r = await fetch('/api/labor-guide', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...vehicle, job: jobTitle, job_id: jobId }),
      });
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? 'Could not estimate.');
      else setOut(j);
    } catch {
      setErr('Could not reach the labour guide.');
    } finally {
      setBusy(false);
    }
  }

  function useHours(h: number) {
    const form = document.getElementById(`labor-${jobId}`) as HTMLFormElement | null;
    if (!form) return;
    (form.elements.namedItem('hours') as HTMLInputElement).value = String(h);
    (form.elements.namedItem('description') as HTMLInputElement).value = jobTitle;
    (form.elements.namedItem('source') as HTMLInputElement).value = 'ai_guide';
    (form.elements.namedItem('hours') as HTMLInputElement).focus();
  }

  return (
    <div style={{ marginTop: 10 }}>
      <button type="button" onClick={ask} disabled={busy}
              className="btn-quiet btn-sm">
        {busy ? 'Estimating…' : 'Suggest labour time'}
      </button>

      {err && <p className="err small" style={{ marginTop: 8 }}>{err}</p>}

      {out && (
        <div className="note small" style={{ marginTop: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            <strong style={{ fontSize: 17 }}>{out.hours} hr</strong>
            <span className="muted">
              range {out.low_hours}–{out.high_hours} hr
              {out.cached && ' · cached'}
            </span>
            <button type="button" className="btn-sm btn-accent"
                    onClick={() => useHours(out.hours)}>
              Use {out.hours} hr
            </button>
          </div>
          <p style={{ margin: '8px 0 0' }}>{out.reasoning}</p>
          {out.parts?.length > 0 && (
            <p style={{ margin: '6px 0 0' }}>
              <strong>Usually needs:</strong>{' '}
              {out.parts.map((p) =>
                `${p.qty}× ${p.description}${p.part_number ? ` (${p.part_number})` : ''}`
              ).join(', ')}
            </p>
          )}
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
            An estimate, not a licensed labour guide. Check it before it goes
            to the customer — you are held to the number you quote.
          </p>
        </div>
      )}
    </div>
  );
}
