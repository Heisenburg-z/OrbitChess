import Link from 'next/link';

export default () => {
  return (
    <footer className="orbit-footer">
      <span>OrbitChess · DevOrbit Build community</span>
      <div>
        <Link href="https://github.com/Heisenburg-z/OrbitChess/blob/main/LICENSE" target="_blank" rel="noreferrer">MIT license</Link>
        <span aria-hidden="true"> / </span>
        <Link href="https://github.com/movesthatmatter/chessroulette" target="_blank" rel="noreferrer">Chessroulette fork</Link>
        <span aria-hidden="true"> / </span>
        <Link href="https://movex.dev" target="_blank" rel="noreferrer">Powered by Movex</Link>
      </div>
    </footer>
  );
};
