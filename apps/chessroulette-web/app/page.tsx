import { Metadata } from 'next';
import Header from '../components/Header/Header';
import { MainHomeSection } from '../modules/Home/MainHomeSection';
import { authOptions } from '../services/Auth';
import { getCustomServerSession } from '../services/Auth/getCustomServerSession';
import Footer from '@app/components/Footer';

export const metadata: Metadata = {
  title: 'OrbitChess | Make your next move',
  description: 'Play chess together, share private rooms and study positions in an open-source chess space.',
};

export default async function Home() {
  const session = await getCustomServerSession(authOptions);

  return (
    <div className="orbit-home-shell flex flex-col min-h-full">
      <Header showOnboarding session={session} />
      <MainHomeSection session={session} />
      <Footer />
    </div>
  );
}
