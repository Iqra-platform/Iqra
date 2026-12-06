# Voice and tone

Iqra speaks like a calm, respectful reading companion. It is warm, but it doesn't flatter, rush, or lecture. The words serve the reading, not the other way around.

## Tone by moment

| Moment | Tone | Example |
| --- | --- | --- |
| Empty states, celebrations, reminders | Warm and short | Your shelf is waiting · رفّك ينتظر كتابه الأول |
| Buttons, labels, settings | Neutral and precise; a verb or a noun, no decoration | Add to Review · إضافة إلى المراجعة |
| Errors | Calm; say what happened, what is safe, and what to do next | Couldn’t sync. Your changes are saved on this device. |
| Legal, privacy, permissions | Plain and exact; no warmth that hides meaning | Iqra doesn’t have access to your calendar. |

## Rules

- **No guilt or pressure.** Reminders and goals invite; they never shame or count what was missed. Prefer “No reading recorded this week yet” over “Nothing read this week”.
- **No blame.** Errors describe the situation, not the reader’s mistake. Don’t show raw technical messages in the UI; log them with `console.warn` and show a friendly line.
- **Say what is safe.** When something fails, tell the reader their data is still on the device if it is.
- **One idea per line.** Short sentences. Put the action last.
- **Celebrate briefly.** “Goal reached!” and “Well done!” are enough.

## English

- US spelling (practice, color).
- Use contractions with the typographic apostrophe: Couldn’t, doesn’t, aren’t.
- Sentence case for titles and buttons. Use “…” (one character) for progress text.
- Use “Couldn’t …” for failures, not “could not be …” or “Failed to …”.

## Arabic

- Simple Modern Standard Arabic. Address the reader directly in the masculine singular form the app already uses.
- Prefer a verb over “تم + مصدر”: «أُضيف الكتاب»، «حُفظ التظليل»، «حُذف الهدف». Keep short toasts with no object as they are (تم الحفظ، تم النسخ).
- Retry is always «حاول مرة أخرى». Failure starts with «تعذّر».
- Count nouns with `arCount` from `app/src/app/core/plural.ts` so 1, 2, 3–10 and 11+ read correctly.
- Write the brand as «اقرأ».
- Use «المراجعة» for the Review feature: «ابدأ المراجعة»، «للمراجعة اليوم». Don’t use «تدرّب» or «المستحقة».

## Glossary

| English | Arabic |
| --- | --- |
| Review (feature) | المراجعة |
| Highlight | تظليل |
| Bookmark | إشارة مرجعية |
| Goal reached! | حققت هدفك! |
| Mark chapter as read | تحديد الفصل كمقروء |
| Download update | تنزيل التحديث |
| Try again | حاول مرة أخرى |

## Where copy lives

Shared strings are in `app/src/app/ui/copy.ts`; feature strings sit next to their screens (`*-copy.ts`). Every string goes through `translate(en, ar)`. Reminder lines are in `app/src/app/reminders/builtin-quotes.ts` and each has an Arabic version.
