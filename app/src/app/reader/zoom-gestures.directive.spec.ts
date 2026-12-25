import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ZoomGesturesDirective, type ZoomCommit, type ZoomPreview } from './zoom-gestures.directive';

@Component({
  imports: [ZoomGesturesDirective],
  template: `<div
    iqraZoomGestures
    [zoom]="zoom()"
    [view]="view()"
    [lastCustomZoom]="last()"
    [suspended]="suspended()"
    (zoomPreview)="previews.push($event)"
    (zoomCommit)="commits.push($event)"
    (zoomChange)="zooms.push($event)"
  ><input /></div>`,
})
class HostComponent {
  zoom = signal(1);
  view = signal<'page' | 'reflow'>('page');
  last = signal(1);
  suspended = signal(false);
  previews: (ZoomPreview | null)[] = [];
  commits: ZoomCommit[] = [];
  zooms: number[] = [];
}

function ptr(type: string, id: number, x: number, y = 0): Event {
  const init = { clientX: x, clientY: y, pointerId: id, bubbles: true, cancelable: true };
  const e = typeof PointerEvent !== 'undefined' ? new PointerEvent(type, { ...init, pointerType: 'touch' }) : new MouseEvent(type, init);
  if (!('pointerId' in e) || (e as PointerEvent).pointerId !== id) Object.defineProperty(e, 'pointerId', { value: id });
  if ((e as PointerEvent).pointerType !== 'touch') Object.defineProperty(e, 'pointerType', { value: 'touch' });
  return e;
}

const frame = () => new Promise((r) => setTimeout(r, 40));

describe('ZoomGesturesDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let box: HTMLElement;
  let now = 0;

  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    box = (fixture.nativeElement as HTMLElement).querySelector('div') as HTMLElement;
  });
  afterEach(() => vi.restoreAllMocks());

  it('two-finger pinch previews mid-gesture without committing zoomChange until pointerup', async () => {
    box.dispatchEvent(ptr('pointerdown', 1, 100, 50));
    box.dispatchEvent(ptr('pointerdown', 2, 200, 50));
    box.dispatchEvent(ptr('pointermove', 2, 300, 50));
    await frame();
    expect(host.zooms).toEqual([]);
    const lastPreview = host.previews.at(-1);
    expect(lastPreview).toMatchObject({ zoom: 2, scale: 2, startX: 150, startY: 50, clientX: 200, clientY: 50 });

    box.dispatchEvent(ptr('pointerup', 2, 300, 50));
    expect(host.previews.at(-1)).toBeNull();
    expect(host.commits).toEqual([{ zoom: 2, startX: 150, startY: 50, clientX: 200, clientY: 50 }]);
    expect(host.zooms).toEqual([2]);
  });

  it('a pinch does nothing while a drawing tool is active', async () => {
    host.suspended.set(true);
    fixture.detectChanges();
    box.dispatchEvent(ptr('pointerdown', 1, 100));
    box.dispatchEvent(ptr('pointerdown', 2, 200));
    box.dispatchEvent(ptr('pointermove', 2, 300));
    await frame();
    expect(host.previews).toEqual([]);
    expect(host.zooms).toEqual([]);
  });

  it('ctrl+wheel previews immediately, prevents default, and commits after settling', async () => {
    const e = new WheelEvent('wheel', { deltaY: -100, clientX: 120, clientY: 200, ctrlKey: true, bubbles: true, cancelable: true });
    box.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    await frame();
    expect(host.previews.at(-1)?.zoom).toBeCloseTo(Math.exp(0.25), 2);
    expect(host.zooms).toEqual([]);

    await new Promise((r) => setTimeout(r, 170));
    expect(host.previews.at(-1)).toBeNull();
    expect(host.zooms).toHaveLength(1);
    expect(host.zooms[0]).toBeCloseTo(Math.exp(0.25), 2);
    expect(host.commits[0]).toMatchObject({ startX: 120, startY: 200, clientX: 120, clientY: 200 });
  });

  it('ctrl+wheel preserves initial startX/startY when cursor moves mid-gesture', async () => {
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -50, clientX: 80, clientY: 120, ctrlKey: true, bubbles: true, cancelable: true }));
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -50, clientX: 160, clientY: 220, ctrlKey: true, bubbles: true, cancelable: true }));
    await frame();
    expect(host.previews.at(-1)).toMatchObject({ startX: 80, startY: 120, clientX: 160, clientY: 220 });

    await new Promise((r) => setTimeout(r, 170));
    expect(host.commits).toHaveLength(1);
    expect(host.commits[0]).toMatchObject({ startX: 80, startY: 120, clientX: 160, clientY: 220 });
  });

  it('plain wheel is left alone', () => {
    const e = new WheelEvent('wheel', { deltaY: -10, bubbles: true, cancelable: true });
    box.dispatchEvent(e);
    expect(host.zooms).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
  });

  function tap(x: number, at: number) {
    now = at;
    box.dispatchEvent(ptr('pointerdown', 1, x, 50));
    box.dispatchEvent(ptr('pointerup', 1, x, 50));
  }

  it('double tap at zoom 1.5 (last custom 1.5) fits to width', () => {
    host.zoom.set(1.5);
    host.last.set(1.5);
    fixture.detectChanges();
    tap(100, 1000);
    tap(105, 1200);
    expect(host.zooms).toEqual([1]);
  });

  it('double tap at zoom 1 zooms to 1.5 (last custom) with focal point', () => {
    host.last.set(1.5);
    fixture.detectChanges();
    tap(100, 1000);
    tap(105, 1200);
    expect(host.zooms).toEqual([1.5]);
    expect(host.commits).toEqual([{ zoom: 1.5, startX: 105, startY: 50, clientX: 105, clientY: 50 }]);
  });

  it('two slow taps are not a double tap', () => {
    tap(100, 1000);
    tap(100, 1500);
    expect(host.zooms).toEqual([]);
  });

  it('Ctrl+= / Ctrl+- / Ctrl+0 zoom from the keyboard', () => {
    const key = (k: string, target: Element = document.body) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true }));
    key('=');
    expect(host.zooms).toEqual([1.25]);
    key('-');
    expect(host.zooms).toEqual([1.25, 0.75]);
    key('0');
    expect(host.zooms).toEqual([1.25, 0.75, 1]);
  });

  it('ignores zoom keys typed in an input', () => {
    const input = box.querySelector('input') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '=', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(host.zooms).toEqual([]);
  });
});
