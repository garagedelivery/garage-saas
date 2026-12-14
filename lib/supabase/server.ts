import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

// The signed-in shop's client. Every query through this one is filtered by
// row level security, so a missing WHERE clause cannot leak another shop.
export async function db() {
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => jar.set(name, value, options));
          } catch {
            // called from a Server Component; the middleware refreshes instead
          }
        },
      },
    },
  );
}

// Bypasses row level security. Only for the estimate link, the Stripe
// webhook and the labour-guide cache -- places with no signed-in user.
// Never hand this client a value that came from a browser without checking
// it first.
export function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export async function requireUser() {
  const supabase = await db();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

// The shop the signed-in person belongs to. One shop per person for now;
// returning the row rather than the id saves a second query on every page.
export async function currentShop() {
  const supabase = await db();
  const { data } = await supabase
    .from('shop_users')
    .select('role, shops(*)')
    .limit(1)
    .maybeSingle();
  if (!data?.shops) return null;
  const shop = data.shops as unknown as Shop;
  return { ...shop, role: data.role as string };
}

export type Shop = {
  id: string; name: string; slug: string; phone: string; email: string;
  address: string; labor_rate_cents: number; tax_rate: number;
  parts_markup: number; currency: string; logo_url: string | null;
  plan: string; subscription_status: string; trial_ends_at: string;
  ai_lookups_used: number;
};
