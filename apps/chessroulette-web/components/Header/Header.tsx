import Link from 'next/link';
import { Logo } from '@app/components/Logo';
import { CustomSession } from '@app/services/Auth';
import ConnectionStatus from './ConnectionStatus';
import Image from 'next/image';
import GithubLogo from './assets/github-mark-white.svg';

type Props = {
  themeName?: string;
  showConnectionStatus?: boolean;
  showOnboarding?: boolean;
  session?: CustomSession;
};

export default (props: Props) => {
  return (
    <header className="orbit-header">
      <Link href="/" aria-label="OrbitChess home" className="orbit-header__brand">
        <Logo themeName={props.themeName} />
      </Link>
      <div className="orbit-header__links">
        {props.showConnectionStatus && <ConnectionStatus />}
        {props.showOnboarding && (
          <>
            <span className="orbit-header__tag">OPEN SOURCE</span>
            <Link
              href="https://github.com/Heisenburg-z/OrbitChess"
              target="_blank"
              rel="noreferrer"
              title="OrbitChess on GitHub"
              aria-label="OrbitChess on GitHub (opens a new tab)"
              className="orbit-header__github"
            >
              <Image src={GithubLogo} alt="" width={20} /><span>GitHub</span>
            </Link>
          </>
        )}
      </div>
    </header>
  );
};
