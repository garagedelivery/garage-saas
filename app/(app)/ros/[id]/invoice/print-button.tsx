'use client';

export default function PrintButton() {
  return (
    <button className="btn-accent no-print" style={{ marginBottom: 18 }}
            onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}
