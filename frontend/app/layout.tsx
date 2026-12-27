import './globals.css';
export const metadata = { title: 'Krikbuzz Live', description: 'Ball-by-ball live match centre' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
