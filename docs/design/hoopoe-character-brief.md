# Character brief: the hoopoe (الهدهد)

Status: proposal for owner approval. Tracks [#9](https://github.com/Iqra-platform/Iqra/issues/9).

## Why a hoopoe

Iqra means "read". In the Qur'an (An-Naml), the hoopoe brings Sulayman knowledge it went and found. In Attar's *Conference of the Birds*, it's the wise guide that leads the other birds. It's native to the region, instantly recognisable by its crest, and no reading app uses it. That gives Iqra a companion with real cultural meaning that works for Arabic and English readers alike, instead of a generic mascot.

## Personality

- **A curious study companion**, not a cheerleader. Quietly pleased when you read, never nagging.
- Warm, a little bookish, gently funny. It reacts; it never talks over the user.
- Equally at home in Arabic and English screens. It never carries text or speech bubbles, so it needs no localisation.

## Visual direction

- Drawn by a human illustrator. **No AI-generated art and no hand-coded SVG approximations.** The character exists to make the app feel human-made.
- Simple flat shapes with a confident hand-drawn line, readable at 48px.
- Colour: the hoopoe's own peach-cinnamon body and black-and-white wing bars, harmonised with the chosen app palette. The crest tips can pick up the brand yellow.
- One consistent angle (three-quarter view) across poses. A light theme and a dark theme variant.

## Deliverables (first set)

| Pose | Used for |
|------|----------|
| Perched, reading a small book | Empty library, onboarding |
| Crest fanned up, pleased | Finishing a chapter or a book |
| Tucked in, asleep | Returning after a long break ("Welcome back") |
| Carrying a page in its beak | Import or sync in progress |
| Peeking over a book edge | Empty Notes and empty Review |
| Small sitting silhouette | Streak milestones, profile badge |

Each as SVG or Lottie source plus a static PNG fallback, at 48, 96 and 192 px.

## Where it appears, and where it never does

- **Yes:** onboarding, empty states, finishing a book, streak milestones, the end of a Review session, sync progress, and the occasional greeting on Library after time away.
- **Never:** in the reader, over book covers or titles, in Settings, or on screen at all times. Reading surfaces stay calm.

## Motion rules

- Moments only: one short animation (under 1.5 s) in response to something the user did, then it settles to a still pose.
- No looping idle animation and no movement across the screen.
- When reduced motion is on, show the static pose only.
- Animate only transform and opacity, and keep each asset small (target under 40 KB) to protect battery and offline size.

## Accessibility

Decorative by default (`aria-hidden`). Where a pose carries meaning (for example, "book finished"), the adjacent text states it, so the character never carries information by itself.

## Next steps

1. The owner approves the character and the rules above.
2. Commission an illustrator: send this brief with the chosen palette and 2–3 reference sketches.
3. Review the sketches, then the final poses, and add them to `brand/`.
4. Implement the first two moments (empty library and finishing a book) on a feature branch.
