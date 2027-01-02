import type { AuthApi } from '../../auth/auth.service';
import { appLanguage } from '../../core/app-language';
import type { DriveAdapter } from '../../sync/drive-adapter';
import { BOOK_MIME_TYPES } from '../book-format';

interface PickerDocument {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  resourceKey?: string;
}
interface DocsView {
  setIncludeFolders(include: boolean): DocsView;
  setMode(mode: string): DocsView;
  setMimeTypes(types: string): DocsView;
}
interface PickerBuilder {
  addView(view: DocsView): PickerBuilder;
  enableFeature?(feature: string): PickerBuilder;
  setAppId(projectNumber: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setLocale(locale: string): PickerBuilder;
  setSelectableMimeTypes(types: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setCallback(callback: (response: { action: string; docs?: PickerDocument[] }) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void; dispose(): void };
}
type PickerApi = {
  DocsView: new () => DocsView;
  DocsViewMode: { LIST: string };
  Feature?: { MULTISELECT_ENABLED: string };
  PickerBuilder: new () => PickerBuilder;
};
type GoogleWindow = Window & {
  gapi?: { load(name: string, options: { callback(): void; onerror(): void; timeout: number; ontimeout(): void }): void };
  google?: { picker?: PickerApi };
};

let pickerApi: Promise<PickerApi> | undefined;

function loadPicker(): Promise<PickerApi> {
  return pickerApi ??= new Promise<PickerApi>((resolve, reject) => {
    const google = window as GoogleWindow;
    const fail = () => reject(new Error('Google Picker is unavailable'));
    const load = () => {
      if (!google.gapi) return fail();
      google.gapi.load('picker', {
        callback: () => google.google?.picker ? resolve(google.google.picker) : fail(),
        onerror: fail,
        timeout: 15_000,
        ontimeout: fail,
      });
    };
    if (google.gapi) return load();
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => { script.remove(); fail(); }, 15_000);
    script.src = 'https://apis.google.com/js/api.js';
    script.onload = () => { clearTimeout(timeout); load(); };
    script.onerror = () => { clearTimeout(timeout); script.remove(); fail(); };
    document.head.append(script);
  }).catch((error: unknown) => {
    pickerApi = undefined;
    throw error;
  });
}

export async function drivePickerKey(): Promise<string> {
  try {
    const response = await fetch(new URL('drive-picker.json', document.baseURI));
    if (!response.ok) return '';
    const config: { apiKey?: unknown } = await response.json();
    return typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
  } catch {
    return '';
  }
}

export interface DriveMultiImportResult {
  files: File[];
  failed: string[];
  cancelled: boolean;
}

export async function importManyFromGoogleDrive(
  apiKey: string,
  projectNumber: string,
  auth: AuthApi,
  drive: DriveAdapter,
  opts: {
    signal?: AbortSignal;
    onProgress?: (info: { current: number; total: number; fileName: string }) => void;
  } = {},
): Promise<DriveMultiImportResult> {
  // Reconnect starts from the import button's user gesture when a new token is needed.
  if (!auth.token()) await auth.reconnect();
  const token = auth.token();
  if (!token) throw new Error('Google Drive is disconnected');
  const picker = await loadPicker();
  const picked = await new Promise<PickerDocument[]>((resolve, reject) => {
    const builder = new picker.PickerBuilder()
      .addView(new picker.DocsView().setMode(picker.DocsViewMode.LIST).setIncludeFolders(true).setMimeTypes(BOOK_MIME_TYPES))
      .setAppId(projectNumber)
      .setDeveloperKey(apiKey)
      .setLocale(appLanguage)
      .setSelectableMimeTypes(BOOK_MIME_TYPES)
      .setOAuthToken(token);
    if (picker.Feature?.MULTISELECT_ENABLED && builder.enableFeature) {
      builder.enableFeature(picker.Feature.MULTISELECT_ENABLED);
    }
    const dialog = builder
      .setCallback(({ action, docs }) => {
        if (action === 'loaded') return;
        if (action === 'picked') resolve(docs ?? []);
        else if (action === 'cancel') resolve([]);
        else if (action === 'error') reject(new Error('Google Picker failed'));
        else return;
        dialog.dispose();
      })
      .build();
    dialog.setVisible(true);
  });
  if (picked.length === 0) return { files: [], failed: [], cancelled: false };

  const files: File[] = [];
  const failed: string[] = [];
  let cancelled = false;
  for (let i = 0; i < picked.length; i++) {
    if (opts.signal?.aborted) {
      cancelled = true;
      break;
    }
    const doc = picked[i];
    opts.onProgress?.({ current: i + 1, total: picked.length, fileName: doc.name });
    try {
      const blob = await drive.downloadBlob(doc.id, undefined, opts.signal, doc.sizeBytes, doc.resourceKey);
      files.push(new File([blob], doc.name, { type: doc.mimeType ?? blob.type }));
    } catch (error) {
      if (opts.signal?.aborted || (error as { name?: string })?.name === 'AbortError') {
        cancelled = true;
        break;
      }
      failed.push(doc.name);
    }
  }
  return { files, failed, cancelled };
}

export async function importFromGoogleDrive(
  apiKey: string, projectNumber: string, auth: AuthApi, drive: DriveAdapter,
): Promise<File | undefined> {
  const result = await importManyFromGoogleDrive(apiKey, projectNumber, auth, drive);
  return result.files[0];
}
