// Social sites do not let another website show them, so a browser opens a new tab. A page may not close that tab.
export const closesItself = false;
export const openOutside = (url: string) => { window.open(url, '_blank', 'noopener'); };
export const SocialView = (_: { url: string }) => null;
