import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'GarageDelivery',
  description: 'Estimates, repair orders and invoices for independent shops.',
  icons: { icon: '/brand/favicon.svg', apple: '/brand/png/apple-touch-icon.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600;700;800&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
