import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { db, currentShop } from '@/lib/supabase/server';
import { str, toInt } from '@/lib/money';

export default async function Customer({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await db();

  const { data: c } = await supabase
    .from('customers').select('*').eq('id', id).maybeSingle();
  if (!c) notFound();

  const { data: vehicles } = await supabase
    .from('vehicles').select('*').eq('customer_id', id).order('created_at');
  const { data: ros } = await supabase
    .from('repair_orders')
    .select('id, number, status, complaint, created_at')
    .eq('customer_id', id).order('created_at', { ascending: false });

  async function addVehicle(form: FormData) {
    'use server';
    const shop = (await currentShop())!;
    const sb = await db();
    await sb.from('vehicles').insert({
      shop_id: shop.id, customer_id: id,
      year: toInt(form.get('year')), make: str(form.get('make')),
      model: str(form.get('model')), engine: str(form.get('engine')),
      plate: str(form.get('plate')), vin: str(form.get('vin')),
      mileage: toInt(form.get('mileage')),
    });
    redirect(`/customers/${id}`);
  }

  return (
    <>
      <div className="between" style={{ marginBottom: 18 }}>
        <div>
          <h1>{c.name}</h1>
          <p className="muted small" style={{ margin: 0 }}>
            {[c.phone, c.email, c.address].filter(Boolean).join(' · ') || 'No contact details'}
          </p>
        </div>
        <Link href={`/ros/new?customer=${id}`} className="btn btn-accent">
          New repair order
        </Link>
      </div>

      <div className="card">
        <h2>Vehicles</h2>
        {(vehicles ?? []).length === 0
          ? <p className="muted">None yet.</p>
          : (
            <div className="scroll">
              <table>
                <thead><tr>
                  <th>Vehicle</th><th>Engine</th><th>Plate</th><th>VIN</th>
                  <th className="num">Mileage</th>
                </tr></thead>
                <tbody>
                  {(vehicles ?? []).map((v) => (
                    <tr key={v.id}>
                      <td><strong>{[v.year, v.make, v.model].filter(Boolean).join(' ')}</strong></td>
                      <td>{v.engine}</td><td>{v.plate}</td>
                      <td className="muted small">{v.vin}</td>
                      <td className="num">{v.mileage?.toLocaleString() ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        <details style={{ marginTop: 14 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Add a vehicle</summary>
          <form action={addVehicle} style={{ marginTop: 12 }}>
            <div className="fields">
              <div className="field"><label htmlFor="v-year">Year</label>
                <input id="v-year" name="year" inputMode="numeric" /></div>
              <div className="field"><label htmlFor="v-make">Make</label>
                <input id="v-make" name="make" required /></div>
              <div className="field"><label htmlFor="v-model">Model</label>
                <input id="v-model" name="model" /></div>
              <div className="field"><label htmlFor="v-engine">Engine</label>
                <input id="v-engine" name="engine" /></div>
              <div className="field"><label htmlFor="v-plate">Plate</label>
                <input id="v-plate" name="plate" /></div>
              <div className="field"><label htmlFor="v-vin">VIN</label>
                <input id="v-vin" name="vin" /></div>
              <div className="field"><label htmlFor="v-mileage">Mileage</label>
                <input id="v-mileage" name="mileage" inputMode="numeric" /></div>
            </div>
            <button className="btn-quiet btn-sm">Add vehicle</button>
          </form>
        </details>
      </div>

      <div className="card">
        <h2>History</h2>
        {(ros ?? []).length === 0 ? <p className="muted">No repair orders yet.</p> : (
          <div className="scroll">
            <table>
              <thead><tr><th>RO</th><th>Date</th><th>Concern</th><th>Status</th></tr></thead>
              <tbody>
                {(ros ?? []).map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/ros/${r.id}`}><strong>#{r.number}</strong></Link></td>
                    <td>{new Date(r.created_at).toLocaleDateString('en-CA')}</td>
                    <td className="muted">{r.complaint.slice(0, 60)}</td>
                    <td><span className={`tag ${r.status}`}>{r.status.replace('_', ' ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
