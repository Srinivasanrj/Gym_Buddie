import { staysInside } from '@coachmate/rules';
import { WebView } from 'react-native-webview';

// The social app's own website, inside this app. That is why it can really be closed when the time is up.
export const closesItself = true;
export const openOutside = (_url: string) => {};
export const SocialView = ({ url }: { url: string }) => (
  <WebView source={{ uri: url }} style={{ flex: 1 }} originWhitelist={['*']} onShouldStartLoadWithRequest={(r) => staysInside(r.url)} setSupportMultipleWindows={false} allowsInlineMediaPlayback />
);
