import { Injectable, computed, inject } from '@angular/core';
import type { ReviewItem } from '../core/models';
import { ReviewService } from '../review/review.service';
import { AnnotationService } from './annotation.service';
import { tagSuggestionsFrom } from './tag-input.component';

@Injectable({ providedIn: 'root' })
export class TagCatalog {
  readonly annotations = inject(AnnotationService).all();
  private readonly review = inject(ReviewService).items();
  private readonly byId = computed(() => new Map((this.annotations() ?? []).map((a) => [a.id, a])));
  readonly tags = computed(() => tagSuggestionsFrom([
    ...(this.annotations() ?? []),
    ...(this.review() ?? []).filter((item) => !this.linked(item)),
  ]));

  private linked(item: ReviewItem) {
    const a = item.annotationId ? this.byId().get(item.annotationId) : undefined;
    return a?.bookId === item.bookId ? a : undefined;
  }

  tagsFor(item: ReviewItem): readonly string[] {
    return this.linked(item)?.tags ?? item.tags ?? [];
  }
}
