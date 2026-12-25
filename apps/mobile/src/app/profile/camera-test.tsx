import { Redirect } from 'expo-router';
import { CAN_TEST, CameraTestScreen } from '../../features/CameraTestScreen';

// Only in development and test builds. It is a measuring tool, not a part of the app.
export default function CameraTestRoute() {
  return CAN_TEST ? <CameraTestScreen /> : <Redirect href="/" />;
}
