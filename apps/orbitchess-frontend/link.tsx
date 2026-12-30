import React from 'react';
import { useRouter } from './navigation';
export default function Link({ href, onClick, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const router = useRouter();
  return <a {...props} href={href} onClick={e => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || props.target || props.download) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    e.preventDefault(); router.push(url.pathname + url.search + url.hash);
  }} />;
}
