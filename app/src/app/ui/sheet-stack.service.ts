import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class SheetStack {
  private readonly sheets = signal<readonly (() => void)[]>([]);

  add(close: () => void): () => void {
    this.sheets.update((sheets) => [...sheets, close]);
    return () => this.sheets.update((sheets) => sheets.filter((sheet) => sheet !== close));
  }

  indexOf(close: () => void): number {
    return this.sheets().indexOf(close);
  }

  isTop(close: () => void): boolean {
    return this.sheets().at(-1) === close;
  }

  closeTop(): boolean {
    const close = this.sheets().at(-1);
    close?.();
    return !!close;
  }
}
