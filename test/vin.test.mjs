// Run with: npm run test:vin
// Compiles lib/vin.ts on the fly is overkill -- this imports the built copy.
import { decodeVin, normaliseVin } from '../.vin-build/vin.js';

let failed = 0;
const is = (got, want, what) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.log(`  FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
  return ok;
};

// Real VINs that must decode and pass the check digit.
const GOOD = [
  ['1HGCM82633A004352', 2003, 'Honda'],   // the textbook Honda Accord
  ['JH4TB2H26CC000000', 2012, 'Acura'],
  ['5YJ3E1EAXJF006588', 2018, 'Tesla'],
  ['WBA3A5C52DF598123', 2013, 'BMW'],
  ['1FTFW1ET9DFC10312', 2013, 'Ford'],
  ['2HKRW2H83HH100412', 2017, 'Honda'],
  ['1FTEW1E51KF100233', 2019, 'Ford'],
  ['2HGFB2F54EH500119', 2014, 'Honda'],
];

console.log('valid VINs decode');
for (const [vin, year, make] of GOOD) {
  const d = decodeVin(vin);
  is(d.valid, true, `${vin} check digit`);
  is(d.year, year, `${vin} year`);
  is(d.make, make, `${vin} make`);
}

console.log('a mistyped VIN is caught');
// Swap a character for one with a DIFFERENT transliterated value, which is
// what the check digit exists to catch.
const SWAP = { '0':'5', '1':'6', '2':'7', '3':'8', '4':'9',
               '5':'0', '6':'1', '7':'2', '8':'3', '9':'4',
               A:'C', B:'D', C:'E', D:'F', E:'G', F:'H', G:'K', H:'L',
               J:'C', K:'D', L:'E', M:'F', N:'G', P:'L', R:'C',
               S:'D', T:'E', U:'F', V:'G', W:'H', X:'K', Y:'L', Z:'C' };
for (const [vin] of GOOD) {
  const typo = vin.slice(0, 5) + SWAP[vin[5]] + vin.slice(6);
  is(decodeVin(typo).valid, false, `typo in ${vin}`);
}

console.log('the blind spot is known, not pretended away');
// A, J and 1 all transliterate to 1, so the check digit cannot tell them
// apart -- nor B/S/2, C/T/3 and so on. Confusing A for 1 is exactly the
// mistake someone makes reading a dirty door jamb, and the maths will not
// save them. Only the online lookup catches it, and nothing catches it if
// the resulting VIN also exists. Worth knowing before trusting a VIN.
is(decodeVin('1HGCM82633A004352').valid, true, 'the real VIN');
// Character 11 is 'A' (value 1); 'J' is also value 1, so the sum is unchanged.
is(decodeVin('1HGCM82633J004352').valid, true, 'A->J slips through (expected)');

console.log('rubbish is rejected, not guessed at');
is(decodeVin('').wellFormed, false, 'empty');
is(decodeVin('HELLO').wellFormed, false, 'too short');
is(decodeVin('1HGCM82633A00435').wellFormed, false, '16 characters');
is(decodeVin('1HGCM82633A0043522').vin.length, 17, 'extra characters trimmed');
// I, O and Q are not VIN characters; they get stripped, so the length fails.
is(decodeVin('1HGCM8263IA004352').wellFormed, false, 'contains I');

console.log('typing habits are forgiven');
is(normaliseVin(' 1hgcm8 2633a-004352 '), '1HGCM82633A004352', 'spaces, dashes, lower case');

console.log(failed ? `\n${failed} assertion(s) failed` : '\nall assertions passed');
process.exit(failed ? 1 : 0);
