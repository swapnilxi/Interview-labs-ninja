# LabNinja motion system

The root layout mounts MotionSystem and imports styles/motion.css through styles/index.css.
No dependency added. Config → Appearance → Motion follows the operating-system preference by default;
Reduced motion disables the decorative movement on this device. OS reduced motion is always respected.

| Effect | Implementation and current adoption |
| --- | --- |
| Skeleton handoff | SkeletonHandoff + Skeleton, 280ms overlapping opacity; LMS class catalogue and Labs Project list. Shared AppImage also fades in after its load. |
| Tab glide | Single measured pseudo-element for todo-segmented, ios-segmented, cs-tabbar, mobile-tabbar; use data-motion-tabs for another single-selection group. Daily Session's existing thumb uses shared spring timing. |
| Liquid reaction | LiquidReaction supports heart and bookmark; Swipe Learn saved-card control uses the bookmark. |
| Shared element | Source and target paired by ID; Labs Project card title expands into project header. AppImage supports motionSharedId and motionSharedRole for photo pairs. |
| Velocity tilt | velocityTilt in Swipe Learn deck; drag velocity contributes to rotation, capped at 18°. |
| Haptic detents | Best effort navigator.vibrate on distinct stepped ranges, native selects, active tab changes, and swipe commits. Unsupported devices are silent. |
| Number roll | RollingNumber animates only changed numeric positions; Insights cards and deck progress use it. |
| Stack recede | Root motion stage scales .92 behind existing portal-based mobile sheets; existing modal dim and focus handling remain. |
| Hold to confirm | HoldConfirmButton commits after 1000ms, cancels on early release, pointer cancel, leaving bounds, blur and visibility change. Destructive ConfirmHost and LMS confirmations use it. Screen-reader virtual click is supported. |
| Button to progress | ActionFeedback (idle/pending/success) inside SaveControl; duplicate saves locked, success only on true response. |

## Reuse
- Keep the same skeleton grid/card dimensions as the real view; use SkeletonHandoff for loading→ready, not for every render.
- Mark a single-select horizontal tab container with data-motion-tabs, and give its immediate selected child aria-selected=true, aria-current=page or aria-pressed=true.
- Mark a link with data-motion-shared-trigger and its visual with data-motion-shared-source="unique-id"; its detail counterpart uses data-motion-shared-target="unique-id". For AppImage use the paired motionSharedId/role props. Keep IDs unique and destinations mounted within 1.6s; the fallback is normal navigation.
- HoldConfirmButton is for destructive/high-consequence actions, not every routine button. Keep a Cancel action.
- Pass genuine request state to ActionFeedback; do not assume a success from a click. Lock the action while pending.

## Verification
Run `node --experimental-strip-types --test scripts/motion-test.mjs` in frontend (Node 22+), `npm run type-check` and `npm run build`.
On desktop/mobile: check tab change including horizontal strip scrolling and keyboard focus; slow network handoff; saved item toggle; card swipe and cancellation; project list/detail and Back; long-press and early release on destructive confirm; modal focus, scrolling and nested sheets; save success/failure; OS and Appearance reduced-motion settings. Haptics require a supported real device. Check video editor/other specialized canvases remain interactive.
