'use client';

import { MovexBoundResource, MovexConnection } from 'movex-react';
import { pluralize } from '@xmatter/util-kit';
import { Menu, Item, useContextMenu } from 'react-contexify';
import { config } from '@app/config';
import movexConfig from '@app/movex.config';
import { movexSubcribersToUserMap } from '../../providers/MovexProvider';
import { useRoomDetails } from '@app/modules/Room/hooks';

const MENU_ID = 'movex-participants-menu';

export default () => {
  const { show } = useContextMenu({ id: MENU_ID });
  const roomDetails = useRoomDetails();

  if (!roomDetails?.roomId) {
    return null;
  }

  return (
    <MovexConnection
      render={({ status, client }) => (
        <div className="orbit-connection-status text-sm text-right items-end justify-end">
          <div className="flex gap-1 text-right justify-end">
            {status === 'connected' ? (
              <span className="flex gap-1 items-center">
                Connected
                <span className="w-2 h-2 shrink-0 rounded-full bg-green-600 block" />
                {roomDetails.roomId && (
                  <MovexBoundResource
                    movexDefinition={movexConfig}
                    rid={`room:${roomDetails.roomId}`}
                    render={({ boundResource: { subscribers } }) => {
                      const participants = Object.values(
                        movexSubcribersToUserMap(subscribers)
                      );
                      const participantsCount = participants.length;

                      return (
                        <button onClick={(event) => show({ event })}
                          aria-label={`${participantsCount} ${pluralize(!(participantsCount === 1), 'participant')}`}>
                          ({participantsCount}<span className="orbit-connection-status__participant-word"> {pluralize(!(participantsCount === 1), 'participant')}</span>)
                          <Menu id={MENU_ID}>
                            {participants.map((p) => (
                              <Item key={p.id}>
                                {client.id === p.id
                                  ? `Me (${p.id})`
                                  : `${p.displayName || 'User'} (${p.id})`}
                              </Item>
                            ))}
                          </Menu>
                        </button>
                      );
                    }}
                  />
                )}
              </span>
            ) : (
              <span className="flex gap-1 items-center capitalize">
                {status}
                <span className="w-2 h-2 rounded-full bg-slate-600 block" />
              </span>
            )}
          </div>

          {config.DEBUG_MODE && <div>Movex Client: {client?.id}</div>}
        </div>
      )}
    />
  );
};
