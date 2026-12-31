# Responsive Layout & Adaptation Specification

> **Purpose:** Single source of truth for how shells, panels, docks, navigation, modals, and inner UI elements adapt across screen resolutions, aspect ratios, orientations, OS display-scaling factors, and input devices.
>
> **Scope:** Applies to every view in **Levi's Castle** (`preview-web/`, `apps/desktop/`, `apps/android/`). Centralize breakpoints and design tokens in [`design-tokens.tokens.json`](../design-tokens.tokens.json) and [`DESIGN.md`](../DESIGN.md).

## 1. Core Principles & Non-Negotiables
1. **Zero Feature Deletion:** Never remove buttons, controls, columns, or workflows to make a layout fit a smaller screen. Relocate lower-priority items into collapsible drawers, tabs, bottom sheets, or overflow (`More`) menus.
2. **Preserve Behavior & State Across Resizes:** Crossing a breakpoint or resizing a window MUST NOT unmount active editors, wipe unsaved form inputs, reset scroll positions, or clear canvas zoom/pan state.
3. **Zero Accidental Overflow & Clipping:** Every supported viewport must satisfy `document.documentElement.scrollWidth <= window.innerWidth`, with zero clipped/overlapping labels, cut-off focus rings/glows/shadows, or crushed icons.
4. **No Fake Overflow Masking:** Never apply `overflow-x: hidden` to `html`, `body`, or the root shell to hide horizontal blowout. Fix the offending child layout using `min-width: 0`, `minmax(0, 1fr)`, wrapping, or scoped scrolling inside the owning container.
5. **No Magic Numbers:** Centralize breakpoints, spacing scales, and theme tokens in `design-tokens.tokens.json` (`apps/desktop/src/layout.rs`, `apps/android/.../MainActivity.kt`, and `preview-web/src/index.css`).
6. **Zero-CLS Skeleton Parity:** Skeleton loaders and placeholder states must use the exact same responsive grid/panel track structure as live components so hydration and resize never jump (`CLS = 0.00`).
7. **Honest Verification:** Never claim a viewport, DPI scale, touch device, or browser engine check passed unless executed. Record unexecuted checks in the **`Unverified` Ledger** (Section 8).

## 2. Canonical Breakpoints, Aspect-Ratio & DPI Scaling Matrix
Use **effective logical viewport dimensions** (CSS pixels / dp), NOT raw physical monitor resolution. OS display scaling shrinks effective viewports directly:
- `1920x1080` at **125% scaling** = `1536x864` effective
- `1920x1080` at **150% scaling** = `1280x720` effective
- `1280x720` at **125% scaling** = `1024x576` effective

| Tier | Width Range (CSS px / dp) | Typical Device / Window | Navigation Pattern | Panel Layout | Density |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `xs` | `320–479` | Portrait phone, narrow split-screen | Bottom tab bar or drawer | Single pane; secondary panels as full-screen sheets/tabs | Touch (spacious hit targets) |
| `sm` | `480–767` | Large phone, landscape phone, mini foldable | Bottom tab bar or compact drawer | Single pane or stacked vertical split when tall | Touch |
| `md` | `768–1023` | Tablet portrait, 50% laptop split-screen | Collapsible icon rail (or bottom bar on touch) | Primary + 1 slide-over drawer inspector (overlay, no crush) | Hybrid (respect `pointer`) |
| `lg` | `1024–1279` | Compact laptop, tablet landscape, **1080p @ 150%** | Slim icon rail (expandable) | Primary + 1 docked side panel; secondary docked collapses to rail/toggle | Compact desktop or hybrid |
| `xl` | `1280–1535` | Standard laptop, **1080p @ 125%** | Full or slim rail (user-toggleable) | Primary + up to 2 docked panels (clamped) | Standard desktop |
| `2xl` | `1536–1919` | Full HD 100%, small QHD | Full labeled rail/sidebar | Full multi-panel workspace with bottom tray | Standard desktop |
| `wide` | `>= 1920` (incl. `21:9` / `32:9`) | QHD, 4K, ultrawide | Full rail (max-width capped so nav never bloats) | Sidebars capped; **extra width goes strictly to the primary workspace**, never dead margins | Standard desktop (reading cap on prose only) |

