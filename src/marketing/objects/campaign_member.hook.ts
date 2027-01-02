// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { BatchHookContext, Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * Campaign member hooks — the writers that make the trimmed lifecycle honest
 * (#597).
 *
 * `crm_campaign_member` was the app's clearest case of declared-but-inert
 * metadata: a seven-value engagement lifecycle and two tracker stamps, with the
 * enrollment flow writing `sent` and nothing writing anything else, ever. The
 * object trim removed the values no writer could reach; these three hooks are
 * the other half of that trade — they give every value that SURVIVED a writer
 * that actually runs.
 *
 * - `campaign_member_lifecycle` (before) — keeps `has_responded` /
 *   `response_date` in lockstep with `status`, whichever end a caller writes.
 * - `campaign_member_optout_sync` (after) — round-trips `unsubscribed` to the
 *   member's lead/contact `email_opt_out`.
 * - `campaign_member_metrics_refresh` (after) — recomputes the campaign's
 *   metric block on every membership change, which is what makes a live
 *   campaign show live numbers.
 *
 * - `campaign_member_enrollment_gate` (before) — refuses a user's own create
 *   of a member, or move of one, into a campaign that is not open or for a
 *   person who opted out of email: the enroll flows' two gates, held on the
 *   object for the doors that skip those flows (#2344).
 *
 * ## New members are taken a whole insert at a time (#3109)
 *
 * Enroll Members stores its people fifty to an insert. A rule that runs once a
 * record asked the database the same questions once a person, and recounted
 * the campaign once a person: about 70 statements each. So the gate, the
 * duplicate check and the recount each have two hooks: the one for new members
 * has `batch: true` and runs once an insert, whatever its size (one member is
 * a batch of one), and the one named `…_update` takes a member changed or
 * removed, as before. `batch: true` is for inserts only, and a lowered body
 * cannot share code with another, so each rule is written out in both.
 *
 * A refusal in a batch hook refuses the whole insert. A flow's list write
 * then stores that group of fifty one member at a time, so only the refused
 * person is left out; an import does the same.
 *
 * ⚠️ The recompute block below is written out here twice and three more times
 * beside `campaign.hook.ts`, deliberately: a sandboxed hook body cannot reach
 * module scope, so a shared import would stop the handler lowering to metadata
 * (see that file's header for the full reasoning). All five copies are
 * asserted character-identical by `test/campaign-member-lifecycle.test.ts`.
 */

/** What the gate refuses, one catalogue for its two hooks. */
const GATE_REFUSALS: Hook['refusals'] = {
  VALIDATION_FAILED: {
    message: 'The chosen campaign is not open for enrollment, or no longer exists: only a Planning or In Progress campaign takes members. Nobody was enrolled.',
    status: 400,
    params: ['campaign'],
    reasons: {
      named: {
        message: '{{campaign}} is not open for enrollment, or no longer exists: only a Planning or In Progress campaign takes members. Nobody was enrolled.',
      },
    },
  },
  FORBIDDEN: {
    message: '{{lead}} has opted out of email, so the lead was not added to the campaign.',
    status: 403,
    params: ['lead', 'contact'],
    reasons: {
      contact: { message: 'This contact has opted out of email, so the contact was not added to the campaign.' },
      contact_named: { message: '{{contact}} has opted out of email, so the contact was not added to the campaign.' },
    },
  },
};

/**
 * The enroll flows' two gates, on the object itself (#2344).
 *
 * `campaign_lead_member_enroll` and `campaign_contact_member_enroll` refuse a
 * campaign that is not Planning or In Progress (or no longer exists) and a
 * person with Email Opt Out ticked (#2336). Enroll Members and Add to Campaign
 * reach the insert only through them. A member created any other way did not:
 * the campaign's Campaign Members panel's **New**, a data import run as the
 * user, and `POST /api/v1/data/crm_campaign_member` all answered 201 on a
 * Completed campaign with an opted-out lead (measured on 18.2.0 at `0f17c6c`).
 * So this hook refuses the same two things on the object, for every user write.
 *
 * Why a `before*` hook and not something smaller, measured on 18.2.0:
 *
 *   - a `validations[]` rule sees only the member's own columns, and both
 *     gates read another record (the campaign's status, the person's flag);
 *   - there is no before-save flow trigger, so the flows' `end` refusals
 *     cannot be reused at the insert.
 *
 * What passes:
 *
 *   - system writes, which carry no `ctx.user` (this repo's system-write
 *     signal): the seed, an import run as system, and
 *     `campaign_lead_conversion_refresh`, whose promotion writes `status`
 *     alone and so is no enrollment either;
 *   - the enroll flows' own insert. It carries `ctx.provenance.flowRunId`
 *     (measured), but it is ⛔ deliberately not exempted on that mark: the
 *     flow has already checked the same two things a moment earlier, so this
 *     check answers the same and the insert goes through. Exempting every
 *     flow-run write would let the next flow that writes a member skip both
 *     gates, the same hole as before in a new place;
 *   - an edit that does not move the member, e.g. Mark Responded on a member
 *     of a Completed campaign, or Unsubscribed on a person who opted out.
 *
 * An edit that MOVES a member (a new campaign, Lead or Contact) is a new
 * enrollment, so it is checked like a create, on the record it would become.
 *
 * Reads run as the caller, as the flows' reads do: `crm_campaign` is
 * `public_read`, and a person the caller cannot read passes here as it passes
 * there.
 *
 * The codes follow the house refusal envelope (`src/sales/objects/_refusal.ts`):
 *
 *   - a campaign that is not open: `VALIDATION_FAILED` / 400. The campaign
 *     lookup's own `lookupFilters` already declare only Planning and In
 *     Progress campaigns as values for this field, so a closed one is a
 *     submitted value the object's own rules reject;
 *   - an opted-out person: `FORBIDDEN` / 403, a compliance flag that
 *     prohibits the write outright, the code `task_do_not_call_guard` and
 *     `event_do_not_call_guard` give Do Not Call, its phone-side twin.
 *
 * ⚠️ TWO COPIES, HELD TOGETHER BY A TEST. The open statuses, the `=== true`
 * opt-out reading and the three sentences are written out here and again as
 * CEL and templates in `src/marketing/flows/campaign-member-enroll.flow.ts`. A
 * lowered body cannot import, and a flow edge cannot call a hook, so they
 * cannot share one source. `test/campaign-member-direct-create-gates.test.ts`
 * drives both doors over every campaign status the object declares and both
 * opt-out states, and fails when their verdicts or their sentences part ways.
 * The English sentences are the flows' own; the flows' translations do not
 * reach a hook refusal, which 18.2.0 gives no translation key.
 */
const campaignMemberEnrollmentGate: Hook = {
  name: 'campaign_member_enrollment_gate',
  object: 'crm_campaign_member',
  events: ['beforeInsert'],
  batch: true,
  priority: 100,
  description: 'Refuse a user enrolling a person in a campaign that is not open, or a person who opted out of email.',
  refusals: GATE_REFUSALS,
  handler: async (ctx: BatchHookContext<'crm_campaign_member', 'beforeInsert'>) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    if (!ctx.user?.id) return;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const members = ctx.records.map((record) => record.input as Record<string, unknown>);
    const idOf = (value: unknown): string => (typeof value === 'string' ? value : '');
    const idsOf = (key: string): string[] => [...new Set(members.map((member) => idOf(member[key])).filter(Boolean))];

    // Each record the new members name, read once for all of them.
    const campaignIds = idsOf('crm_campaign');
    const leadIds = idsOf('crm_lead');
    const contactIds = idsOf('crm_contact');
    const campaigns = campaignIds.length > 0
      ? await api.object('crm_campaign').find({
        where: { id: { $in: campaignIds } }, fields: ['id', 'status', 'name'], top: campaignIds.length,
      })
      : [];
    const leads = leadIds.length > 0
      ? await api.object('crm_lead').find({
        where: { id: { $in: leadIds } }, fields: ['id', 'first_name', 'last_name', 'email_opt_out'], top: leadIds.length,
      })
      : [];
    const contacts = contactIds.length > 0
      ? await api.object('crm_contact').find({
        where: { id: { $in: contactIds } }, fields: ['id', 'full_name', 'email_opt_out'], top: contactIds.length,
      })
      : [];

    for (const member of members) {
      const [campaignId, leadId, contactId] = [idOf(member.crm_campaign), idOf(member.crm_lead), idOf(member.crm_contact)];
      // The campaign first, as the flows check it first. A blank campaign is
      // the required field's to refuse; an id that names no campaign is
      // refused here, as the flows refuse it.
      if (campaignId) {
        const campaign = campaigns.find((row) => row.id === campaignId);
        const status = campaign && typeof campaign.status === 'string' ? campaign.status : '';
        if (status !== 'planning' && status !== 'in_progress') {
          // The campaign as its title names it: the name alone (#2369 row 10).
          const title = campaign && typeof campaign.name === 'string' && campaign.name !== ''
            ? campaign.name
            : 'The chosen campaign';
          throw Object.assign(refuse(
            `${title} is not open for enrollment, or no longer exists: only a Planning or In Progress campaign takes members. Nobody was enrolled.`,
            'VALIDATION_FAILED',
            400,
          ), campaign && typeof campaign.name === 'string' && campaign.name !== '' ? { reason: 'named', params: { campaign: campaign.name } } : {});
        }
      }

      // Then the person. Refused only on a stored `true`, as the flows read it.
      if (leadId) {
        const lead = leads.find((row) => row.id === leadId);
        if (lead?.email_opt_out === true) {
          // The lead as `full_name` names it. That field was a formula until
          // #2703, which a lowered body could not read, so the rule of `personNameSource`
          // (`src/sales/objects/_person-name.ts`) is written out: a CJK family
          // name comes first, with no space (#2431, 「张伟」 not 「伟 张」);
          // `test/person-name-order.test.ts` holds this literal equal to it.
          const [given, family] = [lead.first_name, lead.last_name]
            .map((part) => (typeof part === 'string' ? part.trim() : ''));
          const person = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
            ? `${family}${given}`
            : [given, family].filter(Boolean).join(' ');
          throw Object.assign(refuse(
            `${person} has opted out of email, so the lead was not added to the campaign.`,
            'FORBIDDEN',
            403,
          ), { params: { lead: person } });
        }
      }
      if (contactId) {
        const contact = contacts.find((row) => row.id === contactId);
        if (contact?.email_opt_out === true) {
          const name = typeof contact.full_name === 'string' && contact.full_name !== ''
            ? contact.full_name
            : 'This contact';
          throw Object.assign(refuse(
            `${name} has opted out of email, so the contact was not added to the campaign.`,
            'FORBIDDEN',
            403,
          ), typeof contact.full_name === 'string' && contact.full_name !== '' ? { reason: 'contact_named', params: { contact: contact.full_name } } : { reason: 'contact' });
        }
      }
    }
  },
};

/** The gate on a member moved to another campaign, Lead or Contact: the note is above. */
const campaignMemberEnrollmentGateUpdate: Hook = {
  name: 'campaign_member_enrollment_gate_update',
  object: 'crm_campaign_member',
  events: ['beforeUpdate'],
  priority: 100,
  description: 'Refuse a user moving a member to a campaign that is not open, or to a person who opted out of email.',
  refusals: GATE_REFUSALS,
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    if (!ctx.user?.id) return;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const input = ctx.input ?? {};
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const idOf = (value: unknown): string => (typeof value === 'string' ? value : '');

    // An update enrolls only when it moves the member. A key the write does
    // not carry, or carries unchanged (an edit form re-sends every field),
    // moves nothing.
    const moves = ['crm_campaign', 'crm_lead', 'crm_contact'].some(
      (key) => key in input && idOf(input[key]) !== idOf(previous[key]),
    );
    if (!moves) return;
    const pick = (key: string): string => idOf(key in input ? input[key] : previous[key]);
    const campaignId = pick('crm_campaign');
    const leadId = pick('crm_lead');
    const contactId = pick('crm_contact');

    // The campaign first, as the flows check it first. A blank campaign is
    // the required field's to refuse; an id that names no campaign is
    // refused here, as the flows refuse it.
    if (campaignId) {
      const campaign = await api.object('crm_campaign').findOne({
        where: { id: campaignId }, fields: ['id', 'status', 'name'],
      });
      const status = campaign && typeof campaign.status === 'string' ? campaign.status : '';
      if (status !== 'planning' && status !== 'in_progress') {
        // The campaign as its title names it: the name alone (#2369 row 10).
        const title = campaign && typeof campaign.name === 'string' && campaign.name !== ''
          ? campaign.name
          : 'The chosen campaign';
        throw Object.assign(refuse(
          `${title} is not open for enrollment, or no longer exists: only a Planning or In Progress campaign takes members. Nobody was enrolled.`,
          'VALIDATION_FAILED',
          400,
        ), campaign && typeof campaign.name === 'string' && campaign.name !== '' ? { reason: 'named', params: { campaign: campaign.name } } : {});
      }
    }

    // Then the person. Refused only on a stored `true`, as the flows read it.
    if (leadId) {
      const lead = await api.object('crm_lead').findOne({
        where: { id: leadId }, fields: ['id', 'first_name', 'last_name', 'email_opt_out'],
      });
      if (lead?.email_opt_out === true) {
        // The lead as `full_name` names it. That field was a formula until
        // #2703, which a lowered body could not read, so the rule of `personNameSource`
        // (`src/sales/objects/_person-name.ts`) is written out: a CJK family
        // name comes first, with no space (#2431, 「张伟」 not 「伟 张」);
        // `test/person-name-order.test.ts` holds this literal equal to it.
        const [given, family] = [lead.first_name, lead.last_name]
          .map((part) => (typeof part === 'string' ? part.trim() : ''));
        const person = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
          ? `${family}${given}`
          : [given, family].filter(Boolean).join(' ');
        throw Object.assign(refuse(
          `${person} has opted out of email, so the lead was not added to the campaign.`,
          'FORBIDDEN',
          403,
        ), { params: { lead: person } });
      }
    }
    if (contactId) {
      const contact = await api.object('crm_contact').findOne({
        where: { id: contactId }, fields: ['id', 'full_name', 'email_opt_out'],
      });
      if (contact?.email_opt_out === true) {
        const name = typeof contact.full_name === 'string' && contact.full_name !== ''
          ? contact.full_name
          : 'This contact';
        throw Object.assign(refuse(
          `${name} has opted out of email, so the contact was not added to the campaign.`,
          'FORBIDDEN',
          403,
        ), typeof contact.full_name === 'string' && contact.full_name !== '' ? { reason: 'contact_named', params: { contact: contact.full_name } } : { reason: 'contact' });
      }
    }
  },
};

/**
 * Keep the response summary fields honest, on every write path.
 *
 * There are two ways a member becomes "responded" and they must not disagree:
 * the `mark_responded` action and a marketer flipping `status` on the record
 * detail page. Both write `status` and nothing else — the action's whole patch
 * is `{ status: 'responded' }` — so this hook is what stamps `has_responded` and
 * `response_date` on either path. Without it, a member reads `Responded` on the
 * status badge and `Has Responded: false` two rows below it, and
 * `test/seed-consistency.test.ts`'s "track the responded status exactly"
 * contract holds for seeded rows while runtime rows drift out of it.
 *
 * `converted` counts as responded too: a member cannot convert without having
 * responded first, and `has_responded` is the "did this person ever engage"
 * flag the response surfaces filter on. Because it means EVER, a responded
 * member who later unsubscribes keeps it (#2365); only a reset to `sent`
 * clears it, and the campaign's `num_responses` counts this flag.
 */
const campaignMemberLifecycle: Hook = {
  name: 'campaign_member_lifecycle',
  object: 'crm_campaign_member',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 200,
  description: 'Keep has_responded / response_date in lockstep with the member status.',
  handler: async (ctx: HookContext) => {
    // D3 stand-down: a predicate update has ONE payload for every matched row,
    // so the `ctx.previous`-conditioned writes below would land on rows that
    // did not earn them — refused as a diverging key set, or stored silently
    // from the last row. Full account and the measurement: `forecast.hook.ts`.
    if (ctx.event === 'beforeUpdate' && ctx.dispatch?.mode === 'per-row') return;

    const { input } = ctx;
    const previous = ctx.previous;
    const status =
      (typeof input.status === 'string' && input.status) ||
      (typeof previous?.status === 'string' ? (previous.status as string) : undefined);
    if (!status) return;

    // The responded set is spelled INLINE, not lifted to a module constant: a
    // sandboxed body cannot reach module scope, and a handler that reads one
    // stops lowering to metadata (see `campaign.hook.ts`'s header).
    const responded = status === 'responded' || status === 'converted';
    const priorStatus = typeof previous?.status === 'string' ? (previous.status as string) : '';
    const wasResponded = priorStatus === 'responded' || priorStatus === 'converted';

    if (responded) {
      input.has_responded = true;
      // Stamp a response date only when the member is CROSSING into a responded
      // state and does not already carry one. Re-stamping on every later edit
      // would quietly move the response date forward each time somebody touched
      // the row, and response-time reporting reads this column.
      const existing = input.response_date ?? previous?.response_date;
      if (!wasResponded && (existing === undefined || existing === null || existing === '')) {
        input.response_date = new Date().toISOString();
      }
      return;
    }

    // Moving BACK to `sent` (a mis-click corrected, or a member reset for a
    // re-send) clears the summary with it: `sent` means "never engaged", and
    // `has_responded: true` left on a `sent` member is the same disagreement in
    // the other direction. A move to `unsubscribed` is NOT a move back (#2365,
    // ruled D4): the person did respond, and opting out afterwards does not
    // undo that, so the flag and the original `response_date` stay — and the
    // campaign's `num_responses`, which counts the flag, does not drop on every
    // unsubscribe. A member that responded, unsubscribed and is then reset to
    // `sent` is cleared too, hence the check on the stored flag.
    const hadResponse = wasResponded || previous?.has_responded === true;
    if (status === 'sent' && hadResponse && typeof input.status === 'string') {
      input.has_responded = false;
      input.response_date = null;
      return;
    }
    if (ctx.event === 'beforeInsert' && input.has_responded === undefined) {
      input.has_responded = false;
    }
  },
};

/**
 * Round-trip `unsubscribed` to the person's `email_opt_out`.
 *
 * This closes a loop the app already had one half of: `campaign_enrollment`
 * filters on `email_opt_out: false`, and the `send_email` action hides itself
 * on an opted-out contact — but NOTHING ever set the flag, so honouring it was
 * a promise about a column no user action could reach. Unsubscribing a member
 * marked the junction row and left the person enrollable by the very next
 * campaign, which is the failure mode an opt-out exists to prevent.
 *
 * Deliberately one-directional: member `unsubscribed` ⇒ person opted out.
 * The reverse (person opts out ⇒ close their open memberships) is NOT done
 * here — a past campaign's membership is a historical record, and rewriting it
 * would falsify what happened at the time.
 *
 * `async` + `onError: 'log'`: the member write is the user's action and must
 * not fail because the lead row is locked or gone. A missed sync is recovered
 * by the next unsubscribe; a rejected write loses the unsubscribe itself.
 *
 * `runAs: 'system'` (#2014, AGENTS.md rule 9). Members are worked by
 * marketing, and a contact is a master-detail child of its account, which a
 * marketing user may not edit — so the contact write was refused ("requires
 * edit access to its master record"), logged and swallowed, and the person
 * stayed enrollable by the next campaign. An unsubscribe has to reach the
 * person whoever recorded it, so the hook elevates; the member write stays the
 * caller's, and `updated_by` on the person still names them. Organization
 * (rule 10): it writes only the lead / contact the triggering member row
 * names, and the elevated `ctx.api` keeps the trigger's tenant.
 */
const campaignMemberOptOutSync: Hook = {
  name: 'campaign_member_optout_sync',
  object: 'crm_campaign_member',
  events: ['afterInsert', 'afterUpdate'],
  priority: 300,
  async: true,
  onError: 'log',
  runAs: 'system',
  description: 'Sync an unsubscribed member back to the lead/contact email_opt_out flag.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const { input } = ctx;
    const previous = ctx.previous;
    if (input?.status !== 'unsubscribed') return;
    // Already unsubscribed ⇒ already synced. Re-running would be harmless
    // (the write is idempotent) but it would also re-open a row on every
    // unrelated edit of an unsubscribed member.
    if (previous?.status === 'unsubscribed') return;

    const leadId =
      (typeof input?.crm_lead === 'string' && input.crm_lead) ||
      (typeof previous?.crm_lead === 'string' ? (previous.crm_lead as string) : undefined);
    const contactId =
      (typeof input?.crm_contact === 'string' && input.crm_contact) ||
      (typeof previous?.crm_contact === 'string' ? (previous.crm_contact as string) : undefined);

    // Exactly one of the two is set — `lead_or_contact_required` on the object
    // guarantees at least one, and the enrollment writers never set both. Both
    // branches run anyway rather than an if/else, so a row that somehow carries
    // both still opts out both people instead of half of them.
    if (leadId) {
      await api.object('crm_lead').update(
        { id: leadId, email_opt_out: true },
        { where: { id: leadId } },
      );
    }
    if (contactId) {
      await api.object('crm_contact').update(
        { id: contactId, email_opt_out: true },
        { where: { id: contactId } },
      );
    }
  },
};

