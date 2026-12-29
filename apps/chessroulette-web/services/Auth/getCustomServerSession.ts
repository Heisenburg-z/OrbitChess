'use server';

import { getServerSession } from 'next-auth';
import { CustomSession } from './types';

export const getCustomServerSession = async (
  ...args: Parameters<typeof getServerSession>
): Promise<CustomSession | undefined> => {
  if (process.env.NEXT_PUBLIC_ENV === 'local-dev') {
    return undefined;
  }
  return ((await getServerSession(...args)) as CustomSession | null) ?? undefined;
};
