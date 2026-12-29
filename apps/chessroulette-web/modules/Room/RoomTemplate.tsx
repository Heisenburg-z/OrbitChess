import Header from '../../components/Header/Header';
import { RoomSideMenu } from './components/RoomSideMenu';
import { OnboardingWidget } from '../Onboarding';
import { ActivityState } from './activities/movex';
import { type CustomSession } from '@app/services/Auth';

type Props = React.PropsWithChildren & {
  activity: ActivityState['activityType'];
  roomId?: string;
  contentClassname?: string;
  themeName?: string;
  session?: CustomSession;
};

export const RoomTemplate = (props: Props) => (
  <div className="orbit-room flex flex-col md:flex-row h-screen h-[100dvh] w-screen">
    <div className="flex flex-col flex-1 min-w-0 min-h-0">
      <Header themeName={props.themeName} showConnectionStatus />
      <div
        className={`
           ml-[max(env(safe-area-inset-left),0.75rem)] md:ml-[max(env(safe-area-inset-left),1.5rem)]
           mr-[max(env(safe-area-inset-right),0.75rem)] md:mr-[max(env(safe-area-inset-right),1.5rem)]
           mb-2 md:mb-[max(env(safe-area-inset-right),2rem)]
           mt-2
           flex-1 relative overflow-hidden ${props.contentClassname}`}
      >
        <div className="absolute inset-0">{props.children}</div>
      </div>
    </div>
    <menu className="orbit-room__menu flex-0 flex flex-row items-center md:items-stretch md:flex-col px-2 py-1 md:p-2">
      {props.session?.user && <OnboardingWidget session={props.session} />}
      <div className="hidden md:block pb-3 border-b border-slate-600 mb-4" />
      {props.roomId && (
        <RoomSideMenu roomId={props.roomId} activity={props.activity} />
      )}
    </menu>
  </div>
);