/**
 * Recompute the campaign's metric block on every membership change.
 *
 * THIS is the hook the "metrics are live" acceptance criterion rests on:
 * enrolling a member, marking one responded, or removing one moves
 * `num_sent` / `num_responses` / `num_leads` / `num_converted_leads`
 * immediately — no waiting for the campaign to reach `completed`, which is
 * what the removed `campaign_snapshot_metrics` made everyone wait for.
 *
 * Both sides on update: moving a member between campaigns has to decrement the
 * old campaign as well as increment the new one.
 *
 * New members are counted once an insert, inside it, by the hook with
 * `batch: true` (#3109): whoever adds them finds the campaign's numbers
 * already right. A change or a removal is counted in the background, as it was.
 *
 * Runs still overlap (two people adding to one campaign, or an edit meanwhile),
 * so the recompute writes, reads again, and writes again until its reading
 * holds still (#2816): otherwise a run that read before the other's members
 * landed could leave the campaign short. `campaign.hook.ts`'s header has the
 * measurement and why no platform mechanism replaces it.
 *
 * No loop: this writes `crm_campaign`, and the campaign-side refresh only fires
 * on a `status` transition, which a metric-only write does not carry.
 *
 * `runAs: 'system'` (#2014, AGENTS.md rule 9). A rollup must not depend on who
 * fired it. Run as a marketing user, the recompute counted only the deals that
 * user may see — a Private won deal is its owner's alone — and wrote the
 * smaller numbers over the right ones: measured, `num_won_opportunities` 2 → 1
 * and `actual_revenue` 1,100 → 100 the moment a marketer enrolled a member.
 * Elevated, every member write recomputes the same campaign the same way; the
 * member write itself stays the caller's. Organization (rule 10): every read
 * is keyed to the triggering member's campaign (and the leads that campaign's
 * members name), and the elevated `ctx.api` keeps the trigger's tenant.
 */
