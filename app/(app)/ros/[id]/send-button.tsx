'use client';
import { useState, useTransition } from 'react';
import { sendEstimate } from './actions';

export default function SendButton({ roId }: { roId: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<
    { link?: string; sent?: boolean; reason?: string; error?: string } | null>(null);

  return (
    <>
      <button className="btn-accent" disabled={pending}
              onClick={() => start(async () => setResult(await sendEstimate(roId)))}>
        {pending ? 'Sending…' : 'Send to customer'}
      </button>

      {result?.error && <p className="err small" style={{ marginTop: 10 }}>{result.error}</p>}

      {result?.link && (
        <div className="note small" style={{ marginTop: 10, width: '100%' }}>
          {result.sent
            ? <p style={{ margin: 0 }}>Emailed. The customer can approve or decline each job.</p>
            : <p style={{ margin: 0 }}><strong>{result.reason}</strong></p>}
          <div className="row" style={{ marginTop: 8 }}>
            <input readOnly value={result.link} className="grow"
                   onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn-quiet btn-sm"
                    onClick={() => navigator.clipboard?.writeText(result.link!)}>
              Copy
            </button>
          </div>
        </div>
      )}
    </>
  );
}
