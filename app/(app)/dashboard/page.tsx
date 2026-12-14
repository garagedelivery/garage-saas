import Link from 'next/link';
import { db, currentShop } from '@/lib/supabase/server';
import { money } from '@/lib/money';

export default async function Dashboard() {
  const shop = (await currentShop())!;
  const supabase = await db();

  const { data: open } = await supabase
    .from('repair_orders')
    .select('id, number, status, complaint, created_at, customers(name), vehicles(year,make,model)')
    .not('status', 'in', '("paid","void")')
    .order('created_at', { ascending: false })
    .limit(25);

  const { data: totals } = await supabase
    .from('ro_totals')
    .select('ro_id, total_cents')
    .in('ro_id', (open ?? []).map((r) => r.id));

  const byId = new Map((totals ?? []).map((t) => [t.ro_id, Number(t.total_cents)]));
  const openValue = (open ?? []).reduce((s, r) => s + (byId.get(r.id) ?? 0), 0);
  const awaiting = (open ?? []).filter((r) => r.status === 'sent').length;

  return (
    <>
      <div className="between" style={{ marginBottom: 18 }}>
        <div>
          <h1>Today</h1>
          <p className="muted small" style={{ margin: 0 }}>{shop.name}</p>
        </div>
        <Link href="/ros/new" className="btn btn-accent no-print">New repair order</Link>
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        <Stat label="Open orders" value={String((open ?? []).length)} />
        <Stat label="Waiting on the customer" value={String(awaiting)} />
        <Stat label="Open value" value={money(openValue, shop.currency)} />
      </div>

      <div className="card">
        <h2>Open repair orders</h2>
        {(open ?? []).length === 0 ? (
          <p className="muted">
            Nothing open. <Link href="/ros/new">Write the first one.</Link>
          </p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>RO</th><th>Customer</th><th>Vehicle</th>
                  <th>Concern</th><th>Status</th><th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {(open ?? []).map((r) => {
                  const c = r.customers as unknown as { name: string } | null;
                  const v = r.vehicles as unknown as
                    { year: number; make: string; model: string } | null;
                  return (
                    <tr key={r.id}>
                      <td><Link href={`/ros/${r.id}`}><strong>#{r.number}</strong></Link></td>
                      <td>{c?.name}</td>
                      <td>{[v?.year, v?.make, v?.model].filter(Boolean).join(' ')}</td>
                      <td className="muted">{r.complaint.slice(0, 60)}</td>
                      <td><span className={`tag ${r.status}`}>{r.status.replace('_', ' ')}</span></td>
                      <td className="num">{money(byId.get(r.id) ?? 0, shop.currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card" style={{ flex: '1 1 170px', padding: '14px 16px' }}>
      <div className="small muted" style={{ fontWeight: 700, letterSpacing: '.05em',
             textTransform: 'uppercase', fontSize: 11 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-.02em' }}>{value}</div>
    </div>
  );
}