const campaignMemberMetricsRefresh: Hook = {
  name: 'campaign_member_metrics_refresh',
  object: 'crm_campaign_member',
  events: ['afterInsert'],
  batch: true,
  priority: 800,
  runAs: 'system',
  description: 'Recompute the campaign metric block once for all members an insert adds.',
  handler: async (ctx: BatchHookContext<'crm_campaign_member', 'afterInsert'>) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    // Sorted: the recount holds each campaign's row until the insert is stored,
    // and two inserts naming the same two campaigns in opposite order would
    // otherwise wait for each other.
    const campaignIds = [...new Set(ctx.records.map((record) => (record.input as Record<string, unknown>).crm_campaign))]
      .filter((id): id is string => typeof id === 'string' && id !== '')
      .sort();
    // A batch hook takes no `onError: 'log'`, so the failure is caught here: it
    // is logged, the members stay, and the next change recounts. That holds only
    // for a failure outside the database. A statement PostgreSQL refuses ends
    // the whole insert, whatever is caught here: no member is stored, and
    // whoever adds them gets an error.
    try {
      for (const id of campaignIds) {
        // ── recompute ── identical in all five refresh hooks; see the header.
        // It converges rather than writing once (#2816): these runs are async
        // and overlap, so a run that read before a later change can write last.
        // Each run writes, then reads again, and writes again while the reading
        // still moves, so the last write is always one checked after it landed.
        let metricsWritten = '';
        for (let pass = 0; pass < 10; pass += 1) {
          const memberRows = await api.object('crm_campaign_member').find({
            where: { crm_campaign: id }, fields: ['crm_lead', 'has_responded'], top: 5000,
          });
          const leadIds = Array.from(new Set(
            memberRows.map((r) => (typeof r.crm_lead === 'string' ? r.crm_lead : '')).filter(Boolean),
          ));
          const convertedLeads = leadIds.length > 0
            ? await api.object('crm_lead').count({ where: { id: { $in: leadIds }, is_converted: true } })
            : 0;
          const numOpportunities = await api.object('crm_opportunity').count({ where: { crm_campaign: id } });
          const numWon = await api.object('crm_opportunity').count({ where: { crm_campaign: id, stage: 'closed_won' } });
          const wonRows = await api.object('crm_opportunity').find({
            where: { crm_campaign: id, stage: 'closed_won' }, fields: ['amount'], top: 5000,
          });
          const actualRevenue = wonRows.reduce(
            (sum, row) => sum + (typeof row.amount === 'number' ? row.amount : Number(row.amount) || 0), 0,
          );
          const metrics = {
            num_sent: memberRows.length,
            num_responses: memberRows.filter((r) => r.has_responded === true).length,
            num_leads: leadIds.length,
            num_converted_leads: convertedLeads,
            num_opportunities: numOpportunities,
            num_won_opportunities: numWon,
            actual_revenue: actualRevenue,
          };
          const reading = JSON.stringify(metrics);
          if (reading === metricsWritten) break;
          await api.object('crm_campaign').update({ id, ...metrics }, { where: { id } });
          metricsWritten = reading;
        }
        // ── /recompute ──
      }
    } catch (err) {
      ctx.log?.error('campaign_member_metrics_refresh: the campaign was not recounted', { campaigns: campaignIds, error: String(err) });
    }
  },
};

