import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { translate } from '../core/app-language';
import { IconComponent } from '../ui/icon.component';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';
import { COPY } from '../ui/copy';

export interface ShareableQuote {
  quote: string;
  note: string;
  bookTitle: string;
  author: string;
  where: string;
  accent?: string;
}

type CardTone = 'paper' | 'warm' | 'night';

interface TonePalette {
  bg: string;
  bgEnd: string;
  fg: string;
  muted: string;
  accent: string;
  border: string;
  noteBg: string;
}

const TONES: Record<CardTone, TonePalette> = {
  paper: {
    bg: '#FCF9F2',
    bgEnd: '#F2EADE',
    fg: '#241F18',
    muted: '#6E6458',
    accent: '#2F654F',
    border: 'rgba(36, 31, 24, 0.12)',
    noteBg: 'rgba(47, 101, 79, 0.08)',
  },
  warm: {
    bg: '#F4E8D2',
    bgEnd: '#E9D7B7',
    fg: '#342619',
    muted: '#745D44',
    accent: '#A55A2A',
    border: 'rgba(52, 38, 25, 0.14)',
    noteBg: 'rgba(165, 90, 42, 0.10)',
  },
  night: {
    bg: '#1A1815',
    bgEnd: '#24201B',
    fg: '#EDE5D7',
    muted: '#A89F90',
    accent: '#82B99A',
    border: 'rgba(237, 229, 215, 0.13)',
    noteBg: 'rgba(130, 185, 154, 0.13)',
  },
};

