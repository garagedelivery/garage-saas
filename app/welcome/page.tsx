import { redirect } from 'next/navigation';
import { db, currentShop, requireUser } from '@/lib/supabase/server';
import { str } from '@/lib/money';

export default async function Welcome({
  searchParams,
}: { searchParams: Promise<{ error?: string }> }) {
  if (!await requireUser()) redirect('/login');
  if (await currentShop()) redirect('/dashboard');
  const q = await searchParams;

  async function create(form: FormData) {
    'use server';
    const supabase = await db();
    const { error } = await supabase.rpc('create_shop', {
      shop_name: str(form.get('shop_name')),
      owner_name: str(form.get('owner_name')),
    });
    if (error) redirect(`/welcome?error=${encodeURIComponent(error.message)}`);
    redirect('/dashboard');
  }

  return (
    <main style={{ maxWidth: 440, margin: '0 auto', padding: '11vh 24px' }}>
      <img src="/brand/logo.svg" alt="GarageDelivery" height={40} />
      <div className="card" style={{ marginTop: 26 }}>
        <h2>Name your shop</h2>
        <p className="muted small" style={{ marginTop: -4 }}>
          You can change this and your rates in Settings. Nothing is charged
          for 14 days.
        </p>
        {q.error && <p className="err small">{q.error}</p>}
        <form action={create}>
          <div className="field">
            <label htmlFor="shop_name">Shop name</label>
            <input id="shop_name" name="shop_name" required
                   placeholder="Bayview Auto Service" />
          </div>
          <div className="field">
            <label htmlFor="owner_name">Your name</label>
            <input id="owner_name" name="owner_name" placeholder="Sam Oyelaran" />
          </div>
          <button className="btn-accent" style={{ width: '100%' }}>
            Open the shop
          </button>
        </form>
      </div>
    </main>
  );
}
