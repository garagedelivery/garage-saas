import { NextResponse } from 'next/server';
import { currentShop, admin } from '@/lib/supabase/server';
import { decodeVin } from '@/lib/vin';

export const runtime = 'nodejs';
export const maxDuration = 15;

// Free, no key, no registration: the US government's vPIC database, which
// covers anything sold in North America. Canada has no equivalent and does
// not need one -- the same VINs are in here.
const VPIC = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues';

type Decoded = {
  vin: string; valid: boolean; wellFormed: boolean;
  year: number | null; make: string | null; model: string | null;
  engine: string | null; trim: string | null; body: string | null;
  source: 'offline' | 'cache' | 'vpic';
  warning?: string;
};

export async function GET(
  _req: Request, { params }: { params: Promise<{ vin: string }> },
) {
  if (!await currentShop()) {
    return NextResponse.json({ error: 'sign in' }, { status: 401 });
  }
  const { vin: raw } = await params;
  const facts = decodeVin(raw);

  // Nothing to look up if it is not a VIN at all. Say so rather than
  // asking a remote service about rubbish.
  if (!facts.wellFormed) {
    return NextResponse.json(
      { ...facts, model: null, engine: null, trim: null, body: null,
        source: 'offline',
        warning: 'That is not 17 valid VIN characters.' } satisfies Decoded);
  }

  const sb = admin();
  const { data: hit } = await sb
    .from('vin_cache').select('*').eq('vin', facts.vin).maybeSingle();
  if (hit) {
    return NextResponse.json({
      ...facts,
      year: hit.year ?? facts.year, make: hit.make ?? facts.make,
      model: hit.model, engine: hit.engine, trim: hit.trim, body: hit.body,
      source: 'cache',
      warning: facts.valid ? undefined : 'Check digit fails — read it again.',
    } satisfies Decoded);
  }

  // Offline facts are already good enough to fill the form, so a slow or
  // dead lookup must never block the advisor. Three seconds, then move on.
  try {
    const res = await fetch(`${VPIC}/${facts.vin}?format=json`, {
      signal: AbortSignal.timeout(3000),
      headers: { accept: 'application/json' },
    });
    if (!res.ok) throw new Error(String(res.status));
    const row = (await res.json())?.Results?.[0] ?? {};
    const clean = (v: unknown) => {
      const s = String(v ?? '').trim();
      return s && s !== 'Not Applicable' ? s : null;
    };
    const out = {
      year: Number(row.ModelYear) || facts.year,
      make: clean(row.Make) ? titleCase(String(row.Make)) : facts.make,
      model: clean(row.Model),
      engine: [clean(row.DisplacementL) && `${Number(row.DisplacementL).toFixed(1)}L`,
               clean(row.EngineCylinders) && `${row.EngineCylinders}cyl`,
               clean(row.FuelTypePrimary)].filter(Boolean).join(' ') || null,
      trim: clean(row.Trim),
      body: clean(row.BodyClass),
    };

    // Cache it for every shop. A VIN's facts never change.
    await sb.from('vin_cache').upsert({ vin: facts.vin, ...out });

    return NextResponse.json({
      ...facts, ...out, source: 'vpic',
      warning: facts.valid ? undefined : 'Check digit fails — read it again.',
    } satisfies Decoded);
  } catch {
    // Degrade to what the VIN itself told us. Still year + make + validity.
    return NextResponse.json({
      ...facts, model: null, engine: null, trim: null, body: null,
      source: 'offline',
      warning: 'Lookup unavailable — year and make are from the VIN itself.',
    } satisfies Decoded);
  }
}

const titleCase = (s: string) =>
  s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
