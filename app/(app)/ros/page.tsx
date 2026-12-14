import Link from 'next/link';
import { db, currentShop } from '@/lib/supabase/server';
import { money } from '@/lib/money';

const TABS = ['open', 'estimate', 'sent', 'approved', 'in_progress',
              'complete', 'invoiced', 'paid', 'all'];

export default async function Ros({
  searchParams,
}: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'open' } = await searchParams;
  const shop = (await currentShop())!;
  const supabase = await db();

  let q = supabase
    .from('repair_orders')
    .select('id, number, status, complaint, created_at, customers(name), vehicles(year,make,model,plate)')
    .order('created_at', { ascending: false }).limit(150);
  if (status === 'open') q = q.not('status', 'in', '("paid","void")');
  else if (status !== 'all') q = q.eq('status', status);
  const { data: rows } = await q;

  const { data: totals } = await supabase
    .from('ro_totals').select('ro_id, total_cents')
    .in('ro_id', (rows ?? []).map((r) => r.id));
  const byId = new Map((totals ?? []).map((t) => [t.ro_id, Number(t.total_cents)]));

  return (
    <>
      <div className="between" style={{ marginBottom: 14 }}>
        <h1>Repair orders</h1>
        <Link href="/ros/new" className="btn btn-accent">New repair order</Link>
      </div>

      <div className="row small" style={{ marginBottom: 14 }}>
        {TABS.map((t) => (
          <Link key={t} href={`/ros?status=${t}`}
                className={`btn btn-sm ${t === status ? '' : 'btn-quiet'}`}>
            {t.replace('_', ' ')}
          </Link>
        ))}
      </div>

      <div className="card">
        {(rows ?? []).length === 0 ? <p className="muted">Nothing here.</p> : (
          <div className="scroll">
            <table>
              <thead><tr>
                <th>RO</th><th>Date</th><th>Customer</th><th>Vehicle</th>
                <th>Status</th><th className="num">Total</th>
              </tr></thead>
              <tbody>
                {(rows ?? []).map((r) => {
                  const c = r.customers as unknown as { name: string } | null;
                  const v = r.vehicles as unknown as
                    { year: number; make: string; model: string; plate: string } | null;
                  return (
                    <tr key={r.id}>
                      <td><Link href={`/ros/${r.id}`}><strong>#{r.number}</strong></Link></td>
                      <td className="muted">{new Date(r.created_at).toLocaleDateString('en-CA')}</td>
                      <td>{c?.name}</td>
                      <td>{[v?.year, v?.make, v?.model].filter(Boolean).join(' ')}</td>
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
