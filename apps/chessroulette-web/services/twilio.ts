import { Twilio } from 'twilio';
import { serverConfig } from '../config/config.server';
import { IceServerRecord } from '../modules/PeerToPeer/providers/PeerToPeerProvider/type';
import { config } from '../config';

const DEFAULT_ICE_SERVERS = [
  {
    url: 'stun:stun.ideasip.com',
    urls: 'stun:stun.ideasip.com',
    credential: undefined,
    username: undefined,
  },
];

export const twilio = {
  DEFAULT_ICE_SERVERS,
  getIceServers: async (): Promise<IceServerRecord[]> => {
    if (config.ENV === 'local-dev' || !config.CAMERA_ON) {
      return [];
    }
    try {
      const twilioClient = new Twilio(
        serverConfig.twilio.TWILIO_ACCOUNT_SID,
        serverConfig.twilio.TWILIO_AUTH_TOKEN
      );
      const token = await twilioClient.tokens.create();
      return token.iceServers as IceServerRecord[];
    } catch {
      // Return the defaults if no connection or other error
      return DEFAULT_ICE_SERVERS;
    }
  },
};
