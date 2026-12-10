---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: per AGENTS.md

Orders: the status changes only through the order's buttons, and a confirmed order goes back to Draft with a new **Back to Draft** button (#2716).

- **Status is read-only in the app.** FROM: Status could be changed on the order's form, in grid inline edit, by clicking a step of the record path or the highlight chip, and by dragging a card between columns on the Order Board. TO: none of these change it; **Confirm Order**, **Complete Order**, **Cancel Order** and **Back to Draft** are the only way a person moves an order. Imports and integrations through the API still set Status, held to the same allowed moves as before (ObjectStack `uiReadonly`). The **New Sales Order** dialog no longer shows Status either: every order a person creates in it starts as Draft (an order created through the API, by a person or an integration, can still be sent with a Status), so an order entered after the fact, already confirmed or completed, is created and then moved on with **Confirm Order** and **Complete Order** (#2960).
- **New: Back to Draft** on a Confirmed order (退回草稿 · Volver a Borrador · 下書きに戻す). It asks first: the lines and the amount unlock, the payment plan is kept, and until the order is confirmed again it is not counted in the account's Unpaid and Uninvoiced or in a multi-order contract's Order Amount. FROM: a confirmed order went back to Draft by editing Status on the form. TO: click Back to Draft. Same edit permission as the other order buttons; the allowed moves and every rule on the order are unchanged.
- **Messages point at the button.** The Confirm Order dialog and the refusals for changing a confirmed order's lines or amount, or deleting it, now say "click Back to Draft" instead of "move it back to Draft", in all four languages. The order docs and the in-app Orders manual say the same.
