import { authOptions } from '@app/services/Auth';
import NextAuth from 'next-auth';

const handler = NextAuth(authOptions);
const handleAuth = (...args: Parameters<typeof handler>) => {
  if (process.env.NEXT_PUBLIC_ENV === 'local-dev') {
    return new Response('Accounts are disabled in local guest mode.', { status: 403 });
  }
  return handler(...args);
};

export { handleAuth as GET, handleAuth as POST };
