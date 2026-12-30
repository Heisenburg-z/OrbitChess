'use client';

import React, { useEffect } from 'react';
import { MovexProvider as NativeMovexProvider } from 'movex-react';
import { captureEvent, setUser as setSentryUser } from '@sentry/nextjs';
import { isOneOf } from '@xmatter/util-kit';
import { config } from '../../config';
import { useSessionUserOrSetAsGuest } from '../../modules/User/hooks';
import { CustomSession } from '../../services/Auth';
import movexConfig from '../../movex.config';
import { isTailnetOrigin } from '@app/modules/LocalAccess/origin';

export type Props = React.PropsWithChildren<{
  session?: CustomSession;
  endpointOverride?: string;
}>;

export const MovexProvider = React.memo(({ session, endpointOverride, children }: Props) => {
  const user = useSessionUserOrSetAsGuest(session);

  useEffect(() => {
    setSentryUser(user);
  }, [user.id]);

  // On the private HTTPS gateway, proxy Socket.IO through the same origin.
  // Keep the original localhost:3333 endpoint for direct Ubuntu testing.
  const origin = typeof window === 'undefined' ? undefined : window.location.origin;
  const phoneOrigin = process.env.NEXT_PUBLIC_ORBITCHESS_PHONE_ORIGIN;
  const gatewayOrigin = origin && config.ENV === 'local-dev' &&
    ((isTailnetOrigin(phoneOrigin) && origin === phoneOrigin) ||
     /^http:\/\/(localhost|127\.0\.0\.1):4280$/.test(origin));
  const endpoint = endpointOverride || (gatewayOrigin ? origin : config.MOVEX_ENDPOINT_URL);

  return (
    <NativeMovexProvider
      movexDefinition={movexConfig}
      endpointUrl={endpoint}
      clientId={user.id}
      clientInfo={{
        displayName: user.displayName,
      }}
      logger={{
        onLog(event) {
          if (config.DEBUG_MODE) {
            console[event.method](event.prefix, event.message, event.payload);
          }

          if (isOneOf(event.method, ['error', 'warn'])) {
            captureEvent({
              level: event.method === 'warn' ? 'warning' : event.method,
              message: event.prefix + ' | ' + String(event.message),
              environment: config.ENV,
              // TODO: add more info if needed, like the resource id at least so it can be checked in the store
              //  if not more relevant, timely stuff
              // extra: {}
            });
          }
        },
      }}
    >
      {children}
    </NativeMovexProvider>
  );
});
