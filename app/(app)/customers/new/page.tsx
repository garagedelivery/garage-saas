import { redirect } from 'next/navigation';
import Link from 'next/link';
import { db, currentShop } from '@/lib/supabase/server';
import { str, toInt } from '@/lib/money';

export default async function NewCustomer({
  searchParams,
}: { searchParams: Promise<{ error?: string }> }) {
  const q = await searchParams;

  async function save(form: FormData) {
    'use server';
    const shop = (await currentShop())!;
    const supabase = await db();

    const { data: c, error } = await supabase.from('customers').insert({
      shop_id: shop.id,
      name: str(form.get('name')),
      phone: str(form.get('phone')),
      email: str(form.get('email')),
      address: str(form.get('address')),
    }).select('id').single();
    if (error || !c) redirect(`/customers/new?error=${encodeURIComponent(error?.message ?? 'failed')}`);

    // A customer with no vehicle cannot have a repair order written, so the
    // first vehicle is part of the same form.
    if (str(form.get('make'))) {
      await supabase.from('vehicles').insert({
        shop_id: shop.id, customer_id: c.id,
        year: toInt(form.get('year')), make: str(form.get('make')),
        model: str(form.get('model')), engine: str(form.get('engine')),
        vin: str(form.get('vin')), plate: str(form.get('plate')),
        mileage: toInt(form.get('mileage')),
      });
    }
    redirect(`/customers/${c.id}`);
  }

  return (
    <>
      <h1>New customer</h1>
      {q.error && <p className="err small">{q.error}</p>}
      <form action={save}>
        <div className="card">
          <h2>Customer</h2>
          <div className="fields">
            <div className="field"><label htmlFor="name">Name</label>
              <input id="name" name="name" required /></div>
            <div className="field"><label htmlFor="phone">Phone</label>
              <input id="phone" name="phone" type="tel" /></div>
            <div className="field"><label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" /></div>
            <div className="field"><label htmlFor="address">Address</label>
              <input id="address" name="address" /></div>
          </div>
        </div>

        <div className="card">
          <h2>Their vehicle</h2>
          <p className="muted small" style={{ marginTop: -6 }}>
            Optional now, but a repair order needs one.
          </p>
          <div className="fields">
            <div className="field"><label htmlFor="year">Year</label>
              <input id="year" name="year" inputMode="numeric" /></div>
            <div className="field"><label htmlFor="make">Make</label>
              <input id="make" name="make" placeholder="Toyota" /></div>
            <div className="field"><label htmlFor="model">Model</label>
              <input id="model" name="model" placeholder="Corolla" /></div>
            <div className="field"><label htmlFor="engine">Engine</label>
              <input id="engine" name="engine" placeholder="1.8L" /></div>
            <div className="field"><label htmlFor="plate">Plate</label>
              <input id="plate" name="plate" /></div>
            <div className="field"><label htmlFor="vin">VIN</label>
              <input id="vin" name="vin" /></div>
            <div className="field"><label htmlFor="mileage">Mileage</label>
              <input id="mileage" name="mileage" inputMode="numeric" /></div>
          </div>
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn-accent">Save</button>
          <Link href="/customers" className="btn btn-quiet">Cancel</Link>
        </div>
      </form>
    </>
  );
}
