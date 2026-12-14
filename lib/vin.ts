// VIN decoding, the part that needs no network.
//
// A VIN is not an opaque string: ISO 3779 fixes what each position means.
// Characters 1-3 say who built it, character 10 is the model year, and
// character 9 is a check digit computed from the other sixteen. So year,
// make and "is this even a real VIN" are all answerable offline, instantly,
// while the advisor is still typing. Only model, engine and trim need a
// lookup -- see decodeVinOnline().

const TRANSLIT: Record<string, number> = {
  A:1, B:2, C:3, D:4, E:5, F:6, G:7, H:8,
  J:1, K:2, L:3, M:4, N:5, P:7, R:9,
  S:2, T:3, U:4, V:5, W:6, X:7, Y:8, Z:9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

// I, O and Q are never in a VIN -- they look too much like 1 and 0.
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

export function normaliseVin(raw: string) {
  return raw.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '').slice(0, 17);
}

export function checkDigitOk(vin: string): boolean {
  if (!VIN_RE.test(vin)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const ch = vin[i];
    const val = /\d/.test(ch) ? Number(ch) : TRANSLIT[ch];
    if (val === undefined) return false;
    sum += val * WEIGHTS[i];
  }
  const expect = sum % 11;
  return vin[8] === (expect === 10 ? 'X' : String(expect));
}

// Character 10. The code repeats every 30 years, so character 7 breaks the
// tie: a letter there means 2010 or later, a digit means 1980-2009.
const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789';

export function modelYear(vin: string): number | null {
  if (vin.length < 10) return null;
  const i = YEAR_CODES.indexOf(vin[9]);
  if (i < 0) return null;
  const modern = /[A-Z]/.test(vin[6]);
  const year = (modern ? 2010 : 1980) + i;
  // A VIN cannot be for a year further out than next model year.
  return year > new Date().getFullYear() + 1 ? year - 30 : year;
}

// World Manufacturer Identifier, characters 1-3. This is the short list --
// what actually rolls into an independent shop in Canada. An unknown WMI
// falls back to the online lookup rather than guessing.
const WMI: Record<string, string> = {
  '1G1':'Chevrolet', '1G6':'Cadillac', '1GC':'Chevrolet', '1GK':'GMC',
  '1GT':'GMC', '1GN':'Chevrolet', '2G1':'Chevrolet', '3G1':'Chevrolet',
  '1FA':'Ford', '1FM':'Ford', '1FT':'Ford', '1FD':'Ford', '2FA':'Ford',
  '2FM':'Ford', '3FA':'Ford', '1C3':'Chrysler', '1C4':'Jeep', '1C6':'Ram',
  '2C3':'Chrysler', '2C4':'Chrysler', '3C4':'Chrysler', '3C6':'Ram',
  '1HG':'Honda', '2HG':'Honda', '2HK':'Honda', '5FN':'Honda', '5J6':'Honda',
  'JHM':'Honda', 'SHH':'Honda', '19X':'Honda', '19U':'Acura', 'JH4':'Acura',
  '4T1':'Toyota', '4T3':'Toyota', '5TD':'Toyota', '5TF':'Toyota',
  'JTD':'Toyota', 'JTE':'Toyota', 'JTM':'Toyota', '2T1':'Toyota',
  'JTH':'Lexus', 'JTJ':'Lexus', '58A':'Lexus',
  '1N4':'Nissan', '1N6':'Nissan', '3N1':'Nissan', '5N1':'Nissan',
  'JN1':'Nissan', 'JN8':'Nissan', 'JNK':'Infiniti',
  'KMH':'Hyundai', 'KM8':'Hyundai', '5NP':'Hyundai', 'KNA':'Kia',
  'KND':'Kia', '5XY':'Kia', 'JM1':'Mazda', 'JM3':'Mazda', '3MZ':'Mazda',
  '4S3':'Subaru', '4S4':'Subaru', 'JF1':'Subaru', 'JF2':'Subaru',
  'WVW':'Volkswagen', '3VW':'Volkswagen', '1VW':'Volkswagen',
  'WAU':'Audi', 'TRU':'Audi', 'WBA':'BMW', 'WBS':'BMW', '5UX':'BMW',
  'WDD':'Mercedes-Benz', 'WDC':'Mercedes-Benz', '4JG':'Mercedes-Benz',
  'YV1':'Volvo', 'LRB':'Buick', '1G4':'Buick', '2G4':'Buick',
  'ML3':'Mitsubishi', 'JA4':'Mitsubishi', '5YJ':'Tesla', '7SA':'Tesla',
};

export type VinFacts = {
  vin: string;
  valid: boolean;      // passes the check digit
  wellFormed: boolean; // 17 legal characters, even if the check digit fails
  year: number | null;
  make: string | null;
  country: string | null;
};

const COUNTRY: [RegExp, string][] = [
  [/^[1-5]/, 'United States'], [/^2/, 'Canada'], [/^3/, 'Mexico'],
  [/^[JK]/, 'Japan / Korea'], [/^[LS-Z]/, 'Europe / Asia'],
];

// Instant, offline, no key, no rate limit.
export function decodeVin(raw: string): VinFacts {
  const vin = normaliseVin(raw);
  const wellFormed = VIN_RE.test(vin);
  return {
    vin,
    wellFormed,
    valid: wellFormed && checkDigitOk(vin),
    year: wellFormed ? modelYear(vin) : null,
    make: wellFormed ? (WMI[vin.slice(0, 3)] ?? null) : null,
    country: wellFormed
      ? (COUNTRY.find(([re]) => re.test(vin))?.[1] ?? null) : null,
  };
}
