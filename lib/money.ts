// Money is integer cents everywhere. It only becomes a string at the edge.
export function money(cents: number | string | null | undefined, currency = 'CAD') {
  const n = Number(cents ?? 0) / 100;
  return new Intl.NumberFormat('en-CA', {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol',
  }).format(n);
}

// "120.50" / "$120.50" / "120,50" -> 12050. Returns 0 rather than NaN,
// because a form field is never trusted to hold a number.
export function toCents(input: FormDataEntryValue | null | undefined): number {
  const s = String(input ?? '').replace(/[^0-9.,-]/g, '').replace(',', '.');
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function toHours(input: FormDataEntryValue | null | undefined): number {
  const n = Number.parseFloat(String(input ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

export function toInt(input: FormDataEntryValue | null | undefined): number | null {
  const n = Number.parseInt(String(input ?? '').replace(/[^0-9-]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

export const str = (v: FormDataEntryValue | null | undefined) => String(v ?? '').trim();
