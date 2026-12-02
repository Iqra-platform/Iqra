# Badge image prompts (Arabic, first set)

Prompts for generating the final badge images with an image tool. Each badge shows its Arabic title on the ribbon. English images come later as a second set with the same art.

## How to send the images

- **Best:** one image per track, with its 6 levels in a 3 × 2 grid (levels 1–3 on top, 4–6 below, read right to left), each badge centred in an equal cell with clear space around it.
- **Also fine:** one image per batch of 3 tracks, as a 6 × 3 grid (one track per row, level 1 on the right). Ask for the largest size the tool allows; each badge then gets fewer pixels.
- Ask for a **transparent background**. If the tool cannot, a plain flat white background with no shadow on it.
- Check that every Arabic word is spelled exactly as written below before sending. Image tools often break Arabic letters.

Claude crops each badge, removes the background, trims it, resizes it to 400 px high, and saves it as WebP.

## Shared style (paste at the start of every prompt)

```
A set of premium mobile-game achievement badges for an Arabic reading app, in the style of polished enamel-and-gold medals.
Each badge is an enamel shield with a metal rim, one clear central symbol, and a curved ribbon across the lower part
with a short Arabic title written in bold, clean, perfectly spelled Arabic calligraphy-style lettering, large and easy to read.
The title is part of the artwork: embossed on the ribbon, matching its metal and colours. Under the ribbon, a small open-book emblem.
Simple and expressive: one symbol, no clutter, no extra text, no numbers. Soft studio lighting, slight 3D depth.
All badges in the set share the same shield shape, size, framing and camera angle so they line up in a row.
Transparent background (or plain flat white), each badge isolated in its own cell of an even grid with generous spacing.
```

## Level ladder (paste after the shared style)

Each level adds exactly one clear thing, so the level reads at first glance. The shield colour and symbol stay the same within a track.

```
The 6 badges of one track are levels 1 to 6. Keep the same shield, colour and symbol; change only the metal and add-ons:
Level 1: plain bronze rim, no decoration.
Level 2: polished silver rim, one small star at the top of the shield.
Level 3: gold rim, the small star, and two gold laurel branches around the symbol.
Level 4: gold rim, laurels, and a larger silver eight-pointed star behind the shield.
Level 5: gold rim, laurels, a gold eight-pointed star behind the shield with soft light rays, and small red rubies on the rim corners.
Level 6: bright gold, laurels, a small gold crown on top, two short golden wings on the sides, a large red gem under the ribbon, and a warm glow.
```

## Batch 1

```
Track 1, deep emerald green enamel, symbol: a golden compass.
Titles, level 1 to 6: «المستكشف»، «محب الاستطلاع»، «متعدد الاهتمامات»، «عابر الآفاق»، «الموسوعي»، «واسع الأفق»

Track 2, deep sapphire blue enamel, symbol: a target with an arrow in the centre.
Titles, level 1 to 6: «مستكشف المجال»، «مهتم بالمجال»، «دارس المجال»، «المتعمّق»، «رفيق المجال»، «المتخصص»

Track 3, warm walnut brown enamel, symbol: a row of standing books on a shelf.
Titles, level 1 to 6: «بداية الرحلة»، «الرف الأول»، «رف عامر»، «مكتبة عامرة»، «دار المعرفة»، «صرح المعرفة»
```

## Batch 2

```
Track 4, deep plum purple enamel, symbol: an open notebook with a fountain pen.
Titles, level 1 to 6: «المدوّن»، «جامع الأفكار»، «راصد المعرفة»، «المستخلص»، «منتقي الجواهر»، «الباحث»

Track 5, midnight navy enamel, symbol: a glowing lantern.
Titles, level 1 to 6: «المستذكر»، «المراجع»، «مستعيد المعرفة»، «مثبّت المعرفة»، «متعاهد المعرفة»، «حارس المعرفة»

Track 6, deep teal enamel, symbol: a calendar with a check mark above an open book.
Titles, level 1 to 6: «بداية الطريق»، «عادة ناشئة»، «عادة راسخة»، «أنيس الكتاب»، «دائم الوصال»، «رفيق العمر»
```

## Batch 3

```
Track 7, amber brown enamel, symbol: an hourglass.
Titles, level 1 to 6: «ساعة معرفة»، «زاد العقل»، «وقت مثمر»، «مئة ساعة»، «مستثمر الوقت»، «ألف ساعة»

Track 8, slate grey-blue enamel, symbol: a mountain with a winding path, a thick book at its foot.
Titles, level 1 to 6: «صاعد القمة»، «طويل النفس»، «متسلق القمم»، «صاحب الجلد»، «رفيق المجلدات»، «المثابر»

Track 9, deep crimson enamel, symbol: a waving flag on a pole.
Titles, level 1 to 6: «صاحب هدف»، «صاحب إرادة»، «صاحب عزيمة»، «صاحب همة»، «ثابت الخطى»، «راسخ العزيمة»
```

## Batch 4: special badges

These are one-off badges with no levels. Use a different family so they stand apart: a round scalloped gold medallion with a small scene inside, gold laurels, and a cream ribbon with the title, like the reference image of «بداية جديدة» and «قارئ الفجر». Do not paste the level ladder for this batch.

```
Six special badges, each a round scalloped gold medallion with a small illustrated scene inside, two small gold laurel
branches, and a cream ribbon across the bottom with a bold, perfectly spelled Arabic title. Same size and framing for all six,
in a 3 × 2 grid.
1. «بداية جديدة»: soft green, a young sprout growing from an open book.
2. «قارئ الفجر»: dawn sky in orange and violet, a rising sun over an open book.
3. «أنيس الليل»: deep night blue, a crescent moon and stars over an open book.
4. «قمة الألف»: blue sky, a snowy mountain peak with a red flag.
5. «القارئ الفعّال»: purple, a glowing open book with a small spark of light.
6. «القارئ المتوازن»: teal, golden balance scales over an open book.
```
