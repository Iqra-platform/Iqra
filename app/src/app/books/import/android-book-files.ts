import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface AndroidBookFile {
  uri: string;
  name: string;
  mimeType?: string;
}

export const androidBookFiles = registerPlugin<{
  addListener(event: 'bookOpened', listener: () => void): Promise<PluginListenerHandle>;
  takeOpened(): Promise<{ file?: AndroidBookFile }>;
  /** `localOnly` hides cloud sources such as Google Drive. */
  pick(options?: { localOnly?: boolean }): Promise<{ files: AndroidBookFile[] }>;
}>('IqraBookFiles');

export async function readAndroidBook(file: AndroidBookFile): Promise<File> {
  const response = await fetch(Capacitor.convertFileSrc(file.uri), { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not read the selected document');
  const blob = await response.blob();
  return new File([blob], file.name, { type: file.mimeType ?? blob.type });
}
