# Phone layout: Apple or Android

The app runs as one web build, inside the phone browser or inside the native
shell. It does not need a separate layout for each phone.

## 1. Which phone is this?

`client/src/hooks/useDevicePlatform.ts` reads the device and returns:

- `platform`: `"ios"`, `"android"` or `"other"`.
- `label`: `"iPhone"`, `"iPad"`, `"Android"` or `"Web"`.
- `isStandalone`: true when the app runs from the home screen.
- `safeArea`: the notch, corner and home-bar sizes in pixels.
- `orientation`, `width`, `height`.

It also writes `data-platform="ios"` (or `android`, `other`) on the `<html>`
element. CSS can then change one platform without a JavaScript branch:

```css
html[data-platform="ios"] .some-row { padding-left: 8px; }
```

The app writes the detected platform to the page so CSS and native builds can
read it. The pinned-score card does not show a device label in the interface.

In the native shell (Capacitor, React Native WebView) the same code runs, so the
web layer and the native layer agree on the platform. In a native Swift or
Kotlin file, use the platform's own check:

- iOS: `UIDevice.current.userInterfaceIdiom` and `safeAreaInsets`.
- Android: `WindowInsetsCompat.Type.systemBars()` and `displayCutout`.

## 2. Nothing goes out of bounds

Four rules keep every card inside the screen:

1. **Viewport.** `viewport-fit=cover` lets the page reach the edges of the
   screen; the app then pads itself back in.
2. **Safe areas.** `index.css` defines `--safe-top`, `--safe-bottom`,
   `--safe-left` and `--safe-right` from `env(safe-area-inset-*)`. The header
   uses `.pad-safe-top`, the bottom tab bar uses `.pad-safe-bottom`, and both
   use `.pad-safe-sides` for landscape on a notched phone.
3. **Screen height.** The shell is `100dvh`, not `100vh`, so the browser bar
   that hides and shows does not push the tab bar off screen. `.app-main` has
   `min-height: 0` so it scrolls inside the shell.
4. **Scale.** The root font size is `clamp(13.5px, 4.1vw, 16px)`. A 320 px
   phone gets a slightly smaller base size; a wide screen stays at 16 px.
   Spacing and text follow it together, so nothing overlaps.

Cards use `min-h-56` rather than a fixed height, with `min-w-0` and `truncate`
on team names and `shrink-0` on logos and scores. A long name such as
"Northern Kentucky University" now ends in an ellipsis instead of covering the
score.
