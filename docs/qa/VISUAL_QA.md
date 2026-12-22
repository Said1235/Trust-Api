# Visual QA

2026-12-22, production build, Chromium via Playwright.

Pages: landing, docs home, quickstart, authentication, playground, API reference. Widths: 375, 390, 768, 1024, 1440, 1920.

All 36 combinations: no horizontal page overflow, no console errors, no requests to other hosts.

Interactions checked: example tabs, lifecycle states, language switch, copy, in-browser validation, live health call, mobile menu, "Test Request" in the reference (200 on `/v1/usage`; key not written to localStorage).

## Fixed during QA

- Site element styles leaked into the API reference (huge headings in its request dialog). Scoped to the site's own containers.
- Hero headline wrapped into three short lines on wide screens.

Not covered: Firefox, Safari, real devices, screen-reader testing.
