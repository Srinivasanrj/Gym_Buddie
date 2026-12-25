import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { removeTemp } from './files';

// Returns a small JPEG as text, so it lives inside the app's own database and nowhere else.
export async function getPhoto(from: 'camera' | 'library'): Promise<string | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('The camera is not allowed. You can allow it in your phone settings, or choose a photo instead.');
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const picked = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  if (picked.canceled) return null;
  const { uri, height } = picked.assets[0], work = ImageManipulator.manipulate(uri);
  if (height > 1280) work.resize({ height: 1280 });
  const small = await (await work.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  removeTemp(small.uri); removeTemp(uri); // copies made by the picker; the original in the gallery is not touched
  if (!small.base64) throw new Error('That photo could not be read. Try another one.');
  return `data:image/jpeg;base64,${small.base64.replace(/^data:[^,]*,/, '')}`;
}
