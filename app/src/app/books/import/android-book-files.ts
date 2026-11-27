import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface AndroidBookFile {
  uri: string;
  name: string;
}

export const androidBookFiles = registerPlugin<{
  addListener(event: 'bookOpened', listener: () => void): Promise<PluginListenerHandle>;
  takeOpened(): Promise<{ file?: AndroidBookFile }>;
  pick(): Promise<{ files: AndroidBookFile[] }>;
}>('IqraBookFiles');

export async function readAndroidBook(file: AndroidBookFile): Promise<File> {
  const response = await fetch(Capacitor.convertFileSrc(file.uri), { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not read the selected document');
  return new File([await response.blob()], file.name, { type: 'application/pdf' });
}
