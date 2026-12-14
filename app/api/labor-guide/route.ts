import { NextResponse } from 'next/server';
import { currentShop } from '@/lib/supabase/server';
import { laborSuggestion } from '@/lib/labor-guide';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: Request) {
  const shop = await currentShop();
  if (!shop) return NextResponse.json({ error: 'sign in' }, { status: 401 });

  // The add-on is what the AI guide is sold as. Keep the gate here, on the
  // server, not in the page that calls it.
  if (shop.plan !== 'standard_ai' && shop.plan !== 'trial') {
    return NextResponse.json(
      { error: 'The labour guide is part of the AI add-on.' }, { status: 402 });
  }

  const body = await req.json().catch(() => null);
  const job = String(body?.job ?? '').trim().slice(0, 200);
  if (!job) return NextResponse.json({ error: 'job required' }, { status: 400 });

  try {
    const out = await laborSuggestion(
      shop.id,
      {
        year: body?.year ? Number(body.year) : null,
        make: String(body?.make ?? '').slice(0, 40),
        model: String(body?.model ?? '').slice(0, 40),
        engine: String(body?.engine ?? '').slice(0, 60),
      },
      job,
      body?.job_id ? String(body.job_id) : undefined,
    );
    return NextResponse.json(out);
  } catch (e) {
    console.error('labor-guide', e);
    return NextResponse.json({ error: 'could not estimate' }, { status: 502 });
  }
}
