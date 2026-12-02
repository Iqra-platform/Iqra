# Empty-state copy across Iqra

- Issue [#42](https://github.com/Iqra-platform/Iqra/issues/42)
- Status Backlog, awaiting owner feedback on the draft
- Branch `codex/empty-state-copy` for the task reference and draft

![Owner reference with the Arabic Notes empty state “أفكار تستحق أن تبقى”](notes-empty-reference.jpg)

The reference shows a short headline centered on something the reader values, followed by a practical explanation. Use it as a model for the writing.

## First copy draft

| Screen and state | Arabic | English |
| --- | --- | --- |
| Notes before saving anything | **أفكار تستحق أن تبقى**. دوّن ملاحظة أو ظلّل جملة لفتت انتباهك أثناء القراءة. ستجدها هنا حين تريد العودة إليها. | **Ideas worth keeping.** Save a note or highlight a line that stays with you. You can come back to it here. |
| Library before importing | **كتابك الأول.** أضف كتابًا بصيغة PDF أو EPUB لتبدأ القراءة. | **Your first book.** Import a PDF or EPUB to start reading. |
| Review before saving cards | **ارجع إلى ما تعلّمت.** احفظ كلمة أو تظليلًا للمراجعة أثناء القراءة، وستجده هنا. | **Come back to what you learned.** Save a word or highlight to Review while you read. |
| Review with cards and nothing due | **أنهيت مراجعاتك المستحقة.** يمكنك العودة لاحقًا أو التدرّب على البطاقات الآن. | **You’re caught up.** Come back later or practise your cards now. |
| Notes search without a match | **لم نجد ما يطابق بحثك.** جرّب كلمة أخرى أو غيّر عوامل التصفية. | **No matches for this search.** Try another word or change your filters. |
| Stats before reading | **هنا تتابع تقدّمك.** اقرأ بضع صفحات، وستظهر إحصاءات قراءتك هنا. | **See your reading take shape.** Read a few pages to start seeing your activity here. |
| Downloads without offline copies | **كتبك معك دون اتصال.** نزّل كتابًا من مكتبتك لتقرأه عندما لا يتوفر الإنترنت. | **Take a book offline.** Download a book from your library to read when you’re away from a connection. |

## Implementation and verification

- [ ] Inventory every reader-facing empty state and its existing action, including Reader panels, Library status and filters, Profile and Stats, imports, Downloads, and Review.
- [ ] Compare the Arabic and English copy with the owner before implementation.
- [ ] Verify first use, no match, caught up and empty subsets with synthetic fixtures. Verify keyboard, RTL, narrow and wide web and Android.
