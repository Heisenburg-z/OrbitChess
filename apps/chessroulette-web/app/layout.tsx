import { SpeedInsights } from '@vercel/speed-insights/next';
import { Analytics } from '@vercel/analytics/react';
import { Metadata } from 'next';
import '../styles.css';

export const metadata: Metadata = {
  title: 'OrbitChess',
  description: 'An open-source chess space by the DevOrbit Build community. Play, study and connect.',
  icons: { icon: '/orbitchess-icon.svg' },
};

const isLocal = process.env.NEXT_PUBLIC_ENV === 'local-dev';

export default function RootLayout({
  // Layouts must accept a children prop.
  // This will be populated with nested layouts or pages
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        {!isLocal && <SpeedInsights />}
      </body>

      {/* Simple Analytics */}
      {!isLocal && <script
        data-collect-dnt="true"
        async
        src="https://scripts.simpleanalyticscdn.com/latest.js"
      />}
      {!isLocal && <Analytics />}
    </html>
  );
}
