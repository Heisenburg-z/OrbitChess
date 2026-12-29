import React, { CSSProperties } from 'react';

type Props = {
  asLink?: boolean;
  darkBG?: boolean;
  withBeta?: boolean;
  withOutline?: boolean;
  mini?: boolean;
  className?: string;
  imgClassName?: string;
  width?: string;
  style?: CSSProperties;
  themeName?: string;
};

export const Logo: React.FC<Props> = ({ style, className = '', mini = false }) => (
  <div className={`orbit-logo ${className}`} style={style}>
    <svg className="orbit-logo__mark" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#163a34" />
      <ellipse cx="24" cy="24" rx="21" ry="11" transform="rotate(-40 24 24)" stroke="#74d9b9" strokeWidth="1.5" opacity=".85" />
      <path d="M17 33h17v4H17zm2-2c0-5 1-8 5-12l-6 3-5-4 7-7 1-5 5 5c7 1 11 7 8 20H19z" fill="#eee9d6" stroke="#163a34" strokeWidth="1.25" strokeLinejoin="round" />
      <circle cx="27" cy="15" r="1.35" fill="#163a34" />
      <circle cx="39" cy="12" r="2.4" fill="#e8bb70" />
    </svg>
    {!mini && <span>Orbit<span className="orbit-logo__accent">Chess</span></span>}
    {mini && <span className="sr-only">OrbitChess</span>}
  </div>
);
