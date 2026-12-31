import { useMemo, useSyncExternalStore } from 'react';
import { createNavigationController } from './navigationController';
const navigation=createNavigationController(window);
export const registerNavigationGuard=navigation.registerGuard;
export function useLocation() { return useSyncExternalStore(navigation.subscribe, navigation.getLocation); }
const router = { push: (href: string) => navigation.change(href), replace: (href: string) => navigation.change(href, true), refresh: navigation.refresh, back: navigation.back };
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
