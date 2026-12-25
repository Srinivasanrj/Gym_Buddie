import { toDay } from '@coachmate/rules';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getRepo } from './db/open';
import type { Repo } from './db/repo';
import type { User } from './db/types';

type App = { repo: Repo; user: User | null; reload: () => Promise<void> };
const Context = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(Context);
  if (!app) throw new Error('useApp needs AppProvider');
  return app;
}
// For screens that are only reachable after onboarding.
export function useUser(): App & { user: User } {
  const app = useApp();
  if (!app.user) throw new Error('This screen needs a profile');
  return { ...app, user: app.user };
}
export const today = () => toDay(new Date());

type Props = { children: (user: User | null) => ReactNode; fallback: (error: string | null) => ReactNode };
export function AppProvider({ children, fallback }: Props) {
  const [app, setApp] = useState<{ repo: Repo; user: User | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getRepo().then(async (repo) => { await repo.ensurePlans(today()); setApp({ repo, user: await repo.getUser() }); })
      .catch((e: unknown) => { console.error(e); setError(e instanceof Error ? e.message : String(e)); });
  }, []);
  const reload = useCallback(async () => {
    const repo = await getRepo();
    setApp({ repo, user: await repo.getUser() });
  }, []);

  if (!app) return fallback(error);
  return <Context.Provider value={{ ...app, reload }}>{children(app.user)}</Context.Provider>;
}
