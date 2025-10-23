# Graph layout reference

This note captures the current shape of the interactive graph renderer that lives in `syntin_dik/ingest/ui/src/graph/d3/D3GraphRenderer.ts`. It is intended to help us keep the layout decisions straight while we iterate on the new modular UI scaffold.

## D3 renderer baseline
- We render into a dedicated `<svg>` per canvas and apply a `viewBox` so the stage scales with the window.
- The outer simulation uses `forceLink` (distance 120, strength 0.7), a `forceManyBody` charge of -240, a centered gravity well, and a collision force sized to the node radii (24 for people, 30 for assets).
- Drag interactions temporarily pin the selected datum (`fx`/`fy`) and nudge the alpha to keep the simulation responsive; release clears the pin.
- Highlighting toggles `highlighted`/`dimmed` classes on nodes and links and delegates back through `onNodeClick` so the React shell can coordinate selections.

## DIK inset overlay
- When the highlighted node is a person with DIK entries we expand the main circle (base radius + 28) and append a `.dik-inset` group.
- Each DIK entry becomes an inset bubble: the fill comes from `colorForRecipe(recipe)`, the label uses the first three initials of the recipe id, and the `<title>` exposes the full DIK hash on hover.
- We fully enumerate the DIK links so there is no longer a “+N more” aggregate node; every entry is drawn inside the parent.
- A dedicated inner `forceSimulation` keeps the inset bubbles gently spaced with:
  - `forceManyBody().strength(-18)` for separation.
  - `forceCollide(bubbleRadius + 4)` to prevent overlap.
  - `forceCenter(0, 0)` so bubbles stay roughly centered.
- We clamp every bubble on each tick to a configurable `movementRadius` (`insetRadius - (bubbleRadius + 2)`, never below 6px). This keeps the entries “breathing” while respecting the parent circle boundary.
- Dragging an inset bubble only adjusts its own `fx`/`fy`; the clamp continues to enforce the boundary so bubbles feel draggable without escaping.

## Reset behaviour
- Clearing the highlight removes the `.dik-inset` group, restores the node radius, stops the inner simulation, and clears any `fx`/`fy` pins on the outer simulation.
- Zoom interactions are isolated to the top-level `g` container; the inset overlay participates automatically because it is nested within the node group.

## Follow-ups we noted
- The clamp leaves only a small buffer; we may want to expose `movementRadius` (or the charge strength) as a tuning constant to give “a tiny bit more movement” without letting entries clip the container.
- Keep the legend in sync with recipe colors now that DIK bubbles reflect the same palette.
- Long term we should document the React side (renderer switching, API clients) once those abstractions settle.

## Behavior nodes
- We now raise behavior ingest records as first-class graph nodes (type `behavior`) with their own color (`#f97316`) and a companion `PERSON::behavior` edge hue (`#fbbf24`).
- The backend groups behavior payloads per tenant + link target, carries through sampled events (`behavior_samples`) and matched DIKs, and links each behavior node to every person node that shares a DIK.
- The UI legend highlights the new primitive, the selection panel surfaces event types, samples, DIKs, and record identifiers, and D3 treats behavior nodes as compact circles without DIK overlays.
- We derive the person→behavior edges by comparing normalized payload attributes per tenant (email, phone, etc.), falling back to DIK matches when entity types align, so behavior events still connect even when they were keyed under a different entity type.
- The demo dataset now emits one `behavior::<tenant>::<identity>::NN` record per recorded event, so every transaction/login/etc. shows up as an individual node rather than an inline list.