### Mandatory Secondary Axes
1. **Short-Height Mode (`height <= 640px` / `<= 768px`):** Tighten vertical chrome/header padding, auto-collapse non-essential banners/footers, ensure modal bodies scroll while action buttons stay pinned, and prevent double vertical scroll traps.
2. **Input Capability (`@media (pointer: coarse)` / `(hover: none)`):** Detect touch independently of viewport width (e.g., touchscreen laptops and tablets are wide *and* coarse-pointer).
   - **Fine pointer (`mouse`/`trackpad`):** Compact desktop density (`28–36px` controls), hover states, dense tables, resize cursors.
   - **Coarse pointer (`touch`):** Minimum `44x44px` hit target (expand invisible padding/hitbox if visual icon is smaller), `>= 8px` gap between destructive/adjacent buttons, tap/focus equivalents for all hover tooltips and menus, wider splitter drag handles (`>= 12–16px` hit area).
3. **Orientation (`portrait` vs `landscape`):** Switch split orientation automatically where appropriate (side-by-side in landscape, stacked or tabbed in portrait) without dropping state.
4. **Zoom & Text Scaling (`100%`–`200%`):** Never disable pinch-to-zoom. Use `rem`-based typography with `clamp()` floors/ceilings so text scales smoothly without exploding on 4K or shrinking unreadably on `320px`. Use `min-height` (not fixed `height`) on containers holding wrapping text.

## 3. Viewport vs. Container Queries & Grid Primitives
1. **Shell = Viewport Queries; Components/Panels = Container Queries:**
   - Top-level shell layout reacts to viewport breakpoints.
   - Cards, forms, toolbars, inspectors, KPI strips, and widgets inside resizable or docked panels MUST adapt to **their own container width** (`@container` / `container-type: inline-size` on web, `LayoutBuilder` on Flutter, or `ResizeObserver` where CSS container queries cannot apply). A `320px`-wide panel on a `3840px` monitor must render its compact 1-column layout.
2. **Safe Grid & Flex Primitives:**
   - Use `minmax(0, 1fr)` for fluid grid tracks and `min-width: 0; min-height: 0` on scrollable flex/grid children.
   - Use `repeat(auto-fit, minmax(min(100%, var(--card-min)), 1fr))` so card grids never overflow narrow containers.
   - Scope scrolling strictly to the pane owning the content (`overflow: auto; overscroll-behavior: contain`).
3. **Fluid Spacing & Typography:**
   - Drive page padding, gaps, and display headings from CSS `clamp()` tokens (e.g., `clamp(0.75rem, 1.5vw, 1.5rem)`).
   - Enforce `font-variant-numeric: tabular-nums` on dynamic counters, coordinates, prices, timestamps, and table columns.
   - Keep `max-width: 65ch–75ch` strictly on prose/documentation reading columns—never wrap full-bleed dashboards, canvases, tables, or IDE/CAD workspaces in arbitrary outer `max-width` containers.

## 4. Panel Priority, Dock & Splitter Clamping
### Priority Tiers
- **P0 — Primary Workspace / Canvas / Editor:** Never auto-hidden; claims remaining fluid space.
- **P1 — Primary Navigation:** Transitions `Full labeled sidebar -> Icon rail -> Bottom bar / Overlay drawer`.
- **P2 — Secondary Inspector / Properties:** Transitions `Docked side panel -> Collapsible drawer/overlay -> Bottom sheet/tab`.
- **P3 — Bottom Console / Output / Logs:** Transitions `Docked split tray -> Collapsed status bar -> Modal/tab view`.
- **P4 — Auxiliary / Status Badges / Hints:** Collapse first into overflow menu or status popover.

