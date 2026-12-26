import Constants from 'expo-constants';

// The address of the coach server. It is not a secret: the AI key stays on the server.
// During development it is the computer that runs the app's dev server.
const devHost = __DEV__ ? (Constants.expoConfig?.hostUri ?? 'localhost').split(':')[0] : null;
export const COACH_URL: string | null = process.env.EXPO_PUBLIC_COACH_URL || (devHost ? `http://${devHost}:8787` : null);

// Asks the coach server for something, and gives up after a while. A workout never waits for this.
type Wait = { workout?: string | null; seconds: number };
export const askServer = <T,>(path: '/plan' | '/summary' | '/speak' | '/steps', body: object, wait: Wait) => post<T>(path, JSON.stringify(body), 'application/json', wait);
export const sendFile = <T,>(path: '/note' | '/import', file: Uint8Array<ArrayBuffer>, type: string, wait: Wait) => post<T>(path, file, type, wait);
async function post<T>(path: string, body: BodyInit, type: string, { workout, seconds }: Wait): Promise<T> {
  if (!COACH_URL) throw new Error('There is no coach server.');
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), seconds * 1000);
  try {
    const res = await fetch(`${COACH_URL}${path}`, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': type, ...(workout && { 'X-Workout': workout }) }, body });
    if (!res.ok) throw new Error(`The coach server answered ${res.status}.`);
    return await res.json() as T;
  } finally { clearTimeout(timer); }
}