function firstStrongDir(text: string): 'rtl' | 'ltr' {
  const m = /[A-Za-z\u00C0-\u024F\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.exec(text);
  if (!m) return 'ltr';
  return /[A-Za-z\u00C0-\u024F]/.test(m[0]) ? 'ltr' : 'rtl';
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const paragraphs = text.split(/\r?\n/).map((p) => p.trim()).filter(Boolean);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length >= maxLines) break;
    if (current) lines.push(current);
    if (lines.length >= maxLines) break;
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
  if (lines.length === maxLines && text.length > lines.join(' ').length + 4) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,،؛:…\s]+$/, '')}…`;
  }
  return lines;
}

/**
 * Unified Share sheet for highlights, notes, and summaries.
 * Houses Copy Text alongside exporting or sharing a branded offline Iqra Quote Card PNG.
 */
@Component({
  selector: 'iqra-quote-share-sheet',
  imports: [SheetComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <f-sheet [open]="item() !== null" [title]="title" (closed)="closed.emit()">
      @if (item(); as q) {
        <div class="share-wrap" data-testid="quote-share-sheet">
          <div class="tone-row" role="radiogroup" [attr.aria-label]="toneLabel">
            @for (t of toneList; track t.id) {
              <button
                type="button"
                role="radio"
                class="tone-chip"
                [attr.aria-checked]="tone() === t.id"
                [attr.data-tone]="t.id"
                (click)="tone.set(t.id)"
              >
                <span class="tone-dot" aria-hidden="true"></span>
                <span>{{ t.label }}</span>
              </button>
            }
          </div>

          <figure
            class="quote-card"
            [attr.data-tone]="tone()"
            [attr.dir]="contentDir()"
            data-testid="quote-card-preview"
          >
            <span class="quote-mark" aria-hidden="true">“</span>
            @if (q.quote) {
              <blockquote class="card-quote" [attr.dir]="dirOf(q.quote)">{{ q.quote }}</blockquote>
            }
            @if (q.note) {
              <p class="card-note" [class.primary]="!q.quote" [attr.dir]="dirOf(q.note)">{{ q.note }}</p>
            }
            <figcaption class="card-foot">
              <div class="card-src">
                <strong dir="auto">{{ q.bookTitle }}</strong>
                <span>
                  @if (q.author) { <bdi>{{ q.author }}</bdi> }
                  @if (q.author && q.where) { · }
                  @if (q.where) { <bdi>{{ q.where }}</bdi> }
                </span>
              </div>
              <span class="brand" aria-hidden="true">اقرأ</span>
            </figcaption>
          </figure>

          <div class="share-actions">
            <button type="button" class="share-btn primary" data-testid="share-export-image" [disabled]="busy()" (click)="exportImage(q)">
              <f-icon [name]="busy() ? 'download' : 'share'" [size]="18" />
              <span>{{ canNativeShare ? shareImageLabel : saveImageLabel }}</span>
            </button>
            <button type="button" class="share-btn" data-testid="share-copy-text" (click)="copyText(q)">
              <span class="swap-ico" [class.swapping]="swapping()"><f-icon [name]="copied() ? 'check' : 'copy'" [size]="18" /></span>
              <span>{{ copied() ? copiedLabel : copyTextLabel }}</span>
            </button>
          </div>
        </div>
      }
    </f-sheet>
  `,
  styles: `
    .share-wrap { display: grid; gap: 14px; }
    .tone-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .tone-chip {
      display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 12px;
      border: 1px solid var(--line); border-radius: 999px; background: var(--surface);
      color: var(--fg); font: 600 13px var(--ui); cursor: pointer;
      transition: border-color 160ms var(--ease-out), background-color 160ms var(--ease-out);
    }
    .tone-chip[aria-checked='true'] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
    .tone-dot { width: 13px; height: 13px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, .18); }
    .tone-chip[data-tone='paper'] .tone-dot { background: #FCF9F2; }
    .tone-chip[data-tone='warm'] .tone-dot { background: #EEDBB9; }
    .tone-chip[data-tone='night'] .tone-dot { background: #1D1A16; }

    .quote-card {
      position: relative; margin: 0; padding: 24px 22px 18px;
      border-radius: 18px; border: 1px solid var(--card-border, var(--line));
      background: linear-gradient(155deg, var(--card-bg), var(--card-bg-end));
      color: var(--card-fg); box-shadow: var(--shadow-sm);
      display: grid; gap: 12px; overflow: hidden;
    }
    .quote-card[data-tone='paper'] {
      --card-bg: #FCF9F2; --card-bg-end: #F2EADE; --card-fg: #241F18;
      --card-muted: #6E6458; --card-accent: #2F654F; --card-border: rgba(36, 31, 24, .12);
      --card-note-bg: rgba(47, 101, 79, .08);
    }
    .quote-card[data-tone='warm'] {
      --card-bg: #F4E8D2; --card-bg-end: #E9D7B7; --card-fg: #342619;
      --card-muted: #745D44; --card-accent: #A55A2A; --card-border: rgba(52, 38, 25, .14);
      --card-note-bg: rgba(165, 90, 42, .10);
    }
    .quote-card[data-tone='night'] {
      --card-bg: #1A1815; --card-bg-end: #24201B; --card-fg: #EDE5D7;
      --card-muted: #A89F90; --card-accent: #82B99A; --card-border: rgba(237, 229, 215, .13);
      --card-note-bg: rgba(130, 185, 154, .13);
    }
    .quote-mark {
      font: 700 44px/0.7 var(--book); color: var(--card-accent); opacity: .55; user-select: none;
    }
    .card-quote {
      margin: 0; font: 500 18px/1.62 var(--book); color: var(--card-fg);
      display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden;
      overflow-wrap: anywhere;
    }
    .card-note {
      margin: 0; padding: 10px 12px; border-radius: 10px;
      background: var(--card-note-bg); color: var(--card-fg);
      font: 400 14px/1.55 var(--ui);
      display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
      overflow-wrap: anywhere;
    }
    .card-note.primary {
      padding: 0; background: none; font: 500 17px/1.6 var(--book);
    }
    .card-foot {
      display: flex; align-items: flex-end; justify-content: space-between; gap: 12px;
      padding-top: 12px; border-top: 1px solid var(--card-border);
    }
    .card-src { display: grid; gap: 2px; min-width: 0; }
    .card-src strong { font: 600 13.5px var(--ui); color: var(--card-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .card-src span { font: 400 12px var(--ui); color: var(--card-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .brand {
      flex: none; font: 700 19px/1 var(--display-ar, var(--book)); color: var(--card-accent); letter-spacing: 0;
    }

    .share-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    @media (max-width: 420px) { .share-actions { grid-template-columns: 1fr; } }
    .share-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      min-height: 46px; padding: 0 16px; border: 1px solid var(--line);
      border-radius: var(--radius-control); background: var(--surface-elev, var(--surface));
      color: var(--fg); font: 600 14px var(--ui); cursor: pointer;
      transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
    }
    .share-btn:hover:not(:disabled) { background: var(--surface-2); }
    .share-btn:active:not(:disabled) { transform: scale(.98); }
    .share-btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .share-btn.primary:hover:not(:disabled) { filter: brightness(1.06); background: var(--accent); }
    .share-btn:disabled { opacity: .6; cursor: default; }
  `,
})
export class QuoteShareSheet {
  readonly item = input<ShareableQuote | null>(null);
  readonly closed = output<void>();

