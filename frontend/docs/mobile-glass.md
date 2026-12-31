# Mobile liquid glass and ambient lighting

CSS is loaded globally after motion.css and limited to mobile widths (up to 767px).
The existing safe-area insets, keyboard avoidance, navigation routes and theme accents are retained.
The mobile glass preference is in Config → Appearance → Mobile surfaces; it applies immediately and is stored per device.
Solid surfaces removes translucency and decorative ambient canvas lighting. OS reduced-transparency/high contrast is respected.
Use .mobile-glass-surface for an additional mobile chrome panel, and .mobile-ambient-surface for a restrained canvas light.
Avoid nesting backdrop-filter and applying glass to long text or every content card.
Mobile tabs keep their active pill, now with a reflective rim, and use supported-device haptic feedback.
Modal grabbers give a haptic threshold, snap back on a cancelled gesture, and do not enable drag dismissal on protected forms.
The More drawer excludes itself from the background recede. Existing safe-area and keyboard hiding rules are unchanged.
Test on 320, 360, 375, 390, 412, 430, 767, and 768px, light/dark, with keyboard open, in portrait/landscape, and on actual Android/iOS:
navigation pill and orb, sheet scrolling and dismiss/cancel, contrast and focus, no overflow, settings persistent,
OS reduced motion/transparency, low-end device smoothness. Haptics are hardware/browser dependent.
