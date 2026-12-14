import Anthropic from '@anthropic-ai/sdk';
import { admin } from './supabase/server';
import crypto from 'node:crypto';

// WHAT THIS IS, AND IS NOT
//
// Mitchell1, ALLDATA and Motor sell labour times measured on real cars and
// backed by a licence. This is not that. It is a model's estimate, and it
// will sometimes be wrong -- usually by underquoting an awkward job.
//
// So: it is a STARTING POINT the advisor edits, never a quote that goes out
// on its own. Every suggestion is stored with source = 'ai_guide' so a shop
// can look back and see which hours it accepted unchanged. Keep the wording
// in the UI honest about this; a shop that trusts it blindly eats the
// difference on a job that runs long.

export type Suggestion = {
  hours: number;
  low_hours: number;
  high_hours: number;
  reasoning: string;
  parts: { description: string; part_number?: string; qty: number }[];
  cached: boolean;
};

export type VehicleKey = {
  year?: number | null; make?: string; model?: string; engine?: string;
};

const MODEL = 'claude-haiku-5-5';

function cacheKey(v: VehicleKey, job: string) {
  const raw = [v.year ?? '', v.make ?? '', v.model ?? '', v.engine ?? '', job]
    .map((s) => String(s).toLowerCase().trim().replace(/\s+/g, ' '))
    .join('|');
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

const TOOL = {
  name: 'labor_estimate',
  description: 'Return the book-time estimate for this job on this vehicle.',
  input_schema: {
    type: 'object' as const,
    properties: {
      hours: { type: 'number', description: 'Most likely billable hours.' },
      low_hours: { type: 'number', description: 'Clean car, everything cooperates.' },
      high_hours: { type: 'number', description: 'Seized fasteners, rust, awkward access.' },
      reasoning: {
        type: 'string',
        description: 'One or two sentences an advisor could read to a customer. '
          + 'Name what drives the time on THIS vehicle.',
      },
      parts: {
        type: 'array',
        description: 'Parts the job normally needs, including consumables.',
        items: {
          type: 'object',
          properties: {
            description: { type: 'string' },
            part_number: { type: 'string' },
            qty: { type: 'number' },
          },
          required: ['description', 'qty'],
        },
      },
    },
    required: ['hours', 'low_hours', 'high_hours', 'reasoning', 'parts'],
  },
};

export async function laborSuggestion(
  shopId: string, vehicle: VehicleKey, job: string, jobId?: string,
): Promise<Suggestion> {
  const key = cacheKey(vehicle, job);
  const sb = admin();

  // Cache first. Shops ask for the same twenty jobs over and over, so most
  // lookups should never reach the model at all.
  const { data: hit } = await sb
    .from('labor_suggestions').select('*').eq('cache_key', key).maybeSingle();

  if (hit) {
    await sb.from('labor_lookups').insert({
      shop_id: shopId, suggestion_id: hit.id, job_id: jobId ?? null, cached: true,
    });
    return {
      hours: Number(hit.hours), low_hours: Number(hit.low_hours),
      high_hours: Number(hit.high_hours), reasoning: hit.reasoning,
      parts: hit.parts ?? [], cached: true,
    };
  }

  const car = [vehicle.year, vehicle.make, vehicle.model, vehicle.engine]
    .filter(Boolean).join(' ') || 'an unspecified vehicle';

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system:
      'You are an estimator in an independent repair shop. Give realistic '
      + 'billable book time, the kind a shop would actually charge, not a '
      + 'flat-rate manual best case and not a tech lunch-break guess. '
      + 'Include diagnosis time only when the job named is a diagnosis. '
      + 'If the vehicle is vague, estimate for the most common configuration '
      + 'and say so in the reasoning.',
    tools: [TOOL],
    tool_choice: { type: 'tool', name: 'labor_estimate' },
    messages: [{ role: 'user', content: `Vehicle: ${car}\nJob: ${job}` }],
  });

  const block = res.content.find((c) => c.type === 'tool_use');
  if (!block || block.type !== 'tool_use') {
    throw new Error('no estimate returned');
  }
  const out = block.input as Omit<Suggestion, 'cached'>;

  const { data: saved } = await sb.from('labor_suggestions').insert({
    cache_key: key,
    year: vehicle.year ?? null, make: vehicle.make ?? '',
    model: vehicle.model ?? '', engine: vehicle.engine ?? '',
    job, hours: out.hours, low_hours: out.low_hours, high_hours: out.high_hours,
    reasoning: out.reasoning, parts: out.parts ?? [], model_used: MODEL,
  }).select('id').single();

  await sb.from('labor_lookups').insert({
    shop_id: shopId, suggestion_id: saved?.id ?? null,
    job_id: jobId ?? null, cached: false,
  });

  return { ...out, parts: out.parts ?? [], cached: false };
}