  private readonly toast = inject(ToastService);

  protected readonly title = translate('Share', 'مشاركة');
  protected readonly toneLabel = translate('Card style', 'نمط البطاقة');
  protected readonly copyTextLabel = translate('Copy text', 'نسخ النص');
  protected readonly copiedLabel = COPY.annotations.copied;
  protected readonly shareImageLabel = translate('Share image', 'مشاركة كصورة');
  protected readonly saveImageLabel = translate('Save image', 'حفظ كصورة');
  protected readonly canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

  protected readonly toneList: readonly { id: CardTone; label: string }[] = [
    { id: 'paper', label: translate('Paper', 'ورقي') },
    { id: 'warm', label: translate('Warm', 'دافئ') },
    { id: 'night', label: translate('Night', 'ليلي') },
  ];

  protected readonly tone = signal<CardTone>('paper');
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  protected readonly swapping = signal(false);

  protected readonly contentDir = computed<'rtl' | 'ltr'>(() => {
    const q = this.item();
    if (!q) return 'ltr';
    return firstStrongDir(q.quote || q.note || q.bookTitle);
  });

  protected dirOf(text: string): 'rtl' | 'ltr' {
    return firstStrongDir(text);
  }

  protected async copyText(q: ShareableQuote): Promise<void> {
    const body = [q.quote, q.note].filter(Boolean).join('\n\n');
    const source = [q.bookTitle, q.where].filter(Boolean).join(' · ');
    const full = source ? `${body}\n— ${source}` : body;
    try {
      await navigator.clipboard.writeText(full);
      this.swapping.set(true);
      setTimeout(() => {
        this.copied.set(true);
        this.swapping.set(false);
      }, 90);
      setTimeout(() => this.copied.set(false), 1800);
      this.toast.show(COPY.annotations.copied);
    } catch {
      this.toast.show(COPY.annotations.copyFailed);
    }
  }