/** The recount after a member is changed, moved or removed, in the background: the note is above. */
const campaignMemberMetricsRefreshUpdate: Hook = {
  name: 'campaign_member_metrics_refresh_update',
  object: 'crm_campaign_member',
  events: ['afterUpdate', 'afterDelete'],
  priority: 800,
  async: true,
  onError: 'log',
  runAs: 'system',
  description: 'Recompute the campaign metric block live whenever its membership changes.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const { input } = ctx;
    const previous = ctx.previous;
    const campaignIds = Array.from(new Set([
      typeof input?.crm_campaign === 'string' ? input.crm_campaign : '',
      typeof previous?.crm_campaign === 'string' ? (previous.crm_campaign as string) : '',
    ].filter(Boolean)));
    for (const id of campaignIds) {
      // ── recompute ── identical in all five refresh hooks; see the header.
      // It converges rather than writing once (#2816): these runs are async
      // and overlap, so a run that read before a later change can write last.
      // Each run writes, then reads again, and writes again while the reading
      // still moves, so the last write is always one checked after it landed.
      let metricsWritten = '';
      for (let pass = 0; pass < 10; pass += 1) {
        const memberRows = await api.object('crm_campaign_member').find({
          where: { crm_campaign: id }, fields: ['crm_lead', 'has_responded'], top: 5000,
        });
        const leadIds = Array.from(new Set(
          memberRows.map((r) => (typeof r.crm_lead === 'string' ? r.crm_lead : '')).filter(Boolean),
        ));
        const convertedLeads = leadIds.length > 0
          ? await api.object('crm_lead').count({ where: { id: { $in: leadIds }, is_converted: true } })
          : 0;
        const numOpportunities = await api.object('crm_opportunity').count({ where: { crm_campaign: id } });
        const numWon = await api.object('crm_opportunity').count({ where: { crm_campaign: id, stage: 'closed_won' } });
        const wonRows = await api.object('crm_opportunity').find({
          where: { crm_campaign: id, stage: 'closed_won' }, fields: ['amount'], top: 5000,
        });
        const actualRevenue = wonRows.reduce(
          (sum, row) => sum + (typeof row.amount === 'number' ? row.amount : Number(row.amount) || 0), 0,
        );
        const metrics = {
          num_sent: memberRows.length,
          num_responses: memberRows.filter((r) => r.has_responded === true).length,
          num_leads: leadIds.length,
          num_converted_leads: convertedLeads,
          num_opportunities: numOpportunities,
          num_won_opportunities: numWon,
          actual_revenue: actualRevenue,
        };
        const reading = JSON.stringify(metrics);
        if (reading === metricsWritten) break;
        await api.object('crm_campaign').update({ id, ...metrics }, { where: { id } });
        metricsWritten = reading;
      }
      // ── /recompute ──
    }
  },
};

