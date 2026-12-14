'use client';
import { useState } from 'react';
import { browserDb } from '@/lib/supabase/client';
import { money } from '@/lib/money';

type Job = { id: string; title: string; cents: number };

export default function Approve({
  token, jobs, currency,
}: { token: string; jobs: Job[]; currency: string }) {
  const [keep, setKeep] = useState<string[]>(jobs.map((j) => j.id));
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<'approved' | 'declined' | null>(null);

  const total = jobs.filter((j) => keep.includes(j.id))
    .reduce((s, j) => s + j.cents, 0);

  async function submit(decline = false) {
    if (!decline && !name.trim()) { setErr('Type your name to approve.'); return; }
    setBusy(true); setErr('');
    const sb = browserDb();
    const { error } = decline
      ? await sb.rpc('estimate_decline', { token, reason: '' })
      : await sb.rpc('estimate_approve', {
          token, signed_name: name.trim(),
          keep_job_ids: keep.length === jobs.length ? null : keep,
        });
    setBusy(false);
    if (error) setErr(error.message);
    else setDone(decline ? 'declined' : 'approved');
  }

  if (done === 'approved') {
    return <p className="note" style={{ marginTop: 16 }}>
      <strong>Approved — thank you.</strong> The shop has been told and will
      start on the items you kept.</p>;
  }
  if (done === 'declined') {
    return <p className="note" style={{ marginTop: 16 }}>
      Declined. The shop will give you a call.</p>;
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h2>Choose what to go ahead with</h2>
      {jobs.map((j) => (
        <label key={j.id} style={{
          display: 'flex', gap: 10, alignItems: 'center', padding: '9px 0',
          borderBottom: '1px solid #F0ECE5', textTransform: 'none',
          fontSize: 15, fontWeight: 400, letterSpacing: 0, color: 'inherit',
          cursor: 'pointer', minHeight: 44 }}>
          <input type="checkbox" checked={keep.includes(j.id)}
                 style={{ width: 20, height: 20, minHeight: 20, flex: '0 0 auto' }}
                 onChange={(e) => setKeep(
                   e.target.checked ? [...keep, j.id] : keep.filter((x) => x !== j.id))} />
          <span className="grow">{j.title}</span>
          <strong>{money(j.cents, currency)}</strong>
        </label>
      ))}

      <div className="between" style={{ margin: '14px 0', fontSize: 18, fontWeight: 800 }}>
        <span>Approving</span><span>{money(total, currency)} + tax</span>
      </div>

      <div className="field">
        <label htmlFor="sig">Type your name to approve</label>
        <input id="sig" value={name} autoComplete="name"
               onChange={(e) => setName(e.target.value)}
               placeholder="Your full name" />
      </div>
      {err && <p className="err small">{err}</p>}

      <div className="row">
        <button className="btn-accent grow" disabled={busy || keep.length === 0}
                onClick={() => submit(false)}>
          {busy ? 'Sending…' : 'Approve this work'}
        </button>
        <button className="btn-quiet" disabled={busy} onClick={() => submit(true)}>
          Decline all
        </button>
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>
        Typing your name here counts as your authorisation for the shop to
        begin the items ticked above.
      </p>
    </div>
  );
}