### Hardened Resizable Splitters
- **Clamp formula on every resize & startup:**
  ```text
  effectiveSize = clamp(panelMin, preferredSize, min(panelMax, containerSize - otherMinSizes - workspaceMinSize))
  ```
- **Separate `preferredSize` from `effectiveSize`:** If a user saves a `520px` sidebar on a `2560px` monitor and reopens at `1024px`, clamp/collapse it at runtime without overwriting their wide-screen preference.
- **Auto-Collapse & Restore:** Auto-collapse panels dragged below their threshold; provide a single-click and keyboard shortcut to restore.
- **Accessibility & Cancellation:** Splitters require `role="separator"`, `aria-valuenow`/`min`/`max`, arrow-key stepping, and clean drag cancellation on `pointercancel`, `blur`, or `Escape`.
- **Zero-Thrash Resize:** Coalesce resize updates via `requestAnimationFrame` (debounce only expensive recomputations such as chart binning or document/CAD re-layout).

## 5. Element-Level Adaptation Standards
- **Toolbars, Headers & Ribbons:** Group actions by priority; fold overflow items into a labeled `More` / `⋮` dropdown rather than clipping or wrapping into messy multi-row stacks. Keep the primary CTA visible.
- **Navigation Tabs & Breadcrumbs:** Truncate middle breadcrumb segments behind an expandable `…` menu on narrow widths; indicate tab overflow cleanly without slicing active indicators or badges.
- **Forms & Settings Panels:** Use 2–3 columns only when container width supports readable labels and inputs without cramping; collapse to 1 column cleanly; keep sticky save/cancel bars pinned without obscuring the final field.
- **Data Tables & Grids:** Sticky header; pin the primary identifier column on horizontal scroll; scope `overflow-x: auto` inside the table wrapper with subtle edge scroll shadows; switch to stacked summary cards below mobile container width where appropriate.
- **Modals, Dialogs, Drawers & Context Menus:**
  - Width: `min(var(--dialog-target-width), calc(100vw - 2 * var(--viewport-gutter)))`
  - Height: `max-height: calc(100dvh - 2 * var(--viewport-gutter))`
  - Structure: `display: grid; grid-template-rows: auto minmax(0, 1fr) auto` (pinned header, scrollable body, pinned footer).
  - Mobile (`xs`/`sm`): Convert complex modals into bottom sheets or full-screen views with visible Close/Back controls.
  - Popovers/Dropdowns/Tooltips: Viewport collision detection (flip/shift with `8–12px` edge padding); never render off-screen.
- **Canvases, Charts, SVGs & Editors:** Wrap in a `ResizeObserver` container; compute buffer dimensions with clamped DPR (`Math.round(rect.width * Math.min(window.devicePixelRatio || 1, 2))`); skip renders when `width === 0 || height === 0` (hidden tabs) and re-render on visibility; preserve camera center/zoom on resize.
- **Fixed / Zero-Scroll Views:** Lock outer container to `100dvh` minus safe-area insets; distribute rows/controls via CSS Grid fractional tracks + `clamp()` font/padding tokens so all controls fit simultaneously on short viewports with zero scrolling, zero overlapping borders, and isolated focus/glow buffers (`overflow: visible` inside padded slots).
- **Safe Areas, Notches & Virtual Keyboards:** Apply `env(safe-area-inset-*)` (or `SafeArea` in Flutter) strictly to outer chrome/bottom bars/floating controls so backgrounds bleed edge-to-edge. Handle soft keyboard resize (`interactive-widget=resizes-content` / `visualViewport` listener / `resizeToAvoidBottomInset`). Mark custom desktop titlebar buttons as `-webkit-app-region: no-drag`.

