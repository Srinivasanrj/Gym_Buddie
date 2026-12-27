import { aiModel } from './agent.ts';
import { captionModel, planModel, sarvam } from './ai.ts';
import { SARVAM } from './config.ts';
import { extras } from './extras.ts';
import { reelVoice } from './reelvoice.ts';
import { coachServer } from './server.ts';
import { sessionMaker } from './session.ts';
import { fileLog } from './usage.ts';
import { listen, speaker } from './voice.ts';

// The key is read from SARVAM_API_KEY and never leaves this server.
const env = process.env, key = env.SARVAM_API_KEY?.trim(), port = Number(env.PORT) || 8787, host = env.HOST || '127.0.0.1';
const origins = (env.ORIGINS || 'http://localhost:8090,http://localhost:8091,http://localhost:8081').split(',').map((o) => o.trim());
const ai = key ? sarvam(key) : null, reel = key ? reelVoice(key) : undefined;
coachServer(key && ai ? { coach: aiModel(ai(SARVAM.models.chat), sessionMaker(ai(SARVAM.models.session))), planner: planModel(ai(SARVAM.models.plan)), voice: speaker(key, { translate: reel?.translate }), extras: extras(key), reel, writer: captionModel(ai(SARVAM.models.caption)), listen: (app, spend) => listen(app, key, spend) } : {},
  { origins, perPerson: Number(env.PER_PERSON) || 20, perDay: Number(env.PER_DAY) || 500, ipHeader: env.IP_HEADER?.toLowerCase(), log: fileLog() })
  .listen(port, host, () => console.log(`Coach server on http://${host}:${port}${key ? '' : '. SARVAM_API_KEY is not set, so the coach uses saved phrases.'}`));
