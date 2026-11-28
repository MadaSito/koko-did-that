# Contributing

## Branching

`main` is protected and always deployable. Work happens on short-lived branches:

```
feat/portal-sign-in
fix/mobile-nav-focus
docs/session-002
```

Commit messages follow Conventional Commits: `feat:`, `fix:`, `docs:`, `style:`, `refactor:`, `test:`, `chore:`. One logical change per commit.

## Before you push

```bash
npm test
```

All three gates must pass. If you touched a colour, run `npm run check:contrast` specifically — it is the gate most likely to catch a silent regression.

## House rules

1. **No inline styles.** The CSP forbids them and the a11y gate rejects them. Add a class.
2. **No new runtime dependencies** without an ADR in `docs/context/DECISIONS.md`.
3. **No third-party requests** from the page: fonts, scripts, images and analytics all stay first-party.
4. **Every image needs dimensions** (`width`/`height`) and an `alt` attribute.
5. **Every interactive element needs a 44 px target** and a visible focus state.
6. **Motion must respect** `prefers-reduced-motion`.
7. **Update the docs** when behaviour changes — context, architecture or decisions, whichever applies.
8. **Log the session.** Add or extend a file in `docs/sessions/`.

## Accessibility review

Automated checks catch perhaps a third of real barriers. Before merging a UI change:

- Tab through the page; confirm focus is visible and in a logical order.
- Open and close every dialog with the keyboard only.
- Zoom to 200%; confirm nothing clips or overlaps.
- Check the page at 320 px wide.

## Pull requests

Describe what changed, why, and how you verified it. Include before/after screenshots for visual changes. Link the decision record if you made one.
