# The glasses

## Screen

- 576x288 pixels. Text has one size, 27 pixels per line. Columns of the old trip widget count 28.
- At most 8 text containers. Exactly one must have `isEventCapture: 1`.
- Every column is one text block. A line that wraps pushes the rows below it down and shows the wrong destination. Every line goes through `fit` from `lib/fit.mjs`.
- A box is the border of a text container, with one radius for all four corners. Inside it, subtract 2 pixels per side: a block that is 1 pixel too low gets a scroll bar.
- Containers may overlap and are see-through. Text cannot be aligned or padded, so spaces do that: `alignRight` in `lib/fit.mjs`.
- Animate by changing texts only. A rebuilt page flashes. Go by the clock, not by frames, because the speed of the glasses is not known.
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