/** What the duplicate check refuses, one catalogue for its two hooks. */
const UNIQUE_REFUSALS: Hook['refusals'] = {
  DUPLICATE_VALUE: {
    message: '{{ person }} is already a member of {{ campaign }}. Open that membership instead of adding another.',
    status: 409,
    params: ['person', 'campaign'],
  },
};

/**
 * One membership per person per campaign, whichever door writes it (#2498).
 *
 * Enroll Members and Add to Campaign skip a person already on the campaign
 * (`campaign_lead_member_enroll` / `campaign_contact_member_enroll`), but the
 * object held no such rule, so the campaign's Campaign Members panel's
 * **New**, an import and `POST /api/v1/data/crm_campaign_member` each answered
 * 201 for the same lead twice (measured on 18.5.0 at `079228a`). Every count
 * the campaign shows counts member rows, so a duplicate halved the response
 * rate and doubled the email.
 *
 * Two layers, measured on 18.5.0:
 *
 *   - this hook refuses a second member for the same lead, or the same contact,
 *     in the same campaign, naming the person and the campaign (409
 *     `DUPLICATE_VALUE`, declared in `refusals` so a zh-CN, ja-JP or es-ES
 *     caller reads it in their language). It runs on every write, system
 *     writes included, on an insert and on an edit that moves a member;
 *   - the object's two `unique: 'organization'` indexes catch the one case a
 *     hook cannot, two adds racing past this read at once. On its own the
 *     index answers 409 `UNIQUE_VIOLATION` naming the columns ("A record with
 *     the same Campaign, Lead already exists"), not the person or the campaign,
 *     which is why the hook answers first.
 *
 * A lead and a contact are separate people here: the same human added once as
 * a lead and once as a contact holds two memberships, as the enroll flows
 * count them.
 *
 * Rows already stored: the hook judges only the write in hand, so a tenant
 * that already holds duplicates keeps them, edits them as before, and only a
 * NEW duplicate is refused. The platform builds the unique index only over
 * rows that obey it: over existing duplicates it logs the conflicting groups
 * and leaves that index unbuilt until they are removed (`os migrate plan`
 * lists them, ADR-0120 D4). The install or upgrade itself is not refused.
 */
