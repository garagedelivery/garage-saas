import { redirect } from 'next/navigation';
import Link from 'next/link';
import { db, currentShop } from '@/lib/supabase/server';
import { str, toInt } from '@/lib/money';

export default async function NewRo({
  searchParams,
}: { searchParams: Promise<{ customer?: string; error?: string }> }) {
  const q = await searchParams;
  const shop = (await currentShop())!;
  const supabase = await db();

  const { data: vehicles } = await supabase
    .from('vehicles')
    .select('id, year, make, model, plate, customer_id, customers(name)')
    .order('created_at', { ascending: false }).limit(500);

  async function open(form: FormData) {
    'use server';
    const s = (await currentShop())!;
    const sb = await db();
    const vehicleId = str(form.get('vehicle_id'));

    const { data: v } = await sb.from('vehicles')
      .select('id, customer_id').eq('id', vehicleId).maybeSingle();
    if (!v) redirect('/ros/new?error=Pick+a+vehicle');

    const { data: ro, error } = await sb.from('repair_orders').insert({
      shop_id: s.id, customer_id: v.customer_id, vehicle_id: v.id,
      complaint: str(form.get('complaint')),
      mileage_in: toInt(form.get('mileage_in')),
      // rates are frozen onto the RO here, on purpose
      labor_rate_cents: s.labor_rate_cents,
      tax_rate: s.tax_rate,
    }).select('id').single();
    if (error || !ro) redirect(`/ros/new?error=${encodeURIComponent(error?.message ?? 'failed')}`);
    redirect(`/ros/${ro.id}`);
  }

  if ((vehicles ?? []).length === 0) {
    return (
      <>
        <h1>New repair order</h1>
        <div className="card">
          <p>You need a customer with a vehicle first.</p>
          <Link href="/customers/new" className="btn btn-accent">Add a customer</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <h1>New repair order</h1>
      {q.error && <p className="err small">{q.error}</p>}
      <form action={open} className="card">
        <div className="field">
          <label htmlFor="vehicle_id">Vehicle</label>
          <select id="vehicle_id" name="vehicle_id" required
                  defaultValue={
                    (vehicles ?? []).find((v) => v.customer_id === q.customer)?.id ?? ''}>
            <option value="" disabled>Choose…</option>
            {(vehicles ?? []).map((v) => {
              const c = v.customers as unknown as { name: string } | null;
              return (
                <option key={v.id} value={v.id}>
                  {c?.name} — {[v.year, v.make, v.model].filter(Boolean).join(' ')}
                  {v.plate ? ` (${v.plate})` : ''}
                </option>
              );
            })}
          </select>
        </div>
        <div className="fields">
          <div className="field">
            <label htmlFor="mileage_in">Mileage in</label>
            <input id="mileage_in" name="mileage_in" inputMode="numeric" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="complaint">What the customer says</label>
          <textarea id="complaint" name="complaint" rows={3}
                    placeholder="Grinding from the front when braking, worse when cold." />
        </div>
        <p className="muted small">
          Labour rate ${(shop.labor_rate_cents / 100).toFixed(2)}/hr and tax{' '}
          {(shop.tax_rate * 100).toFixed(2)}% are copied onto this order now, so a
          later rate change will not reprice it.
        </p>
        <button className="btn-accent">Open repair order</button>
      </form>
    </>
  );
}
