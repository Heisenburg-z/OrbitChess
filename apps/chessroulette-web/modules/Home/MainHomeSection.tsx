import React from 'react';
import { Session } from 'next-auth';
import { Button } from '@app/components/Button';
import { links } from '../Room/links';
import Link from 'next/link';

type Props = {
  session?: Session;
  className?: string;
};

// A decorative, legal opening position (1. e4 e5 2. Nf3 Nc6).
// This is not a second interactive chessboard.
const previewPosition = [
  '♜', '', '♝', '♛', '♚', '♝', '♞', '♜',
  '♟', '♟', '♟', '♟', '', '♟', '♟', '♟',
  '', '', '♞', '', '', '', '', '',
  '', '', '', '', '♟', '', '', '',
  '', '', '', '', '♟', '', '', '',
  '', '', '', '', '', '♞', '', '',
  '♟', '♟', '♟', '♟', '', '♟', '♟', '♟',
  '♜', '♞', '♝', '♛', '♚', '♝', '', '♜',
];

function BoardPreview() {
  return (
    <div className="orbit-preview" aria-hidden="true">
      <div className="orbit-preview__halo" />
      <div className="orbit-preview__top">
        <span><span className="orbit-status-dot" /> THE ORBIT BOARD</span>
        <span>AN OPENING POSITION</span>
      </div>
      <div className="orbit-preview__frame">
        <div className="orbit-preview__board">
          {previewPosition.map((piece, index) => {
            const row = Math.floor(index / 8);
            const light = (row + index % 8) % 2 === 0;
            const isWhite = row >= 4;
            return (
              <div
                key={index}
                className={`orbit-preview__square ${light ? 'orbit-square-light' : 'orbit-square-dark'} ${index === 1 || index === 18 ? 'orbit-square-highlight' : ''}`}
              >
                {index % 8 === 0 && <small className="orbit-preview__rank">{8 - row}</small>}
                {row === 7 && <small className="orbit-preview__file">{'abcdefgh'[index % 8]}</small>}
                {piece && <span className={isWhite ? 'orbit-piece-white' : 'orbit-piece-black'}>{piece}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="orbit-preview__bottom">
        <span>Every move begins with a connection.</span>
        <span className="orbit-preview__move">2... Nc6</span>
      </div>
    </div>
  );
}

export const MainHomeSection: React.FC<Props> = ({ className = '' }) => {
  return (
    <main className={`orbit-home flex-1 ${className}`}>
      <section className="orbit-home__copy">
        <div className="orbit-eyebrow">
          <span className="orbit-status-dot" />
          A DEVORBIT BUILD PROJECT
        </div>
        <h1 className="orbit-home__title">
          Make your<br className="orbit-title-break" /> <span>next move.</span>
        </h1>
        <p className="orbit-home__description">
          Chess is better together. Invite a friend, share a board, and explore
          new positions in an open-source chess space built for connection.
        </p>
        <div className="orbit-home__actions">
          <div className="flex gap-4 bg-red-100s justify-center md:justify-start">
            <Link
              href={links.getOnDemandRoomCreationLink({
                activity: 'meetup',
                star: '1', // TODO: Would be better to type it
              })}
            >
              <Button type="primary" className="font-bold w-full">
                Connect
              </Button>
            </Link>
            <Link
              href={links.getOnDemandRoomCreationLink({
                activity: 'learn',
                instructor: true,
              })}
            >
              <Button type="primary" className="font-bold w-full">
                Play
              </Button>
            </Link>
            <Link
              href={links.getOnDemandRoomCreationLink({
                activity: 'learn',
                instructor: true,
              })}
            >
              <Button type="primary" className="font-bold w-full">
                Study
              </Button>
            </Link>
          </div>
        </div>
        <div className="orbit-home__features" aria-label="OrbitChess features">
          <div><strong>01</strong><span>Real-time games</span></div>
          <div><strong>02</strong><span>Private rooms</span></div>
          <div><strong>03</strong><span>Open source</span></div>
        </div>
        {process.env.NEXT_PUBLIC_ENV === 'local-dev' && (
          <p className="orbit-home__note">
            Local development mode · Cameras and account sign-in disabled.
          </p>
        )}
      </section>
      <BoardPreview />
    </main>
  );
};
