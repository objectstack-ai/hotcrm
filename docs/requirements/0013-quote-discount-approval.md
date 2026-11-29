# REQ-0013: Quote discount approval — Submit for Review sends a deep discount to a sales manager

- **Status**: Shipped — hotcrm#2751.
- **Source**: Product owner (internal) — a defect measured on hosted HotCRM 6.6.0 (ObjectStack 18.6.0) on 2026-11-24, graded `priority:p1`; it is the real case the deferred #599 discount approval waited for.
- **Raised**: 2026-11-24
- **Disposition**: **B standard-enhancement** inside `revenue`.
- **Traceability**: card — hotcrm#2751 (ruling: card comment 7157473292, 2026-11-25; hold until the platform line lock: comment 7158163459; resumed on ObjectStack 19.0.0-next.2: comment 7247295054); changeset — `.changeset/2751-quote-discount-approval.md`; feature — `QUO-014` in `docs/feature-inventory.md`.

## Raw requirement (verbatim)

> 报价单点「提交审核」后状态变为「审核中」，提示「报价单 … 已提交审核」。但：
> 1. **没有审核人**：系统里没有这张报价的审批记录，「待我审批」里也看不到；用户问「这个单子现在谁在审批」，答案是没有人。
> 2. **自己就能放行**：任何有报价编辑权限的人（包括提交人自己）都能点「标记为已提交」「拒绝」「修订」。
> 3. **审核期间不锁定**：价格、折扣、明细在「审核中」照样能改、能保存。

The maintainer's ruling (2026-11-25, 「2751 同意，开始认领并处理这个任务」, on option A narrowed): approval when the quote's
discount or any line's is above **30 %**; no amount threshold; the sales-manager position approves and the submitter never
does; the quote and its lines are locked during approval; rejection returns the quote to Draft and approval lets it be
presented; the gate sits on the move to Presented on every path, the print flow included; built on the platform approval
process, no hand-written approval hook.

## Standard product analysis

**What existed.** `submit_quote_for_review` (`src/revenue/actions/quote.actions.ts`) patched `status: 'in_review'` and
nothing else, and `mark_quote_presented` required only that status and edit rights. No approval request was opened, no
Inbox held the quote, and no field said where its review stood. The only discount control was the 60 % ceiling
(`QUOTE_DISCOUNT_CEILING`), an invariant with no approval that unblocks it. #599 (2026-08-11) had deferred a discount
approval until a real case pulled it, suggesting 30 % beside the 60 % ceiling.

**What the platform offers.** An `approval` node in a `record_change` flow (`excludeSubmitter`, `lockRecord`,
`approvalStatusField`, `onEmptyApprovers`), as `opportunity_approval` uses; a `Field.summary` with `max` over the lines; a
script validation on the move into a status. On 18.6.0 `lockRecord` held the record but not its master-detail lines; from
ObjectStack 19 (`@objectstack/plugin-approvals` 19.0.0-next.2, `bindDetailRowLockHook`, objectstack#35755 and #37145) the
platform holds a locked record's master-detail lines too. The card waited for that release (AGENTS.md Scope rule 2).

## Disposition & rationale

**B — standard, inside `revenue`.** A discount that needs a manager's approval is a standard CPQ control every quoting
product ships, the defect hit the product owner on the hosted product, and it is pure metadata on the 19 pin: three fields,
one flow, one validation rule, the platform's lock.

## Product response

- `crm_quote` gains **Highest Line Discount %** (`max_line_discount`, a `max` roll-up of the lines' discount),
  **Discount Approval** (`discount_approval_status`: Not Required, Pending, Approved, Rejected — the approval node's mirror)
  and **Approved Discount %** (`approved_discount`, stamped on approval). All three are read-only.
- `quote_discount_approval` (`src/revenue/flows/quote-discount-approval.flow.ts`, `record-after-write`): a quote moved into,
  or created in, In Review with its discount or any line's above `QUOTE_DISCOUNT_APPROVAL_PERCENT` (30,
  `src/sales/objects/_thresholds.ts`) opens a request for the `crm_sales_manager` position, `excludeSubmitter`,
  `lockRecord`, `admin_rescue` when nobody else is on the bench. Approved stamps `approved_discount`; rejected or recalled
  returns the quote to Draft.
- `discount_approval_before_presented` on `crm_quote`: the move into Presented is refused for a quote above the line whose
  verdict is not Approved for at least its current discount — every door, the print flow included.
- While Discount Approval is Pending, Mark Presented, Reject and Revise are refused by the approval lock (`RECORD_LOCKED`),
  which is the control. They are also hidden while Pending (each action's `visible`, #2850, split out of this card), a
  courtesy only: called anyway, through the API for instance, the lock refuses them.
- The four locale packs, the docs site (`content/docs/(product)/sales/quotes*.mdx`, the automation table) and the in-app
  Revenue manual (`src/revenue/docs/crm_revenue_quotes*.md`) say so.

**Existing data.** Quotes keep their status. A quote already Presented is untouched (the gate is a transition gate). A
quote sitting In Review when this ships has no request; one above 30 % is refused at Mark Presented and is sent for
approval by Revise and Submit for Review. HotCRM's seed data has one In Review quote, at 15 %, which the gate does not reach.

## Acceptance

`test/quote-discount-approval.test.ts` pins the three symptoms — a request routed to the sales managers and in their Inbox;
the submitter unable to present, reject, revise or approve; the quote and its lines (the last line included) refused while
pending — each red on the pre-change `main` and green after; `test/flow-quote-print-presented.test.ts` pins the print path.