const campaignMemberUnique: Hook = {
  name: 'campaign_member_unique',
  object: 'crm_campaign_member',
  events: ['beforeInsert'],
  batch: true,
  priority: 150,
  description: 'Refuse a second membership for the same lead or contact in the same campaign, naming both.',
  refusals: UNIQUE_REFUSALS,
  handler: async (ctx: BatchHookContext<'crm_campaign_member', 'beforeInsert'>) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const idOf = (value: unknown): string => {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    };
    const added = ctx.records.map((record) => record.input as Record<string, unknown>)
      .map((input) => ({ campaignId: idOf(input.crm_campaign), leadId: idOf(input.crm_lead), contactId: idOf(input.crm_contact) }))
      .filter((member) => member.campaignId && (member.leadId || member.contactId));
    if (added.length === 0) return;
    // A member is its lead's when it names one, as the two unique indexes read
    // it. Who is there already is read once a side for all the new members.
    const keyOf = (campaign: unknown, side: string, person: unknown): string => [idOf(campaign), side, idOf(person)].join('|');
    const campaignIds = [...new Set(added.map((member) => member.campaignId))];
    const leadIds = [...new Set(added.map((member) => member.leadId).filter(Boolean))];
    const contactIds = [...new Set(added.filter((member) => !member.leadId).map((member) => member.contactId))];
    const taken = new Set<string>();
    if (leadIds.length > 0) {
      const rows = await api.object('crm_campaign_member').find({
        where: { crm_campaign: { $in: campaignIds }, crm_lead: { $in: leadIds } }, fields: ['id', 'crm_campaign', 'crm_lead'], top: 5000,
      });
      for (const row of rows) taken.add(keyOf(row.crm_campaign, 'lead', row.crm_lead));
    }
    if (contactIds.length > 0) {
      const rows = await api.object('crm_campaign_member').find({
        where: { crm_campaign: { $in: campaignIds }, crm_contact: { $in: contactIds } }, fields: ['id', 'crm_campaign', 'crm_contact'], top: 5000,
      });
      for (const row of rows) taken.add(keyOf(row.crm_campaign, 'contact', row.crm_contact));
    }
    // The first one already there, or named twice in this very insert.
    const again = added.find((member) => {
      const key = member.leadId ? keyOf(member.campaignId, 'lead', member.leadId) : keyOf(member.campaignId, 'contact', member.contactId);
      if (taken.has(key)) return true;
      taken.add(key);
      return false;
    });
    if (!again) return;
    const { campaignId, leadId, contactId } = again;

    let person = '';
    if (leadId) {
      // The lead as its stored `full_name` names it, as the contact below
      // (#3008: composing `first last` here wrote 「伟 张」 for 张伟). A row
      // saved before #2703 and not yet filled holds it NULL; that row falls
      // back to the parts in the order of `personNameSource`
      // (`src/sales/objects/_person-name.ts`), written out because a lowered
      // body cannot import it — a CJK family name first, with no space;
      // `test/person-name-order.test.ts` holds this literal equal to it.
      const lead = await api.object('crm_lead').findOne({
        where: { id: leadId }, fields: ['id', 'full_name', 'first_name', 'last_name'],
      });
      if (typeof lead?.full_name === 'string' && lead.full_name !== '') {
        person = lead.full_name;
      } else {
        const [given, family] = [lead?.first_name, lead?.last_name]
          .map((part) => (typeof part === 'string' ? part.trim() : ''));
        person = (/^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
          ? `${family}${given}`
          : [given, family].filter(Boolean).join(' ')) || 'This lead';
      }
    } else {
      const contact = await api.object('crm_contact').findOne({ where: { id: contactId }, fields: ['id', 'full_name'] });
      person = typeof contact?.full_name === 'string' && contact.full_name !== '' ? contact.full_name : 'This contact';
    }
    const campaign = await api.object('crm_campaign').findOne({ where: { id: campaignId }, fields: ['id', 'name'] });
    // The campaign as its title names it: the name alone (#2369 row 10).
    const title = typeof campaign?.name === 'string' && campaign.name !== '' ? campaign.name : 'this campaign';
    const err = new Error(`${person} is already a member of ${title}. Open that membership instead of adding another.`) as Error & {
      code: string;
      params: Record<string, string>;
    };
    err.code = 'DUPLICATE_VALUE';
    err.params = { person, campaign: title };
    throw err;
  },
};

