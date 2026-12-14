import { notFound } from 'next/navigation';
import { db, currentShop } from '@/lib/supabase/server';
import { money } from '@/lib/money';
import PrintButton from './print-button';

// Prints clean on letter or A4 straight from the browser, and "save as PDF"
// in the print dialog is the PDF export. No PDF library to keep alive.
export default async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = (await currentShop())!;
  const sb = await db();

  const { data: ro } = await sb.from('repair_orders')
    .select('*, customers(name,phone,email,address), vehicles(year,make,model,plate,vin,mileage)')
    .eq('id', id).maybeSingle();
  if (!ro) notFound();

  const c = ro.customers as unknown as
    { name: string; phone: string; email: string; address: string };
  const v = ro.vehicles as unknown as
    { year: number; make: string; model: string; plate: string; vin: string; mileage: number };

  const { data: jobs } = await sb.from('ro_jobs')
    .select('*, ro_labor(*), ro_parts(*)').eq('ro_id', id)
    .neq('state', 'declined').order('sort');
  const { data: t } = await sb.from('ro_totals').select('*').eq('ro_id', id).maybeSingle();

  const title = ['invoiced', 'paid'].includes(ro.status) ? 'Invoice' : 'Estimate';

  return (
    <div style={{ maxWidth: 760 }}>
      <PrintButton />

      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div>
          {shop.logo_url
            ? <img src={shop.logo_url} alt="" height={44} />
            : <h1 style={{ margin: 0 }}>{shop.name}</h1>}
          <p className="small muted" style={{ margin: '6px 0 0', whiteSpace: 'pre-line' }}>
            {[shop.address, shop.phone, shop.email].filter(Boolean).join('\n')}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <h1 style={{ margin: 0 }}>{title}</h1>
          <p className="small muted" style={{ margin: 0 }}>
            #{ro.number}<br />
            {new Date(ro.invoiced_at ?? ro.created_at).toLocaleDateString('en-CA')}
          </p>
        </div>
      </div>

      <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '18px 0' }} />

      <div className="row" style={{ alignItems: 'flex-start', gap: 40 }}>
        <div>
          <h2 style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.09em',
                       color: 'var(--mute)' }}>Billed to</h2>
          <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
            <strong>{c.name}</strong>{'\n'}
            {[c.address, c.phone, c.email].filter(Boolean).join('\n')}
          </p>
        </div>
        <div>
          <h2 style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.09em',
                       color: 'var(--mute)' }}>Vehicle</h2>
          <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
            <strong>{[v.year, v.make, v.model].filter(Boolean).join(' ')}</strong>{'\n'}
            {v.plate && `Plate ${v.plate}\n`}
            {v.vin && `VIN ${v.vin}\n`}
            {ro.mileage_in && `${ro.mileage_in.toLocaleString()} km`}
          </p>
        </div>
      </div>

      <table style={{ marginTop: 22 }}>
        <thead><tr>
          <th>Description</th><th className="num">Qty / hrs</th>
          <th className="num">Rate</th><th className="num">Amount</th>
        </tr></thead>
        <tbody>
          {(jobs ?? []).map((job) => {
            const labor = (job.ro_labor ?? []) as {
              id: string; description: string; hours: number; rate_cents: number }[];
            const parts = (job.ro_parts ?? []) as {
              id: string; description: string; part_number: string;
              qty: number; price_cents: number }[];
            return (
              <tr key={job.id}>
                <td colSpan={4} style={{ padding: 0 }}>
                  <table>
                    <tbody>
                      <tr><td colSpan={4}><strong>{job.title}</strong>
                        {job.detail && <div className="muted small">{job.detail}</div>}</td></tr>
                      {labor.map((l) => (
                        <tr key={l.id}>
                          <td style={{ paddingLeft: 16 }}>{l.description}</td>
                          <td className="num">{l.hours}</td>
                          <td className="num">{money(l.rate_cents, shop.currency)}</td>
                          <td className="num">{money(l.hours * l.rate_cents, shop.currency)}</td>
                        </tr>
                      ))}
                      {parts.map((p) => (
                        <tr key={p.id}>
                          <td style={{ paddingLeft: 16 }}>{p.description}
                            {p.part_number && <span className="muted"> · {p.part_number}</span>}</td>
                          <td className="num">{p.qty}</td>
                          <td className="num">{money(p.price_cents, shop.currency)}</td>
                          <td className="num">{money(p.qty * p.price_cents, shop.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <table style={{ marginLeft: 'auto', width: 'auto', minWidth: 260, marginTop: 18 }}>
        <tbody>
          <tr><td>Labour</td><td className="num">{money(t?.labor_cents ?? 0, shop.currency)}</td></tr>
          <tr><td>Parts</td><td className="num">{money(t?.parts_cents ?? 0, shop.currency)}</td></tr>
          <tr><td>Tax ({(Number(ro.tax_rate) * 100).toFixed(2)}%)</td>
            <td className="num">{money(t?.tax_cents ?? 0, shop.currency)}</td></tr>
          <tr><td><strong style={{ fontSize: 17 }}>Total</strong></td>
            <td className="num"><strong style={{ fontSize: 17 }}>
              {money(t?.total_cents ?? 0, shop.currency)}</strong></td></tr>
        </tbody>
      </table>

      {ro.approved_name && (
        <p className="small muted" style={{ marginTop: 26 }}>
          Approved by {ro.approved_name} on{' '}
          {new Date(ro.approved_at!).toLocaleString('en-CA')}.
        </p>
      )}
      {ro.paid_at && (
        <p className="small" style={{ marginTop: 6 }}>
          <strong>Paid</strong> {new Date(ro.paid_at).toLocaleDateString('en-CA')}.
        </p>
      )}
    </div>
  );
}
