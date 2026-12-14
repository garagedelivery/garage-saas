import { redirect } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';

export default async function Login({
  searchParams,
}: { searchParams: Promise<{ sent?: string; error?: string; next?: string }> }) {
  if (await requireUser()) redirect('/dashboard');
  const q = await searchParams;

  async function send(form: FormData) {
    'use server';
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    if (!email) redirect('/login?error=Enter+your+email');
    const supabase = await db();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo:
          `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`
          + `?next=${encodeURIComponent(String(form.get('next') ?? '/dashboard'))}`,
      },
    });
    redirect(error ? `/login?error=${encodeURIComponent(error.message)}` : '/login?sent=1');
  }

  return (
    <main style={{ maxWidth: 400, margin: '0 auto', padding: '14vh 24px' }}>
      <img src="/brand/logo.svg" alt="GarageDelivery" height={40} />
      <div className="card" style={{ marginTop: 26 }}>
        {q.sent ? (
          <>
            <h2>Check your email</h2>
            <p className="muted">
              We sent a sign-in link. It works once and lasts an hour.
            </p>
          </>
        ) : (
          <form action={send}>
            <h2>Sign in</h2>
            <p className="muted small" style={{ marginTop: -4 }}>
              No password. We email you a link.
            </p>
            {q.error && <p className="err small">{q.error}</p>}
            <input type="hidden" name="next" value={q.next ?? '/dashboard'} />
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required
                     autoComplete="email" placeholder="you@yourshop.com" />
            </div>
            <button className="btn-accent" style={{ width: '100%' }}>
              Email me a link
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
