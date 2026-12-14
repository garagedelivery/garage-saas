import { redirect } from 'next/navigation';
import { currentShop, requireUser } from '@/lib/supabase/server';
import Nav from './nav';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!await requireUser()) redirect('/login');
  const shop = await currentShop();
  if (!shop) redirect('/welcome');

  const days = Math.ceil(
    (new Date(shop.trial_ends_at).getTime() - Date.now()) / 86_400_000);

  return (
    <div className="shell">
      <Nav shopName={shop.name} />
      <main>
        {shop.plan === 'trial' && (
          <p className="note small no-print" style={{ marginTop: 0 }}>
            {days > 0
              ? `Trial — ${days} day${days === 1 ? '' : 's'} left.`
              : 'Your trial has ended. Add a card in Settings to keep going.'}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
