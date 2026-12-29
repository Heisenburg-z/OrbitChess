import Link from 'next/link';
import { QuickMatch } from '@app/modules/Matchmaking/QuickMatch';

export const dynamic = 'force-dynamic';

export default function FindOpponent() {
  if (process.env.NEXT_PUBLIC_ENV !== 'local-dev' ||
      process.env.ORBITCHESS_LOCAL_MATCHMAKING !== 'true' ||
      process.env.NEXT_PUBLIC_CAMERA_ON === 'true') {
    return (
      <main className="min-h-screen grid place-content-center gap-4 text-center p-6">
        <h1 className="text-2xl font-semibold">Matchmaking is not available here.</h1>
        <Link href="/" className="underline">Return home</Link>
      </main>
    );
  }
  return <QuickMatch />;
}
