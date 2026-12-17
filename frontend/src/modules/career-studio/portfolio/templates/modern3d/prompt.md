# Modern3D portfolio — design reference

## Purpose

A professional portfolio website built from a Career Studio profile. The live
site uses Three.js for a continuous 3D world and GSAP for the name entrance.
The page must still communicate a person's work through ordinary HTML when
WebGL is unavailable, motion is reduced, or the page is printed.

## Visual system

- Deep navy `#050816` canvas, bright text `#e2e8f0`, Space Grotesk headings,
  Inter body text. The owner's accent choice drives controls and key details.
- One persistent viewport-sized scene sits behind readable content panels.
  Three environment presets are available: Nebula, Cybergrid, and Studio.
- Project images are shown on 3D slabs and HTML cards; deterministic gradient
  covers fill gaps when images are absent or cannot load.

## Page flow

The camera flies through the visible sections in this order: hero, about,
skills, projects, experience, contact. A section with no content is omitted
from both the HTML flow and the camera path. The hero uses the profile's name,
role, tagline, availability, and editable primary CTA. Projects open a detail
dialog with image, description, live link, and source link. Contact uses email
and profile links.

## Interaction and resilience

- The section navigation and progress bar follow the portfolio's own scroll
  area, whether it is the full public page or the editor's preview pane.
- Desktop visitors can opt into orbit controls. Project cards and skill chips
  remain usable without a pointer or WebGL. Mobile uses a compact section
  selector.
- Reduced motion removes the GSAP entrance and scene movement. Project dialogs
  support Escape, visible focus, and focus return.
- The WebGL stage is excluded from printing. Browser print and server PDF/HTML
  use readable static content; the server export cannot reproduce the live
  Three.js scene.

## Data and implementation

`Modern3DView.tsx` renders the HTML and controls; `ThreeDScene.tsx` owns the
WebGL lifecycle; `stations.ts` creates the 3D objects; `textures.ts` creates
project and skill textures. `PortfolioWidgetsView.tsx` selects this template
for both editor preview and `/p/{slug}`. The view stores its scene preset in
`config.sceneStyle`; preview and publish resolve that into `theme.sceneStyle`.
Keep this reference and the implementation aligned when the design changes.
