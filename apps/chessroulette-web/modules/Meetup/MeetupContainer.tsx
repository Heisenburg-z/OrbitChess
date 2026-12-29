import { DispatchOf, DistributivePick } from '@xmatter/util-kit';
import { GameNotationWidget } from '@app/modules/Game/widgets';
import { UserId } from '@app/modules/User';
import { ResizableDesktopLayout } from '@app/templates/ResizableDesktopLayout';
import { LocalVideoPanel } from '@app/modules/LocalVideo/LocalVideoPanel';
import { useRoomDetails } from '../Room/hooks/useRoomDetails';
import {
  PlayContainer,
  PlayerContainerProps,
} from '@app/modules/Match/Play/PlayContainer';
import { MatchState } from '@app/modules/Match/movex';
import { MatchProvider } from '@app/modules/Match/providers';
import {
  MatchStateDialogContainer,
  MatchStateDisplayContainer,
} from '@app/modules/Match/containers';
import { PlayControlsContainer } from '@app/modules/Match/Play/containers';
import { FreeboardContainer } from '@app/components/Boards';
import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { generateGuestUserId } from '@app/util';
import { useMeetupActivitySettings } from '../Room/activities/Meetup/useMeetupActivitySettings';
import { MeetupActions } from './movex';

type Props = DistributivePick<
  PlayerContainerProps,
  'rightSideClassName' | 'rightSideComponent' | 'rightSideSizePx'
> & {
  rightSideSizePx: NonNullable<PlayerContainerProps['rightSideSizePx']>; // re-enforcing this
  match: MatchState;
  userId: UserId;
  dispatch: DispatchOf<MeetupActions>;
  inviteLink?: string;
};

export const MeetupContainer = ({
  match,
  userId,
  inviteLink,
  dispatch,
  ...boardProps
}: Props) => {
  const meetupSettings = useMeetupActivitySettings();
  const params = useSearchParams();
  const router = useRouter();
  const roomId = useRoomDetails()?.roomId;
  const localVideo = process.env.NEXT_PUBLIC_ENV === 'local-dev' &&
    process.env.NEXT_PUBLIC_LOCAL_VIDEO === 'true' &&
    process.env.NEXT_PUBLIC_CAMERA_ON !== 'true';
  const canVideo = Boolean(localVideo && roomId && match &&
    [match.challenger.id, match.challengee.id].includes(userId));
  const quickMatch = process.env.NEXT_PUBLIC_ENV === 'local-dev' && params.get('quick') === '1';
  useEffect(() => {
    dispatch({
      type: 'meetup:join',
      payload: {
        userId,
        isStar: meetupSettings.isStar,
      },
    });
  }, [userId, meetupSettings.isStar]);

  const nextOpponent = quickMatch && (
    <button
      type="button"
      onClick={() => router.push('/room/find?userId=' + encodeURIComponent(generateGuestUserId()))}
      className="rounded-lg border border-slate-500 px-4 py-3 text-center font-medium text-white hover:bg-slate-700"
    >
      Leave &amp; find next opponent
    </button>
  );

  if (!match) {
    return (
      <ResizableDesktopLayout
        compactLayout
        mainComponent={({ boardSize, compact }) => (
          <FreeboardContainer sizePx={boardSize} {...boardProps} rightSideComponent={compact ? null : boardProps.rightSideComponent} />
        )}
        rightSideSize={boardProps.rightSideSizePx}
        rightComponent={
          <div className="flex flex-col flex-1 min-h-0 gap-4 overflow-y-auto">
            {nextOpponent}
            <div className="shrink-0 overflow-hidden rounded-lg shadow-2xl">
              <p className="bg-slate-800 p-3 text-sm text-slate-300">Video is optional after an opponent joins.</p>
            </div>
            <div className="bg-slate-700 p-3 flex flex-col gap-2 flex-1 min-h-[8rem] rounded-lg shadow-2xl overflow-y-auto">
              <GameNotationWidget />
            </div>
          </div>
        }
      />
    );
  }

  return (
    <MatchProvider match={match} userId={userId} dispatch={dispatch}>
      <ResizableDesktopLayout
        compactLayout
        mainComponent={({ boardSize, compact }) => (
          <PlayContainer
            // This resets the PlayContainer on each new game
            key={match.endedGames.length}
            sizePx={boardSize}
            overlayComponent={
              <MatchStateDialogContainer inviteLink={inviteLink} />
            }
            {...boardProps}
            rightSideComponent={compact ? null : boardProps.rightSideComponent}
          />
        )}
        rightSideSize={boardProps.rightSideSizePx}
        rightComponent={
          <div className="flex flex-col flex-1 min-h-0 gap-4 overflow-y-auto">
            {nextOpponent}
            <div className="shrink-0 overflow-hidden rounded-lg shadow-2xl">
              {canVideo && roomId ? <LocalVideoPanel key={roomId + ':' + userId} roomId={roomId} userId={userId} /> :
                <p className="bg-slate-800 p-3 text-sm text-slate-300">Camera and microphone are off.</p>}
            </div>
            <MatchStateDisplayContainer />
            <div className="bg-slate-700 p-3 flex flex-col gap-2 flex-1 min-h-[8rem] rounded-lg shadow-2xl overflow-y-auto">
              <GameNotationWidget />
              <PlayControlsContainer />
            </div>
          </div>
        }
      />
    </MatchProvider>
  );
};
