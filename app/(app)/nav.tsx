'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  ['/dashboard', 'Today'],
  ['/ros', 'Repair orders'],
  ['/customers', 'Customers'],
  ['/settings', 'Settings'],
];

export default function Nav({ shopName }: { shopName: string }) {
  const path = usePathname();
  return (
    <nav className="side no-print">
      <Link href="/dashboard" style={{ padding: '4px 11px 14px' }}>
        <img src="/brand/logo-light.svg" alt="GarageDelivery" height={28} />
      </Link>
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href}
              aria-current={path.startsWith(href) ? 'page' : undefined}>
          {label}
        </Link>
      ))}
      <div style={{ marginTop: 'auto', paddingTop: 20, fontSize: 12,
                    color: '#9A9389', borderTop: '1px solid #2C3135' }}>
        {shopName}
      </div>
    </nav>
  );
}
