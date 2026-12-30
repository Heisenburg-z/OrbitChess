import { useMemo, useSyncExternalStore } from 'react';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());
window.addEventListener('popstate', notify);
function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
const snapshot = () => location.pathname + location.search;
export function useLocation() { return useSyncExternalStore(subscribe, snapshot); }
function change(href: string, replace = false) {
  const url = new URL(href, location.href);
  if (url.origin !== location.origin) return;
  if (url.pathname + url.search === snapshot()) return;
  history[replace ? 'replaceState' : 'pushState']({}, '', url.pathname + url.search + url.hash);
  notify();
}
const router = { push: (href: string) => change(href), replace: (href: string) => change(href, true), refresh: () => location.reload(), back: () => history.back() };
export function useRouter() { return router; }
export function usePathname() { return useLocation().split('?')[0]; }
export function useSearchParams() { const value = useLocation(); return useMemo(() => new URLSearchParams(value.split('?')[1] || ''), [value]); }
export function useParams<T>() {
  const path = usePathname();
  return useMemo(() => {
    const result = path.match(/^\/room\/(?:a\/meetup|join|new)\/([a-zA-Z0-9_-]+)\/?$/);
    return (result ? { roomId: result[1] } : {}) as T;
  }, [path]);
}
export function useUrl() { const path = useLocation(); return useMemo(() => new URL(path, location.origin), [path]); }
