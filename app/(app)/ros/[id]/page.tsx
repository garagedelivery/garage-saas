import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, currentShop } from '@/lib/supabase/server';
import { money } from '@/lib/money';
import { addJob, removeJob, addLabor, addPart, removeLine, setStatus } from './actions';
import LaborGuide from './labor-guide';
import SendButton from './send-button';

const NEXT: Record<string, [string, string] | undefined> = {
  approved:    ['in_progress', 'Start work'],
  in_progress: ['complete',    'Mark complete'],
  complete:    ['invoiced',    'Invoice it'],
  invoiced:    ['paid',        'Mark paid'],
};

export default async function Ro({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = (await currentShop())!;
  const sb = await db();

  const { data: ro } = await sb.from('repair_orders')
    .select('*, customers(id,name,phone,email), vehicles(year,make,model,engine,plate,vin,mileage)')
    .eq('id', id).maybeSingle();
  if (!ro) notFound();

  const customer = ro.customers as unknown as
    { id: string; name: string; phone: string; email: string };
  const vehicle = ro.vehicles as unknown as
    { year: number | null; make: string; model: string; engine: string;
      plate: string; vin: string; mileage: number | null };

  const { data: jobs } = await sb.from('ro_jobs')
    .select('*, ro_labor(*), ro_parts(*)').eq('ro_id', id).order('sort');
  const { data: totals } = await sb.from('ro_totals')
    .select('*').eq('ro_id', id).maybeSingle();

  const car = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');
  const step = NEXT[ro.status];
  const locked = ro.status === 'paid' || ro.status === 'void';

  return (
    <>
      <div className="between" style={{ marginBottom: 6 }}>
        <div>
          <h1>RO #{ro.number} <span className={`tag ${ro.status}`}>
            {ro.status.replace('_', ' ')}</span></h1>
          <p className="muted small" style={{ margin: 0 }}>
            <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
            {customer.phone && ` · ${customer.phone}`} · {car}
            {vehicle.plate && ` · ${vehicle.plate}`}
            {ro.mileage_in && ` · ${ro.mileage_in.toLocaleString()} km`}
          </p>
        </div>
        <div className="row no-print">
          {ro.status === 'estimate' && <SendButton roId={ro.id} />}
          {step && (
            <form action={setStatus.bind(null, ro.id, step[0])}>
              <button className="btn-accent">{step[1]}</button>
            </form>
          )}
          <Link href={`/ros/${ro.id}/invoice`} className="btn btn-quiet">Print</Link>
        </div>
      </div>

      {ro.complaint && (
        <div className="card"><h2>Customer concern</h2>
          <p style={{ margin: 0 }}>{ro.complaint}</p></div>
      )}

      {ro.approved_at && (
        <p className="note small">
          Approved by <strong>{ro.approved_name}</strong> on{' '}
          {new Date(ro.approved_at).toLocaleString('en-CA')}.
        </p>
      )}
      {ro.declined_at && !ro.approved_at && (
        <p className="err small">
          Declined {new Date(ro.declined_at).toLocaleString('en-CA')}.
          {ro.customer_note && ` "${ro.customer_note}"`}
        </p>
      )}

      {(jobs ?? []).map((job) => {
        const labor = (job.ro_labor ?? []) as {
          id: string; description: string; hours: number;
          rate_cents: number; source: string }[];
        const parts = (job.ro_parts ?? []) as {
          id: string; description: string; part_number: string;
          qty: number; price_cents: number }[];
        const jobTotal =
          labor.reduce((s, l) => s + l.hours * l.rate_cents, 0)
          + parts.reduce((s, p) => s + p.qty * p.price_cents, 0);

        return (
          <div className="card" key={job.id}
               style={job.state === 'declined' ? { opacity: 0.55 } : undefined}>
            <div className="between">
              <h2 style={{ marginBottom: 2 }}>
                {job.title}{' '}
                {job.state !== 'proposed' && (
                  <span className={`tag ${job.state}`}>{job.state}</span>)}
              </h2>
              <div className="row">
                <strong>{money(jobTotal, shop.currency)}</strong>
                {!locked && (
                  <form action={removeJob.bind(null, ro.id, job.id)} className="no-print">
                    <button className="btn-quiet btn-sm">Remove</button>
                  </form>
                )}
              </div>
            </div>
            {job.detail && <p className="muted small" style={{ marginTop: 0 }}>{job.detail}</p>}

            <div className="scroll">
              <table>
                <tbody>
                  {labor.map((l) => (
                    <tr key={l.id}>
                      <td style={{ width: 90 }}><span className="tag">labour</span></td>
                      <td>{l.description}
                        {l.source === 'ai_guide' &&
                          <span className="muted small"> · suggested</span>}</td>
                      <td className="num">{l.hours} hr</td>
                      <td className="num">{money(l.rate_cents, shop.currency)}/hr</td>
                      <td className="num">{money(l.hours * l.rate_cents, shop.currency)}</td>
                      {!locked && <td className="num no-print">
                        <form action={removeLine.bind(null, ro.id, 'ro_labor', l.id)}>
                          <button className="btn-quiet btn-sm" aria-label="Remove line">×</button>
                        </form></td>}
                    </tr>
                  ))}
                  {parts.map((p) => (
                    <tr key={p.id}>
                      <td><span className="tag">part</span></td>
                      <td>{p.description}
                        {p.part_number && <span className="muted small"> · {p.part_number}</span>}</td>
                      <td className="num">{p.qty}</td>
                      <td className="num">{money(p.price_cents, shop.currency)}</td>
                      <td className="num">{money(p.qty * p.price_cents, shop.currency)}</td>
                      {!locked && <td className="num no-print">
                        <form action={removeLine.bind(null, ro.id, 'ro_parts', p.id)}>
                          <button className="btn-quiet btn-sm" aria-label="Remove line">×</button>
                        </form></td>}
                    </tr>
                  ))}
                  {labor.length + parts.length === 0 && (
                    <tr><td className="muted" colSpan={6}>No lines yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {!locked && (
              <div className="no-print" style={{ marginTop: 12 }}>
                <LaborGuide jobId={job.id} jobTitle={job.title}
                  vehicle={{ year: vehicle.year, make: vehicle.make,
                             model: vehicle.model, engine: vehicle.engine }} />

                <form id={`labor-${job.id}`} action={addLabor.bind(null, ro.id, job.id)}
                      className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
                  <input type="hidden" name="source" defaultValue="manual" />
                  <div className="grow" style={{ minWidth: 160 }}>
                    <label htmlFor={`ld-${job.id}`}>Labour</label>
                    <input id={`ld-${job.id}`} name="description" defaultValue={job.title} />
                  </div>
                  <div style={{ width: 90 }}>
                    <label htmlFor={`lh-${job.id}`}>Hours</label>
                    <input id={`lh-${job.id}`} name="hours" inputMode="decimal" />
                  </div>
                  <button className="btn-quiet">Add labour</button>
                </form>

                <form action={addPart.bind(null, ro.id, job.id)} className="row"
                      style={{ marginTop: 8, alignItems: 'flex-end' }}>
                  <div className="grow" style={{ minWidth: 150 }}>
                    <label htmlFor={`pd-${job.id}`}>Part</label>
                    <input id={`pd-${job.id}`} name="description" />
                  </div>
                  <div style={{ width: 120 }}>
                    <label htmlFor={`pn-${job.id}`}>Number</label>
                    <input id={`pn-${job.id}`} name="part_number" />
                  </div>
                  <div style={{ width: 70 }}>
                    <label htmlFor={`pq-${job.id}`}>Qty</label>
                    <input id={`pq-${job.id}`} name="qty" defaultValue="1" inputMode="decimal" />
                  </div>
                  <div style={{ width: 90 }}>
                    <label htmlFor={`pc-${job.id}`}>Cost</label>
                    <input id={`pc-${job.id}`} name="cost" inputMode="decimal" />
                  </div>
                  <div style={{ width: 90 }}>
                    <label htmlFor={`pp-${job.id}`}>Price</label>
                    <input id={`pp-${job.id}`} name="price" inputMode="decimal"
                           placeholder="auto" />
                  </div>
                  <button className="btn-quiet">Add part</button>
                </form>
                <p className="muted small" style={{ margin: '6px 0 0' }}>
                  Leave price blank and it marks cost up by{' '}
                  {(Number(shop.parts_markup) * 100).toFixed(0)}%.
                </p>
              </div>
            )}
          </div>
        );
      })}

      {!locked && (
        <form action={addJob.bind(null, ro.id)} className="card no-print">
          <h2>Add a job</h2>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="grow" style={{ minWidth: 200 }}>
              <label htmlFor="jt">What needs doing</label>
              <input id="jt" name="title" required
                     placeholder="Front brake pads and rotors" />
            </div>
            <div className="grow" style={{ minWidth: 200 }}>
              <label htmlFor="jd">Note (optional)</label>
              <input id="jd" name="detail" placeholder="Pads at 2mm, rotors scored" />
            </div>
            <button className="btn-accent">Add job</button>
          </div>
        </form>
      )}

      <div className="card">
        <table style={{ marginLeft: 'auto', width: 'auto', minWidth: 260 }}>
          <tbody>
            <tr><td>Labour</td>
              <td className="num">{money(totals?.labor_cents ?? 0, shop.currency)}</td></tr>
            <tr><td>Parts</td>
              <td className="num">{money(totals?.parts_cents ?? 0, shop.currency)}</td></tr>
            <tr><td>Tax ({(Number(ro.tax_rate) * 100).toFixed(2)}%)</td>
              <td className="num">{money(totals?.tax_cents ?? 0, shop.currency)}</td></tr>
            <tr><td><strong style={{ fontSize: 17 }}>Total</strong></td>
              <td className="num"><strong style={{ fontSize: 17 }}>
                {money(totals?.total_cents ?? 0, shop.currency)}</strong></td></tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
