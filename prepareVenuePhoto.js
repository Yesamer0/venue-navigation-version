import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { decodePhoto } from './momentApi';

// Re-encode camera and library images, including iPhone HEIC, before Storage upload.
export async function prepareVenuePhoto(asset) {
  const actions = Math.max(asset.width || 0, asset.height || 0) > 2400
    ? [{ resize: asset.width >= asset.height ? { width: 2400 } : { height: 2400 } }]
    : [];
  const prepared = await manipulateAsync(asset.uri, actions, {
    format: SaveFormat.JPEG, compress: 0.82, base64: true,
  });
  decodePhoto(prepared.base64);
  return prepared;
}