/** The same rule on an edit that moves a member: the note is above. */
const campaignMemberUniqueUpdate: Hook = {
  name: 'campaign_member_unique_update',
  object: 'crm_campaign_member',
  events: ['beforeUpdate'],
  priority: 150,
  description: 'Refuse moving a member onto a lead or contact the campaign already has, naming both.',
  refusals: UNIQUE_REFUSALS,
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const input = ctx.input ?? {};
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const idOf = (value: unknown): string => {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    };
    // An edit is judged only when it moves the member: a key the write does
    // not carry, or carries unchanged (an edit form re-sends every field),
    // moves nothing, so an existing duplicate stays editable.
    const moves = ['crm_campaign', 'crm_lead', 'crm_contact'].some(
      (key) => key in input && idOf(input[key]) !== idOf(previous[key]),
    );
    if (!moves) return;
    const pick = (key: string): string => idOf(key in input ? input[key] : previous[key]);
    const campaignId = pick('crm_campaign');
    const leadId = pick('crm_lead');
    const contactId = pick('crm_contact');
    if (!campaignId || (!leadId && !contactId)) return;
    const selfId = idOf(previous.id ?? input.id);
    const where = leadId ? { crm_campaign: campaignId, crm_lead: leadId } : { crm_campaign: campaignId, crm_contact: contactId };
    const twins = (await api.object('crm_campaign_member').find({ where, fields: ['id'], top: 2 }))
      .filter((m) => idOf(m.id) !== selfId);
    if (twins.length === 0) return;

    let person = '';
    if (leadId) {
      // The lead as its stored `full_name` names it, as the contact below
      // (#3008: composing `first last` here wrote 「伟 张」 for 张伟). A row
      // saved before #2703 and not yet filled holds it NULL; that row falls
      // back to the parts in the order of `personNameSource`
      // (`src/sales/objects/_person-name.ts`), written out because a lowered
      // body cannot import it — a CJK family name first, with no space;
      // `test/person-name-order.test.ts` holds this literal equal to it.
      const lead = await api.object('crm_lead').findOne({
        where: { id: leadId }, fields: ['id', 'full_name', 'first_name', 'last_name'],
      });
      if (typeof lead?.full_name === 'string' && lead.full_name !== '') {
        person = lead.full_name;
      } else {
        const [given, family] = [lead?.first_name, lead?.last_name]
          .map((part) => (typeof part === 'string' ? part.trim() : ''));
        person = (/^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
          ? `${family}${given}`
          : [given, family].filter(Boolean).join(' ')) || 'This lead';
      }
    } else {
      const contact = await api.object('crm_contact').findOne({ where: { id: contactId }, fields: ['id', 'full_name'] });
      person = typeof contact?.full_name === 'string' && contact.full_name !== '' ? contact.full_name : 'This contact';
    }
    const campaign = await api.object('crm_campaign').findOne({ where: { id: campaignId }, fields: ['id', 'name'] });
    // The campaign as its title names it: the name alone (#2369 row 10).
    const title = typeof campaign?.name === 'string' && campaign.name !== '' ? campaign.name : 'this campaign';
    const err = new Error(`${person} is already a member of ${title}. Open that membership instead of adding another.`) as Error & {
      code: string;
      params: Record<string, string>;
    };
    err.code = 'DUPLICATE_VALUE';
    err.params = { person, campaign: title };
    throw err;
  },
};

export default [
  campaignMemberEnrollmentGate,
  campaignMemberEnrollmentGateUpdate,
  campaignMemberUnique,
  campaignMemberUniqueUpdate,
  campaignMemberLifecycle,
  campaignMemberOptOutSync,
  campaignMemberMetricsRefresh,
  campaignMemberMetricsRefreshUpdate,
];
