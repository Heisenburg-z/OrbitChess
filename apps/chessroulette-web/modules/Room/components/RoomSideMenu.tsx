'use client';

import { ClipboardCopyButton } from '@app/components/ClipboardCopyButton';
import { Icon } from '@app/components/Icon';
import { RoomActivityType } from '../links';
import { useRoomLinkId } from '../hooks';

type Props = {
  roomId: string;
  activity: RoomActivityType;
};

export const RoomSideMenu = ({ activity }: Props) => {
  const { joinRoomLink } = useRoomLinkId(activity);

  return (
    <div className="flex flex-col items-center gap-4">
      {joinRoomLink && (
        <ClipboardCopyButton
          buttonComponentType="Button"
          value={joinRoomLink}
          render={(copied) => (
            <span className="flex flex-col gap-1 items-center">
              <Icon name={copied ? 'CheckIcon' : 'PaperAirplaneIcon'} className="w-4 h-4" />
              <span aria-live="polite">{copied ? 'Copied' : 'Invite'}</span>
            </span>
          )}
          aria-label="Copy private room invitation link"
          title="Copy private room invitation link"
          type="primary"
          size="sm"
          tooltip="Copy invite link"
        />
      )}
    </div>
  );
};
