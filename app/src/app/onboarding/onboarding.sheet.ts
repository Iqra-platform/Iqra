import {
  ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector,
  afterNextRender, computed, effect, inject, input, output, signal, viewChild,
} from '@angular/core';
import { SettingsService } from '../core/settings.service';
import { ONBOARDING_COPY } from './onboarding-copy';

const EDGE = 12;
const GAP = 10;

/** A short, nonmodal tour anchored to controls the reader can use immediately. */
@Component({
  selector: 'iqra-onboarding-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      @if (anchor(); as rect) {
        <div class="spotlight" aria-hidden="true" [style.left.px]="rect.left" [style.top.px]="rect.top"
          [style.width.px]="rect.width" [style.height.px]="rect.height"></div>
      }
      <section #card class="card" role="dialog" aria-labelledby="onboarding-title"
        [style.left.px]="position()?.x" [style.top.px]="position()?.y">
        <div data-testid="onboarding-step" [attr.data-step]="index()" aria-live="polite">
          <h3 id="onboarding-title">{{ step().title }}</h3>
          <p>{{ step().body }}</p>
        </div>
        <div class="actions">
          <button type="button" data-testid="onboarding-skip" (click)="finish()">{{ c.skip }}</button>
          <span class="spacer"></span>
          @if (index() > 0) {
            <button type="button" data-testid="onboarding-back" (click)="index.set(index() - 1)">{{ c.back }}</button>
          }
          <button #nextButton class="next" type="button" data-testid="onboarding-next" (click)="next()">
            {{ last() ? c.done : c.next }}
          </button>
        </div>
      </section>
    }
  `,
  styles: `
    .spotlight { position: fixed; z-index: 28; border-radius: 10px; box-shadow: 0 0 0 3px var(--accent); pointer-events: none; }
    .card {
      position: fixed; z-index: 29; width: min(270px, calc(100vw - 24px)); box-sizing: border-box;
      left: 12px; bottom: calc(env(safe-area-inset-bottom, 0px) + 76px);
      height: max-content; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface); color: var(--fg); box-shadow: var(--shadow);
    }
    h3, p { margin: 0; }
    h3 { font-size: 16px; }
    p { margin-top: 4px; line-height: 1.4; font-size: 14px; color: var(--muted); }
    .actions { display: flex; align-items: center; gap: 4px; margin-top: 8px; }
    .spacer { flex: 1; }
    button { min-height: 40px; padding: 0 9px; border: 0; border-radius: var(--radius-control); background: none; color: var(--fg); font: 600 13px var(--ui); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .next { background: var(--accent); color: var(--accent-fg); }
  `,
})
export class OnboardingSheet {
  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly c = ONBOARDING_COPY;
  protected readonly index = signal(0);
  protected readonly step = computed(() => this.c.steps[this.index()]);
  protected readonly last = computed(() => this.index() === this.c.steps.length - 1);
  protected readonly anchor = signal<DOMRect | null>(null);
  protected readonly position = signal<{ x: number; y: number } | null>(null);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly nextButton = viewChild<ElementRef<HTMLButtonElement>>('nextButton');
  private readonly injector = inject(Injector);
  private readonly settings = inject(SettingsService);
  private leaving = false;

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.index.set(0);
      this.leaving = false;
      afterNextRender(() => this.nextButton()?.nativeElement.focus(), { injector: this.injector });
    });
    effect((cleanup) => {
      if (!this.open()) return;
      const id = this.step().id;
      let observer: ResizeObserver | undefined;
      const render = afterNextRender(() => {
        const target = document.querySelector<HTMLElement>(`[data-tour-target="${id}"]`);
        if (id === 'add-pdf') target?.scrollIntoView?.({ block: 'nearest' });
        this.reposition();
        const onLayout = this.updateLayout;
        document.addEventListener('scroll', onLayout, { capture: true, passive: true });
        window.addEventListener('resize', onLayout, { passive: true });
        if (target && typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(onLayout);
          observer.observe(target.closest('.page') ?? target);
        }
      }, { injector: this.injector });
      cleanup(() => {
        render.destroy();
        observer?.disconnect();
        document.removeEventListener('scroll', this.updateLayout, true);
        window.removeEventListener('resize', this.updateLayout);
      });
    });
  }

  private readonly updateLayout = () => this.reposition();

  private reposition(): void {
    const card = this.card()?.nativeElement;
    const rect = document.querySelector<HTMLElement>(`[data-tour-target="${this.step().id}"]`)?.getBoundingClientRect();
    if (!rect?.width || !rect.height || !card || rect.bottom <= 0 || rect.top >= window.innerHeight) {
      this.anchor.set(null);
      this.position.set(null);
      return;
    }
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const x = Math.max(EDGE, Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - EDGE));
    const above = rect.top - height - GAP;
    const below = rect.bottom + GAP;
    const y = above >= EDGE ? above : Math.max(EDGE, Math.min(below, window.innerHeight - height - EDGE));
    this.anchor.set(rect);
    this.position.set({ x, y });
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) void this.finish();
  }

  @HostListener('document:click', ['$event'])
  protected onTargetClick(event: MouseEvent): void {
    if (this.open() && (event.target as Element | null)?.closest?.(`[data-tour-target="${this.step().id}"]`)) void this.finish();
  }

  protected next(): void {
    if (this.last()) void this.finish();
    else this.index.update((i) => i + 1);
  }

  protected async finish(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    try {
      if (!this.settings.settings().introSeen) await this.settings.update({ introSeen: true });
    } catch (error) {
      console.warn('Could not save that the intro was seen', error);
    }
    this.closed.emit();
  }
}
