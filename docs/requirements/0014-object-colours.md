# REQ-0014: Object colours — every object drawn on a tile of its own colour

- **Status**: Shipped — hotcrm#2748 (folds hotcrm#2733).
- **Source**: Maintainer (internal), in the hotcrm project thread.
- **Raised**: 2026-11-23
- **Disposition**: **B standard-enhancement** across every package.
- **Traceability**: cards — hotcrm#2748, hotcrm#2733; changeset — `.changeset/2748-object-colours.md`; feature — `ADM-016` in `docs/feature-inventory.md`; test — `test/object-colours.test.ts`.

## Raw requirement (verbatim)

> 最新的代码，对象和应用已经支持配置颜色，你开卡配置一下

## Standard product analysis

The console draws an object's icon as a white glyph on a rounded square of the object's `color`, one name from the
platform's closed palette (`OBJECT_COLORS` in `@objectstack/spec/data`: gray, blue, teal, green, amber, orange, red, pink,
purple, from ObjectStack 19). An object with no `color` is drawn `gray`, and the platform leaves the choice to the app
package (objectstack#36141). HotCRM declared no `color` on any object, so every sidebar, list header and record header read
in gray and a user could not tell a Lead from a Case at a glance. The six apps already carry their own
`branding.primaryColor`.

## Disposition & rationale

**B — standard.** Every customer sees the sidebar; a colour per object costs one key per object and changes no data,
permission or behaviour.

## Product response

Each object declares a `color`, by two rules:

1. **A module app's objects take its app's colour family** (hotcrm#2748): Service blue, Marketing pink, Order to Cash
   green, Project Delivery teal, Expenses purple — the palette names closest to each app's colour.
2. **In the Sales app sidebar, neighbours differ** (hotcrm#2733): the sidebar lists 14 objects, its own and those the
   revenue, o2c and service modules contribute, so with eight usable colours some repeat, but never side by side, for any
   persona's view of it; Lead, Account, Contact and Opportunity are four different colours; and no everyday object is
   red. Where #2748's table put every Sales object in orange and every revenue object in amber, this rule wins: an
   all-orange Sales group cannot tell its objects apart. Opportunity and Forecast keep the app's orange, the revenue
   quote and price objects keep amber, and the rest borrow the other hues. A line or child object takes its parent's colour, except Opportunity Products, which stay in the revenue amber.

## Acceptance

`test/object-colours.test.ts` pins both rules against the served Sales sidebar; `pnpm validate` accepts every `color`.