## 6. Forbidden Anti-Patterns vs. Required Patterns
| Forbidden Anti-Pattern | Required Pattern |
| :--- | :--- |
| `overflow-x: hidden` on `html`/`body` to hide scrollbars | Fix overflowing flex/grid child with `min-width: 0` / `minmax(0, 1fr)` |
| `height: 100vh` on full-screen app shells / modals | `height: 100dvh` (with `100vh` fallback) + safe-area insets |
| Media query only on `window` for nested dockable panels | `@container` / `ResizeObserver` / `LayoutBuilder` on panel container |
| `width: 360px` rigid sidebar persisted forever | Clamped `effectiveSize` + separate `preferredSize` + auto-collapse |
| `max-width: 1200px; margin: 0 auto` on whole workstation | Full-bleed workspace tracks; cap `max-width` only on prose columns |
| UA sniffing (`isMobile = /iPhone/.test(ua)`) | Viewport tiers + `@container` + `@media (pointer: coarse)` |
| Unmounting active editors on breakpoint flip | Preserve state in hoisted store/refs; adapt layout presentation |
| Desktop hover-only menus & 24px touch icons | Focus/tap triggers + `>= 44x44px` hit targets on coarse pointers |
| Unbounded `canvas.width = w * dpr` on 4K/3x mobile | Clamp DPR budget (`Math.min(dpr, 2)`) + skip render when hidden |
| Separate hard-coded skeleton shapes | Layout-synced skeletons inheriting the exact same responsive tracks |

## 7. Pre-Merge Layout Audit Checklist
- [ ] Zero hardcoded pixel widths/heights on fluid panels, cards, or text containers.
- [ ] No unnecessary `max-width` wrappers constraining full-bleed app workspaces.
- [ ] `100dvh` used instead of `100vh` for full-screen shells and modals.
- [ ] All flex/grid scrollable children set `min-width: 0` / `min-height: 0`.
- [ ] Persisted splitter sizes re-clamp cleanly on startup and window resize.
- [ ] Hover-only interactions have tap/focus equivalents; touch targets `>= 44x44px` on coarse pointers.
- [ ] Canvas/WebGL/SVG containers use `ResizeObserver` with clamped DPR (`<= 2`).
- [ ] Skeleton loaders share the exact same responsive grid tracks as live views (`CLS = 0.00`).

## 8. Canonical Viewport Verification Matrix & `Unverified` Ledger
Mark each viewport **`PASS`**, **`FAIL`**, or **`Unverified`**—never guess or assume. Native Desktop (`apps/desktop`) and Android (`apps/android`) cells remain `Unverified` until compiled and tested locally or in CI.

| Viewport | Typical Context | `preview-web` | Desktop / Android | Notes / Command |
| :--- | :--- | :---: | :---: | :--- |
| `360x640` | Small Android portrait | `Unverified` | `Unverified` | Test in Chromium / Android Emulator |
| `390x844` | Modern phone portrait (safe areas) | `PASS` (prior Chromium run) | `Unverified` | `0px` horizontal overflow checked in Chromium; re-verify after edits |
| `844x390` | Phone landscape (short-height) | `Unverified` | `Unverified` | Verify tabletop clock & compact play layout |
| `768x1024` | Tablet portrait | `Unverified` | `Unverified` | Verify Android `>= 600dp` split pane |
| `1024x600` | Short laptop / `1280x720` @ 125% / soft keyboard | `Unverified` | `Unverified` | Verify modal pinned footer & board sizing |
| `1280x720` | `1920x1080` @ **150% DPI** | `Unverified` | `Unverified` | Desktop `apps/desktop/src/layout.rs` DPI test |
| `1366x768` | Budget laptop | `Unverified` | `Unverified` | Desktop window resize test |
| `1440x900` | Standard laptop | `PASS` (prior Chromium run) | `Unverified` | Checked desktop shell in Chromium |
| `1920x1080` | Full HD 100% | `Unverified` | `Unverified` | Verify capped rail & fluid board sizing |
| `2560x1440` | QHD | `Unverified` | `Unverified` | Verify splitter clamping |
| `3440x1440` | Ultrawide `21:9` | `Unverified` | `Unverified` | Verify prose reading width cap |
| `1280x720 @ 200% zoom` | Accessibility text/zoom scaling | `Unverified` | `Unverified` | Verify text scaling without overlap |