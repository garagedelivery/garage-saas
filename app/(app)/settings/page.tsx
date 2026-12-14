import { redirect } from 'next/navigation';
import { db, currentShop } from '@/lib/supabase/server';
import { str, toCents } from '@/lib/money';

export default async function Settings({
  searchParams,
}: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const q = await searchParams;
  const shop = (await currentShop())!;
  const sb = await db();

  const { count: lookups } = await sb.from('labor_lookups')
    .select('id', { count: 'exact', head: true });

  async function seed() {
    'use server';
    const sbw = await db();
    const { data, error } = await sbw.rpc('seed_demo_data');
    redirect(`/settings?saved=${encodeURIComponent(error ? error.message : String(data))}`);
  }

  async function save(form: FormData) {
    'use server';
    const s = (await currentShop())!;
    if (s.role !== 'owner') redirect('/settings?error=Only+the+owner+can+change+this');
    const sbw = await db();
    const pct = (v: FormDataEntryValue | null) => {
      const n = Number.parseFloat(String(v ?? '').replace(',', '.'));
      return Number.isFinite(n) && n >= 0 && n <= 100 ? n / 100 : null;
    };
    const { error } = await sbw.from('shops').update({
      name: str(form.get('name')),
      phone: str(form.get('phone')),
      email: str(form.get('email')),
      address: str(form.get('address')),
      labor_rate_cents: toCents(form.get('labor_rate')),
      tax_rate: pct(form.get('tax_rate')) ?? s.tax_rate,
      parts_markup: pct(form.get('parts_markup')) ?? s.parts_markup,
    }).eq('id', s.id);
    redirect(error ? `/settings?error=${encodeURIComponent(error.message)}` : '/settings?saved=1');
  }

  return (
    <>
      <h1>Settings</h1>
      {q.saved && <p className="note small">
        {q.saved === '1' ? 'Saved.' : q.saved}</p>}
      {q.error && <p className="err small">{q.error}</p>}

      <form action={save} className="card">
        <h2>Shop</h2>
        <div className="fields">
          <div className="field"><label htmlFor="name">Shop name</label>
            <input id="name" name="name" defaultValue={shop.name} required /></div>
          <div className="field"><label htmlFor="phone">Phone</label>
            <input id="phone" name="phone" defaultValue={shop.phone} /></div>
          <div className="field"><label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" defaultValue={shop.email} /></div>
          <div className="field"><label htmlFor="address">Address</label>
            <input id="address" name="address" defaultValue={shop.address} /></div>
        </div>

        <h2 style={{ marginTop: 14 }}>Rates</h2>
        <p className="muted small" style={{ marginTop: -6 }}>
          Changing these affects new repair orders only. Orders already open
          keep the rate they were written at.
        </p>
        <div className="fields">
          <div className="field"><label htmlFor="labor_rate">Labour rate per hour</label>
            <input id="labor_rate" name="labor_rate" inputMode="decimal"
                   defaultValue={(shop.labor_rate_cents / 100).toFixed(2)} /></div>
          <div className="field"><label htmlFor="tax_rate">Tax %</label>
            <input id="tax_rate" name="tax_rate" inputMode="decimal"
                   defaultValue={(Number(shop.tax_rate) * 100).toFixed(2)} /></div>
          <div className="field"><label htmlFor="parts_markup">Parts markup %</label>
            <input id="parts_markup" name="parts_markup" inputMode="decimal"
                   defaultValue={(Number(shop.parts_markup) * 100).toFixed(0)} /></div>
        </div>
        <button className="btn-accent">Save</button>
      </form>

      <div className="card">
        <h2>Plan</h2>
        <p style={{ margin: 0 }}>
          <span className="tag">{shop.plan.replace('_', ' + ')}</span>{' '}
          <span className="muted small">
            {shop.subscription_status}
            {shop.plan === 'trial' &&
              ` · trial ends ${new Date(shop.trial_ends_at).toLocaleDateString('en-CA')}`}
          </span>
        </p>
        <p className="muted small">
          Labour-guide lookups this shop has made: <strong>{lookups ?? 0}</strong>.
        </p>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Card payments are not wired up yet — billing is the next piece to build.
        </p>
      </div>

      <div className="card">
        <h2>Sample data</h2>
        <p className="muted small" style={{ marginTop: -4 }}>
          Three customers, four vehicles and two repair orders, so the screens
          have something in them while you look around. It does nothing if this
          shop already has customers, and you can delete the records afterwards.
        </p>
        <form action={seed}>
          <button className="quiet">Load sample data</button>
        </form>
      </div>
    </>
  );
}
