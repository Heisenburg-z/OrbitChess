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

  const roomActions = (
    <nav className="orbit-match-actions" aria-label="Room actions">
      {quickMatch && (
        <button
          type="button"
          onClick={() => router.push('/room/find?userId=' + encodeURIComponent(generateGuestUserId()))}
          className="orbit-video__button orbit-match-actions__next"
        >
          Leave &amp; find next opponent
        </button>
      )}
      <button
        type="button"
        onClick={() => router.push('/')}
        className="orbit-video__button"
      >
        {match ? 'Leave match' : 'Leave room'}
      </button>
    </nav>
  );

  const videoStage = canVideo && roomId ? (
    <LocalVideoPanel key={roomId + ':' + userId} roomId={roomId} userId={userId} />
  ) : (
    <section className="orbit-video" aria-label="Camera views">
      <div className="orbit-video__header">
        <h2>Private video</h2>
        <p>{match ? 'Devices off' : 'Waiting for opponent'}</p>
      </div>
      <div className="orbit-video__tiles">
        <div className="orbit-video__placeholder" data-orbit-video-tile="opponent">
          <span className="orbit-video__tile-label">Opponent</span>
          <span>{match ? 'Camera off' : 'Waiting to join'}</span>
        </div>
        <div className="orbit-video__placeholder" data-orbit-video-tile="self">
          <span className="orbit-video__tile-label">You</span>
          <span>Camera off</span>
        </div>
      </div>
      <p className="orbit-video__consent">
        {match ? 'Camera and microphone are off.' : 'Video is optional after an opponent joins.'}
      </p>
    </section>
  );

  const compactTop = (
    <div className="orbit-match-top">
      {videoStage}
      {roomActions}
    </div>
  );

  if (!match) {
    return (
      <ResizableDesktopLayout
        compactLayout
        compactTopComponent={compactTop}
        mainComponent={({ boardSize, compact }) => (
          <FreeboardContainer
            sizePx={boardSize}
            {...boardProps}
            rightSideComponent={compact ? null : boardProps.rightSideComponent}
            rightSideSizePx={compact ? 0 : boardProps.rightSideSizePx}
          />
        )}
        rightSideSize={boardProps.rightSideSizePx}
        rightComponent={({ compact }) => (
          <div className="orbit-match-sidebar flex flex-col flex-1 min-h-0 gap-3 overflow-y-auto">
            {!compact && <>{roomActions}{videoStage}</>}
            <div className="orbit-match-notation bg-slate-700 p-3 flex flex-col gap-2 flex-1 min-h-[8rem] rounded-lg overflow-y-auto">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Moves</h2>
              <GameNotationWidget />
            </div>
          </div>
        )}
      />
    );
  }

  return (
    <MatchProvider match={match} userId={userId} dispatch={dispatch}>
      <ResizableDesktopLayout
        compactLayout
        compactTopComponent={compactTop}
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
            rightSideSizePx={compact ? 0 : boardProps.rightSideSizePx}
          />
        )}
        rightSideSize={boardProps.rightSideSizePx}
        rightComponent={({ compact }) => (
          <div className="orbit-match-sidebar flex flex-col flex-1 min-h-0 gap-3 overflow-y-auto">
            {!compact && <>{roomActions}{videoStage}</>}
            <MatchStateDisplayContainer />
            <div className="orbit-match-notation bg-slate-700 p-3 flex flex-col gap-2 flex-1 min-h-[8rem] rounded-lg overflow-y-auto">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Moves</h2>
              <GameNotationWidget />
              <PlayControlsContainer />
            </div>
          </div>
        )}
      />
    </MatchProvider>
  );
};
