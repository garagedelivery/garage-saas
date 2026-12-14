import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import '../globals.css';

export const dynamic = 'force-dynamic';

// A page you can open before anything works, to find out what is missing.
// It never prints a secret -- only whether one is set, and how long it is.

type Check = { name: string; ok: boolean | null; detail: string; fix?: string };

function envCheck(
  name: string, required: boolean, note: string, fix: string,
): Check {
  const v = process.env[name];
  return {
    name,
    ok: v ? true : (required ? false : null),
    detail: v
      ? `set · ${v.length} characters${name.startsWith('NEXT_PUBLIC') ? ` · ${v.slice(0, 28)}${v.length > 28 ? '…' : ''}` : ''}`
      : (required ? `missing — ${note}` : `not set — ${note}`),
    fix: v ? undefined : fix,
  };
}

export default async function Setup() {
  const host = (await headers()).get('host') ?? '';
  const proto = host.startsWith('localhost') ? 'http' : 'https';
  const seenAt = `${proto}://${host}`;

  const checks: Check[] = [
    envCheck('NEXT_PUBLIC_SUPABASE_URL', true,
      'the app has no database to talk to',
      'Supabase → Project Settings → API → Project URL'),
    envCheck('NEXT_PUBLIC_SUPABASE_ANON_KEY', true,
      'nobody can sign in',
      'Supabase → Project Settings → API → publishable / anon key'),
    envCheck('SUPABASE_SERVICE_ROLE_KEY', true,
      'the estimate link and the labour-guide cache will fail',
      'Supabase → Project Settings → API → service_role key. Server only — never NEXT_PUBLIC_'),
    envCheck('NEXT_PUBLIC_SITE_URL', true,
      'estimate links will point nowhere',
      `Set it to ${seenAt}`),
    envCheck('ANTHROPIC_API_KEY', false,
      'the labour guide is switched off, everything else works',
      'console.anthropic.com → API keys'),
    envCheck('RESEND_API_KEY', false,
      'estimates cannot be emailed; the advisor copies the link instead',
      'resend.com → API keys'),
    envCheck('MAIL_FROM', false,
      'emails have no from address',
      'e.g. GarageDelivery <estimates@yourdomain.com>, on a domain verified in Resend'),
  ];

  // Does the URL in the env vars actually match where this page is served?
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? '';
  if (siteUrl) {
    const matches = siteUrl.replace(/\/$/, '') === seenAt;
    checks.push({
      name: 'Site URL matches this address',
      ok: matches,
      detail: matches
        ? `${seenAt}`
        : `NEXT_PUBLIC_SITE_URL is ${siteUrl} but you are on ${seenAt}`,
      fix: matches ? undefined
        : 'Estimate links are built from NEXT_PUBLIC_SITE_URL, so they will point at the wrong place.',
    });
  }

  // Can we reach the database, and has the schema been run?
  let dbOk: boolean | null = null;
  let dbDetail = 'skipped — fill the Supabase variables in first';
  let dbFix: string | undefined;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        { auth: { persistSession: false } },
      );
      // Signed out, so row level security returns nothing -- but the call
      // only succeeds at all if the table is there.
      const { error } = await sb.from('shops').select('id').limit(1);
      if (error && /does not exist|schema cache/i.test(error.message)) {
        dbOk = false;
        dbDetail = 'reached Supabase, but the tables are not there';
        dbFix = 'Paste db/schema.sql into Supabase → SQL Editor → Run.';
      } else if (error) {
        dbOk = false;
        dbDetail = error.message;
      } else {
        dbOk = true;
        dbDetail = 'connected, and the schema is installed';
      }
    } catch (e) {
      dbOk = false;
      dbDetail = e instanceof Error ? e.message : 'could not reach Supabase';
      dbFix = 'Check the project URL, and that the Supabase project is not paused.';
    }
  }
  checks.push({ name: 'Database', ok: dbOk, detail: dbDetail, fix: dbFix });

  const blocking = checks.filter((c) => c.ok === false).length;

  return (
    <main style={{ maxWidth: 680, margin: '0 auto', padding: '40px 22px 80px' }}>
      <img src="/brand/logo.svg" alt="GarageDelivery" height={34} />
      <h1 style={{ marginTop: 22 }}>Setup check</h1>
      <p className="muted">
        Nothing here is secret — it only says whether each value is set,
        never what it is.
      </p>

      <p className={blocking ? 'err' : 'note'}>
        {blocking
          ? `${blocking} thing${blocking === 1 ? '' : 's'} still to do before the app will run.`
          : 'Everything required is in place. Open the app and name your shop.'}
      </p>

      <div className="card">
        <table>
          <tbody>
            {checks.map((c) => (
              <tr key={c.name}>
                <td style={{ width: 26, fontSize: 17 }}>
                  {c.ok === true ? '✓' : c.ok === false ? '✗' : '–'}
                </td>
                <td>
                  <strong style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>
                    {c.name}
                  </strong>
                  <div className="muted small">{c.detail}</div>
                  {c.fix && <div className="small" style={{ color: 'var(--ink)' }}>{c.fix}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Also worth checking in Supabase</h2>
        <p className="small muted" style={{ margin: 0 }}>
          These cannot be tested from here, but they break sign-in if they are wrong:
        </p>
        <ul className="small" style={{ paddingLeft: 20 }}>
          <li>Authentication → URL Configuration → Site URL is <code>{seenAt}</code></li>
          <li>Redirect URLs includes <code>{seenAt}/auth/callback</code></li>
          <li>Authentication → Providers → Email is on, with magic links allowed</li>
        </ul>
      </div>

      <p className="small muted">
        Delete this page before you sell the first seat, or leave it — it
        gives nothing away.
      </p>
    </main>
  );
}
