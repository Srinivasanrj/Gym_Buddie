// A browser cannot remind anyone once the page is closed, so the web version does not offer it.
export const canRemind = false;
export const askPermission = async (): Promise<boolean> => false;
export const schedule = async (_at: number[], _title: string, _body: string): Promise<void> => {};
export const onReminderTap = (_open: () => void) => () => {};
