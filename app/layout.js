import './globals.css';
export const metadata = { title: 'Talk AMA', description: 'Ask the speakers', robots: { index: false } };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#0060ff' };
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
