# The glasses

## Screen

- 576x288 pixels. Text has one size, about 28 pixels per line.
- At most 8 text containers. Exactly one must have `isEventCapture: 1`.
- Every column is one text block. A line that wraps pushes the rows below it down and shows the wrong destination. Every line goes through `fit` from `lib/fit.mjs`.
- The first page is made with `createStartUpPageContainer`, later ones with `rebuildPageContainer`. `textContainerUpgrade` changes one text without a flash.
- `fit` also turns double spaces into one, so use a comma to separate things on a line.

## Input

- The SDK leaves out zero values: a missing event type is a click, a missing list index is the first item.
- `shutDownPageContainer(1)` asks the user to confirm. They can also stay, so stop timers on the exit event, not before.

## Location

- Only an opened app gets GPS: `bridge.getAppLocation`. It gives `null` without permission or signal.
- Widgets and the "Hey Even" agent get no location.

## Widget

- Refreshes every 60 seconds while the Even app runs. An error status keeps the last good screen.
- Each text is at most 512 bytes.
