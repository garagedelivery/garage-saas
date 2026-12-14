'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Resend } from 'resend';
import { db, currentShop } from '@/lib/supabase/server';
import { str, toCents, toHours } from '@/lib/money';

// Every action below writes through the signed-in client, so row level
// security re-checks the shop on each statement. The shop_id we attach is
// belt and braces -- the policy is the actual guard.

async function ctx() {
  const shop = await currentShop();
  if (!shop) redirect('/login');
  return { shop, sb: await db() };
}

export async function addJob(roId: string, form: FormData) {
  const { shop, sb } = await ctx();
  const title = str(form.get('title'));
  if (!title) return;
  const { count } = await sb.from('ro_jobs')
    .select('id', { count: 'exact', head: true }).eq('ro_id', roId);
  await sb.from('ro_jobs').insert({
    shop_id: shop.id, ro_id: roId, title,
    detail: str(form.get('detail')), sort: count ?? 0,
  });
  revalidatePath(`/ros/${roId}`);
}

export async function removeJob(roId: string, jobId: string) {
  const { sb } = await ctx();
  await sb.from('ro_jobs').delete().eq('id', jobId);
  revalidatePath(`/ros/${roId}`);
}

export async function addLabor(roId: string, jobId: string, form: FormData) {
  const { shop, sb } = await ctx();
  const hours = toHours(form.get('hours'));
  if (hours <= 0) return;
  const { data: ro } = await sb.from('repair_orders')
    .select('labor_rate_cents').eq('id', roId).single();
  await sb.from('ro_labor').insert({
    shop_id: shop.id, job_id: jobId,
    description: str(form.get('description')) || 'Labour',
    hours,
    rate_cents: ro?.labor_rate_cents ?? shop.labor_rate_cents,
    source: str(form.get('source')) === 'ai_guide' ? 'ai_guide' : 'manual',
  });
  revalidatePath(`/ros/${roId}`);
}

export async function addPart(roId: string, jobId: string, form: FormData) {
  const { shop, sb } = await ctx();
  const description = str(form.get('description'));
  if (!description) return;
  const cost = toCents(form.get('cost'));
  const typed = toCents(form.get('price'));
  // No price given? Mark the cost up by the shop's default rather than
  // selling the part at cost by accident.
  const price = typed > 0 ? typed : Math.round(cost * (1 + Number(shop.parts_markup)));
  await sb.from('ro_parts').insert({
    shop_id: shop.id, job_id: jobId, description,
    part_number: str(form.get('part_number')),
    qty: toHours(form.get('qty')) || 1,
    cost_cents: cost, price_cents: price,
  });
  revalidatePath(`/ros/${roId}`);
}

export async function removeLine(roId: string, table: 'ro_labor' | 'ro_parts', id: string) {
  const { sb } = await ctx();
  await sb.from(table).delete().eq('id', id);
  revalidatePath(`/ros/${roId}`);
}

const FLOW = ['estimate', 'sent', 'approved', 'in_progress',
              'complete', 'invoiced', 'paid', 'void'];

export async function setStatus(roId: string, status: string) {
  const { sb } = await ctx();
  if (!FLOW.includes(status)) return;
  const patch: Record<string, unknown> = { status };
  if (status === 'invoiced') patch.invoiced_at = new Date().toISOString();
  if (status === 'paid') patch.paid_at = new Date().toISOString();
  await sb.from('repair_orders').update(patch).eq('id', roId);
  revalidatePath(`/ros/${roId}`);
}

// Sends the estimate link and flips the RO to 'sent', which is the only
// status estimate_approve() will act on.
export async function sendEstimate(roId: string) {
  const { shop, sb } = await ctx();

  const { data: ro } = await sb.from('repair_orders')
    .select('number, approval_token, customers(name, email), vehicles(year, make, model)')
    .eq('id', roId).single();
  if (!ro) return { error: 'Repair order not found.' };

  const customer = ro.customers as unknown as { name: string; email: string };
  const vehicle = ro.vehicles as unknown as { year: number; make: string; model: string };
  const link = `${process.env.NEXT_PUBLIC_SITE_URL}/e/${ro.approval_token}`;

  await sb.from('repair_orders')
    .update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', roId);
  revalidatePath(`/ros/${roId}`);

  if (!customer?.email) {
    // Still useful: the advisor can read the link down the phone or text it.
    return { link, sent: false, reason: 'No email on file — copy the link instead.' };
  }
  if (!process.env.RESEND_API_KEY) {
    return { link, sent: false, reason: 'Email is not configured yet.' };
  }

  const car = [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(' ');
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.MAIL_FROM ?? 'estimates@example.com',
      to: customer.email,
      subject: `Estimate for your ${car} — ${shop.name}`,
      text: `Hello ${customer.name},

Your estimate for the ${car} is ready. Open it here to approve or decline
each item:

${link}

Nothing is started until you approve it.

${shop.name}
${shop.phone}`,
    });
    return { link, sent: true };
  } catch (e) {
    console.error('resend', e);
    return { link, sent: false, reason: 'Email failed to send — copy the link.' };
  }
}
