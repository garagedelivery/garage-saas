import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { money } from '@/lib/money';
import Approve from './approve';

// The customer is not signed in. Everything on this page comes back from one
// SECURITY DEFINER function that takes the token -- there is no table access
// here at all, so a guessed id gets nothing.
export default async function Estimate({
  params,
}: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );
  const { data, error } = await anon.rpc('estimate_view', { token });
  if (error || !data) notFound();

  const d = data as {
    ro: { number: number; status: string; complaint: string;
          approved_at: string | null; tax_rate: number };
    shop: { name: string; phone: string; email: string; address: string;
            logo_url: string | null; currency: string };
    customer: { name: string };
    vehicle: { year: number; make: string; model: string; plate: string };
    jobs: { id: string; title: string; detail: string; state: string;
            hours: number; labor_cents: number; parts_cents: number }[];
  };

  const live = d.jobs.filter((j) => j.state !== 'declined');
  const sub = live.reduce((s, j) => s + Number(j.labor_cents) + Number(j.parts_cents), 0);
  const tax = Math.round(sub * Number(d.ro.tax_rate));
  const car = [d.vehicle.year, d.vehicle.make, d.vehicle.model].filter(Boolean).join(' ');
  const open = d.ro.status === 'sent';

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '32px 20px 80px' }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ margin: 0 }}>{d.shop.name}</h1>
          <p className="small muted" style={{ margin: 0 }}>
            {[d.shop.phone, d.shop.email].filter(Boolean).join(' · ')}
          </p>
        </div>
        <p className="small muted" style={{ textAlign: 'right', margin: 0 }}>
          Estimate #{d.ro.number}<br />{car}
          {d.vehicle.plate && <><br />{d.vehicle.plate}</>}
        </p>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <p style={{ marginTop: 0 }}>
          Hello {d.customer.name} — here is what we found on your {car}.
        </p>
        {d.ro.complaint && (
          <p className="muted small">You told us: “{d.ro.complaint}”</p>
        )}

        {d.jobs.map((j) => (
          <div key={j.id} style={{
            borderTop: '1px solid var(--line)', padding: '12px 0',
            opacity: j.state === 'declined' ? 0.5 : 1 }}>
            <div className="between">
              <div className="grow">
                <strong>{j.title}</strong>
                {j.detail && <div className="muted small">{j.detail}</div>}
                <div className="muted small">
                  {Number(j.hours) > 0 && `${j.hours} hr labour`}
                  {Number(j.hours) > 0 && Number(j.parts_cents) > 0 && ' + '}
                  {Number(j.parts_cents) > 0 && 'parts'}
                </div>
              </div>
              <strong>
                {money(Number(j.labor_cents) + Number(j.parts_cents), d.shop.currency)}
              </strong>
            </div>
          </div>
        ))}

        <div style={{ borderTop: '2px solid var(--black)', marginTop: 8, paddingTop: 12 }}>
          <div className="between"><span>Subtotal</span>
            <span>{money(sub, d.shop.currency)}</span></div>
          <div className="between"><span className="muted">
            Tax ({(Number(d.ro.tax_rate) * 100).toFixed(2)}%)</span>
            <span className="muted">{money(tax, d.shop.currency)}</span></div>
          <div className="between" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
            <span>Total</span><span>{money(sub + tax, d.shop.currency)}</span>
          </div>
        </div>
      </div>

      {open ? (
        <Approve token={token} jobs={live.map((j) => ({
          id: j.id, title: j.title,
          cents: Number(j.labor_cents) + Number(j.parts_cents),
        }))} currency={d.shop.currency} />
      ) : (
        <p className="note" style={{ marginTop: 16 }}>
          {d.ro.approved_at
            ? `Approved on ${new Date(d.ro.approved_at).toLocaleDateString('en-CA')}. `
              + 'Thank you — we will be in touch when the work is done.'
            : 'This estimate is no longer open for approval. '
              + `Call ${d.shop.phone || 'the shop'} and we will sort it out.`}
        </p>
      )}

      <p className="muted small" style={{ marginTop: 24, textAlign: 'center' }}>
        Nothing is started until you approve it.
      </p>
    </main>
  );
}
