import Link from 'next/link';
import { db } from '@/lib/supabase/server';

export default async function Customers({
  searchParams,
}: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await db();

  let query = supabase
    .from('customers')
    .select('id, name, phone, email, vehicles(id, year, make, model, plate)')
    .order('name').limit(200);
  if (q) query = query.ilike('name', `%${q}%`);
  const { data: rows } = await query;

  return (
    <>
      <div className="between" style={{ marginBottom: 18 }}>
        <h1>Customers</h1>
        <Link href="/customers/new" className="btn btn-accent">New customer</Link>
      </div>

      <form className="card" style={{ marginBottom: 14, padding: 12 }}>
        <label htmlFor="q" className="small">Search by name</label>
        <div className="row">
          <input id="q" name="q" defaultValue={q ?? ''} className="grow"
                 placeholder="Name" />
          <button className="btn-quiet">Search</button>
        </div>
      </form>

      <div className="card">
        {(rows ?? []).length === 0 ? (
          <p className="muted">No customers yet.</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr><th>Name</th><th>Phone</th><th>Email</th><th>Vehicles</th></tr>
              </thead>
              <tbody>
                {(rows ?? []).map((c) => {
                  const vs = (c.vehicles ?? []) as unknown as
                    { id: string; year: number; make: string; model: string; plate: string }[];
                  return (
                    <tr key={c.id}>
                      <td><Link href={`/customers/${c.id}`}><strong>{c.name}</strong></Link></td>
                      <td>{c.phone}</td>
                      <td className="muted">{c.email}</td>
                      <td className="muted small">
                        {vs.map((v) =>
                          [v.year, v.make, v.model].filter(Boolean).join(' ')
                          + (v.plate ? ` · ${v.plate}` : '')).join(' / ') || '—'}
                      </td>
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