  protected async exportImage(q: ShareableQuote): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const blob = await this.renderCardPng(q, this.tone());
      if (!blob) throw new Error('no-blob');
      const fileName = `iqra-quote.png`;
      if (this.canNativeShare) {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: q.bookTitle });
          return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast.show(translate('Quote image saved', 'تم حفظ صورة الاقتباس'));
    } catch (error) {
      if ((error as { name?: string })?.name !== 'AbortError') {
        this.toast.show(translate('Couldn’t create the image. Try again.', 'تعذّر إنشاء الصورة. حاول مرة أخرى.'));
      }
    } finally {
      this.busy.set(false);
    }
  }

  private renderCardPng(q: ShareableQuote, tone: CardTone): Promise<Blob | null> {
    const p = TONES[tone];
    const width = 1080;
    const padX = 96;
    const padY = 96;
    const contentW = width - padX * 2;
    const dir = firstStrongDir(q.quote || q.note || q.bookTitle);
    const isRtl = dir === 'rtl';

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(null);

    const serif = isRtl
      ? '"IBM Plex Sans Arabic", "Amiri", "Segoe UI", Tahoma, sans-serif'
      : '"Literata Variable", Georgia, "Times New Roman", serif';
    const uiFont = '"Instrument Sans", "IBM Plex Sans Arabic", system-ui, sans-serif';

    ctx.font = `500 44px ${serif}`;
    const quoteLines = q.quote ? wrapLines(ctx, q.quote, contentW, 8) : [];
    ctx.font = q.quote ? `400 32px ${uiFont}` : `500 42px ${serif}`;
    const noteLines = q.note ? wrapLines(ctx, q.note, q.quote ? contentW - 56 : contentW, 5) : [];

    const quoteH = quoteLines.length * 68;
    const noteH = noteLines.length ? (q.quote ? noteLines.length * 50 + 52 : noteLines.length * 64) : 0;
    const height = Math.max(960, padY * 2 + 88 + quoteH + (quoteH && noteH ? 40 : 0) + noteH + 130);

    canvas.width = width;
    canvas.height = height;

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, p.bg);
    grad.addColorStop(1, p.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = p.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, width - 72, height - 72);

    ctx.direction = dir;
    ctx.textAlign = isRtl ? 'right' : 'left';
    const textX = isRtl ? width - padX : padX;
    let y = padY + 40;

    ctx.fillStyle = p.accent;
    ctx.globalAlpha = 0.5;
    ctx.font = `700 110px Georgia, serif`;
    ctx.fillText('“', textX, y + 36);
    ctx.globalAlpha = 1;
    y += 90;

    if (quoteLines.length) {
      ctx.fillStyle = p.fg;
      ctx.font = `500 44px ${serif}`;
      for (const line of quoteLines) {
        ctx.fillText(line, textX, y);
        y += 68;
      }
    }

    if (noteLines.length) {
      if (quoteLines.length) {
        y += 28;
        const boxH = noteLines.length * 50 + 44;
        ctx.fillStyle = p.noteBg;
        ctx.beginPath();
        ctx.roundRect(padX, y - 34, contentW, boxH, 20);
        ctx.fill();
        ctx.fillStyle = p.fg;
        ctx.font = `400 32px ${uiFont}`;
        const nx = isRtl ? width - padX - 28 : padX + 28;
        let ny = y + 10;
        for (const line of noteLines) {
          ctx.fillText(line, nx, ny);
          ny += 50;
        }
        y += boxH;
      } else {
        ctx.fillStyle = p.fg;
        ctx.font = `500 42px ${serif}`;
        for (const line of noteLines) {
          ctx.fillText(line, textX, y);
          y += 64;
        }
      }
    }

    const footY = height - padY - 56;
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, footY - 38);
    ctx.lineTo(width - padX, footY - 38);
    ctx.stroke();

    ctx.fillStyle = p.fg;
    ctx.font = `600 30px ${uiFont}`;
    ctx.fillText(q.bookTitle.slice(0, 62), textX, footY + 12);

    const sub = [q.author, q.where].filter(Boolean).join(' · ');
    if (sub) {
      ctx.fillStyle = p.muted;
      ctx.font = `400 24px ${uiFont}`;
      ctx.fillText(sub.slice(0, 72), textX, footY + 50);
    }

    ctx.direction = 'rtl';
    ctx.textAlign = isRtl ? 'left' : 'right';
    ctx.fillStyle = p.accent;
    ctx.font = `700 46px "Aref Ruqaa", "Amiri", "IBM Plex Sans Arabic", serif`;
    ctx.fillText('اقرأ', isRtl ? padX : width - padX, footY + 34);

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }
}
