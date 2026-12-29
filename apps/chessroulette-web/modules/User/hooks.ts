import { useEffect, useState } from 'react';
import { generateGuestUserId, generateUserId } from '@app/util';
import { User } from '@app/modules/User/type';
import { useUpdateableSearchParams } from '@app/hooks/useSearchParams';
import { CustomSession } from '@app/services/Auth';

/** Keep a stable fallback per mounted guest and commit it to the URL only
 * after hydration. Calling router.push during server render throws because
 * the browser location does not exist (e.g. opening /room/find directly).
 */
const useGetOrSetUserId = (
  params: ReturnType<typeof useUpdateableSearchParams>,
  generate: () => string,
  enabled = true
) => {
  const [fallbackId] = useState(generate);
  const current = params.get('userId');
  useEffect(() => {
    if (enabled && !current) {
      params.set(prev => ({ ...prev, userId: fallbackId }));
    }
  }, [current, enabled, fallbackId, params]);
  return current || fallbackId;
};

export const useExistentUserIdOr = (newUserId?: string): string =>
  useGetOrSetUserId(useUpdateableSearchParams(), () => newUserId ?? generateUserId());

export const useUser = (idIfInexistent?: string): User => {
  const userId = useExistentUserIdOr(idIfInexistent);
  const params = useUpdateableSearchParams();

  return {
    id: userId,
    displayName: params.get('userDisplayName') || undefined,
  };
};

export const useSessionUserOrSetAsGuest = (session?: CustomSession): User => {
  const params = useUpdateableSearchParams();
  const userId = useGetOrSetUserId(params, generateGuestUserId, !session?.user);
  if (session?.user) return session.user;
  return {
    id: userId,
    displayName: params.get('userDisplayName') || 'guest',
  };
};
