import './globals.css';

export const metadata = {
  title: 'Shadowing Coach',
  description: 'TED でシャドーイング、AI が添削',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Shadowing', statusBarStyle: 'black-translucent' },
  icons: { apple: '/apple-touch-icon.png', icon: '/icon-192.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#070b1a',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
