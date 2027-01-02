import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AuthApi } from '../../auth/auth.service';
import { isGuestMode } from '../../auth/guest-mode';
import { isNativeApp } from '../../core/platform';
import { translate } from '../../core/app-language';
import { ToastService } from '../../ui/toast.service';
import { ImportService } from './import.service';

type FileLaunch = { files: readonly FileSystemFileHandle[] };
type LaunchQueue = { setConsumer(consume: (launch: FileLaunch) => void): void };

/** Receives OS file launches before routing finishes, then opens them once the library is available. */
@Injectable({ providedIn: 'root' })
export class OpenFromDevice {
  private readonly auth = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly importer = inject(ImportService);
  private readonly toast = inject(ToastService);
  private readonly pending = signal<(() => Promise<void>)[]>([]);
  private opening = false;

  constructor() {
    effect(() => {
      const route = this.router.lastSuccessfulNavigation()?.finalUrl?.toString();
      if (!route || route.startsWith('/welcome') || (this.auth.state() === 'signed-out' && !isGuestMode())) return;
      if (this.pending().length) untracked(() => void this.openPending());
    });

    if (isNativeApp()) {
      void import('./android-book-files').then(async ({ androidBookFiles, readAndroidBook }) => {
        const receive = () => this.enqueue(async () => {
          for (;;) {
            const { file } = await androidBookFiles.takeOpened();
            if (!file) break;
            await this.openFile(() => readAndroidBook(file));
          }
        });
        await androidBookFiles.addListener('bookOpened', receive);
        receive();
      }).catch(() => this.reportFailure());
    } else {
      const launchQueue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
      launchQueue?.setConsumer(({ files }) => {
        if (files.length) this.enqueue(async () => {
          for (const file of files) await this.openFile(() => file.getFile());
        });
      });
    }
  }

  private enqueue(open: () => Promise<void>): void {
    this.pending.update((pending) => [...pending, open]);
  }

  private async openPending(): Promise<void> {
    if (this.opening) return;
    this.opening = true;
    try {
      while (this.auth.state() !== 'signed-out' || isGuestMode()) {
        const [open, ...remaining] = this.pending();
        if (!open) break;
        this.pending.set(remaining);
        try {
          await open();
        } catch {
          this.reportFailure();
        }
      }
    } finally {
      this.opening = false;
    }
  }

  private async openFile(read: () => Promise<File>): Promise<void> {
    try {
      const file = await read();
      if (this.auth.state() === 'signed-out' && !isGuestMode()) return;
      const id = await this.importer.importForReading(file);
      if (id && (this.auth.state() !== 'signed-out' || isGuestMode())) await this.router.navigate(['/read', id]);
    } catch {
      this.reportFailure();
    }
  }

  private reportFailure(): void {
    this.toast.show(translate('Couldn’t open the selected file.', 'تعذّر فتح الملف المحدد.'));
  }
}
