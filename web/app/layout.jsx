import './globals.css';

export const metadata = {
  title: 'Provozní deník | Evidence serverovny',
  description: 'Evidence přístupů do serverovny a auditní historie.',
  robots: { index: false, follow: false },
  icons: { icon: '/icon.png', apple: '/icon.png' },
};
export default function RootLayout({ children }) {
  return (
    <html lang="cs">
      <body>{children}</body>
    </html>
  );
}
