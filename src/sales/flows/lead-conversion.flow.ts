// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { personName, personNameSource } from '../objects/_person-name';
type Flow = Automation.Flow;

/**
 * The proposed Opportunity Name: "<company> – <need type label>", or
 * "<company> – <conversion date>" when the lead carries no need type (#2243).
 * The company alone named every deal of an account the same, so a new deal
 * could not be told from the account's others in its Related list or a picker.
 *
 * The LABEL, not the stored value, and in the language of the rep converting
 * (#3043): the request's own, else the organization's Localization setting.
 * The flow cannot look a label up itself. Measured on 19.0.0, its CEL carries
 * neither a locale nor option labels. So it reads the lead's
 * `need_type_label`, a formula the data engine answers in the language this
 * run was started in, from the field's own options and the translation packs.
 * A notice cannot use that route (`_option-labels.ts`): a schedule reads as
 * the system, for recipients of several languages. Others read this name too,
 * but the rep sees the proposal, can edit it and submits it as their own, so it
 * is written in the rep's language.
 * ⛔ Never a table of labels here: it would lose an option an overlay adds.
 *
 * `label()` answers a stored value the field no longer offers with that value
 * itself, which is no name for a deal, so a label equal to the stored value
 * falls back to the date, like an empty one. The two cannot be told apart, so
 * an option added with a label equal to its value gives the date as well.
 */
const OPPORTUNITY_NAME_DEFAULT = cel`leadRecord.company + ' – ' + (has(leadRecord.need_type_label) && !isBlank(leadRecord.need_type_label) && leadRecord.need_type_label != leadRecord.need_type ? leadRecord.need_type_label : isoDate(today()))`;

/** Lead Conversion — multi-step screen flow to convert qualified leads */
export const LeadConversionFlow: Flow = {
  name: 'lead_conversion',
  label: 'Lead Conversion Process',
  description: 'Automated flow to convert qualified leads to accounts, contacts, and opportunities',
  type: 'screen',
  status: 'active',

  variables: [
    // Named `recordId` to match the console's flow-action invocation contract:
    // POST /automation/:name/trigger sends { recordId, objectName } and the
    // dispatcher exposes them as params.recordId / params.crmLeadId. A custom
    // name like `leadId` never gets seeded (16.x runtime).
    { name: 'recordId', type: 'text', isInput: true, isOutput: false },
    // THE authority for the conversion default. `defaultValue` is what makes
    // declared mean BOUND: the engine seeds every declared variable that
    // carries one before the run starts, so `createOpportunity` is bound on
    // every path — including the one where the screen runner posts back only
    // the fields the user touched. The screen field below derives its prefill
    // from this line rather than restating `false`.
    //
    // Measured on 17.0.0 GA, by running flows (not by reading the engine):
    //   · declared + nothing supplied  → bound to `false`; ablating this key
    //     from the declaration re-fails the read with `No such key:
    //     createOpportunity`, so the default is what binds it;
    //   · seeded BEFORE the start condition is evaluated, so a start condition
    //     could read it too;
    //   · a caller-supplied `context.params.createOpportunity` WINS — the
    //     boundary is `!== undefined`, so an explicit `false`/`null` is a
    //     supplied answer, and only absence falls through to this default.
    // ⛔ Never seed this with an assignment node instead: an assignment is
    // unconditional and clobbers a caller-supplied value. All of the above is
    // pinned in `test/flow-variable-conditions.test.ts`.
    { name: 'createOpportunity', type: 'boolean', isInput: true, isOutput: false, defaultValue: false },
    { name: 'opportunityName', type: 'text', isInput: true, isOutput: false },
    // Bound to `null` up front because `decision_amount`'s edges read it: a
    // runner may post nothing for an unticked box, and an unbound read fails
    // the run (`test/flow-variable-conditions.test.ts`, CLASS 2). The screen
    // answer overwrites it, and a ticked box with no amount is still refused
    // by the screen's `required` before any edge is read.
    { name: 'opportunityAmount', type: 'text', isInput: true, isOutput: false, defaultValue: null },
    // The conversion's close date, collected on the screen below
    // instead of stamped inside `create_opportunity`. Declared with NO
    // `defaultValue`, and that is measured rather than chosen: the engine
    // binds a DECLARATION's default raw — `seedDeclaredVariables` does a plain
    // `variables.set(name, defaultValue)` with no `interpolate` call — so
    // `{TODAY() + 90}` written here would bind that string verbatim and
    // `create_opportunity` would post the braces into a date column. Measured
    // on 17.3.0 by running a probe flow, not by reading the engine. The screen
    // field is therefore the only layer that can carry the expression, which
    // is where the +90 lives and why this line is deliberately bare.
    { name: 'closeDate', type: 'date', isInput: true, isOutput: false },
    // The rep's tick on `confirm_contact` (#2572), bound `false` up front for
    // the reason `createOpportunity` is: `decision_contact_confirmed`'s edges
    // read it, and a runner may post nothing for an unticked box.
    { name: 'reuseContactConfirmed', type: 'boolean', isInput: true, isOutput: false, defaultValue: false },
  ],

  nodes: [
    { id: 'start', type: 'start', label: 'Start', config: { objectName: 'crm_lead' } },
    {
      id: 'screen_1', type: 'screen', label: 'Conversion Details',
      config: {
        // The suspected-duplicate warning. `lead_duplicate_check` flags a
        // re-captured email at intake and links the record the lead repeats;
        // the rep about to CONVERT is the last moment that flag is worth
        // anything, and without it the duplicate becomes a second account,
        // contact and opportunity.
        //
        // ⛔ Not on `convert_lead`'s `confirmText`: that string is static and
        // unconditional, so it would warn identically on every clean lead — the
        // cry-wolf that makes a confirm dialog furniture. This screen is where
        // the conversion decision is actually taken, and the one surface that
        // can say something TRUE about THIS lead.
        //
        // Mechanism: the executor renders `config.description` — a text slot,
        // written as a `{{ }}` hole since 18.0.0-next.0 — into the `ScreenSpec`
        // it puts on the wire, and `FlowRunner.tsx` renders it —
        // `{screen.description && <DialogDescription>…}`. A hole over `null`
        // renders the empty string, which the executor's `renderTextSlot`
        // turns into no description at all (read in the installed
        // 18.0.0-next.0 `service-automation`; on the 17.1.0 bundles it was
        // measured as `interp` mapping null to `undefined`), so the clean-lead
        // branch below (which assigns `null`) renders NO description rather
        // than an empty paragraph. That is why the conditionality lives in an
        // assignment and not in the copy: a screen `description` has no
        // `visibleWhen`.
        //
        // The ACCOUNT NOTICE follows the warning (#2073 item 8): which account
        // the lead will join, said before the rep submits — the existing
        // account `find_account` matched, by that account's own name, or a new
        // account named after the lead's company. Until then the match ran
        // after this screen, so the rep was asked only "Create Opportunity?"
        // and the account was chosen in silence.
        //
        // `compose_account_notice` binds exactly one of `existingAccountName`
        // / `newAccountName` to a name and the other to `null`, and each
        // hole's `default:` carries the OTHER branch's words, so one template
        // reads "<account> is the existing account this lead will join." or
        // "No account you can see matches …, so converting creates a new
        // account named <company>." Name-first because a template hole is a
        // path and a formatter, never logic (`@objectstack/formula`'s template
        // engine), and `default:` is its one conditional. ⛔ Do not compose the
        // sentence in a variable instead: no locale pack reaches a variable's
        // text (the reason the warning is English-only), and this notice shows
        // on every conversion. Every pack translates the whole template, and
        // `test/lead-conversion-account-notice.test.ts` renders each one for
        // both branches.
        //
        // The CONTACT NOTICE follows the account's (#2572, ruled A by the
        // maintainer): the contact `find_contact` matched by this lead's email
        // address, by its own name, or a new contact named after the lead. The
        // same two-hole shape, so every pack translates it. A lead with no email
        // address (#3275) was compared with nobody, so the sentence says that
        // instead: `contactMatchNote` is null there and prints its text, and
        // `existingContactName` is one space, which prints none of its own. On
        // every other lead `contactMatchNote` is the space between the two.
        //
        // The DUPLICATE NOTE (#2571) is in the template too, so every pack
        // translates it: `duplicateWarning` holds one space on a clean lead
        // and `null` on a suspected one, and `default:` prints its text only
        // when the hole is empty (`@objectstack/formula`: null, undefined or
        // ""). A space is the one value that prints nothing a reader sees and
        // still counts as present. It says only what is true on every branch:
        // the two notices after it say what is reused and what is created.
        description: '{{ duplicateWarning | default:"Suspected duplicate: intake flagged this lead as repeating an existing record with the same email address. Compare the linked record on the lead page before you continue." }}{{ phoneDuplicateWarning | default:"Suspected duplicate: intake flagged this lead as repeating an existing record with the same phone number. Compare the linked record on the lead page before you continue." }} {{ existingAccountName | default:"No account you can see matches the company on this lead, so converting creates a new account named " }}{{ newAccountName | default:" is the existing account this lead will join" }}. {{ existingContactName | default:"No contact you can see has this lead\'s email address, so converting creates a new contact named" }}{{ contactMatchNote | default:"This lead has no email address, so converting creates a new contact named " }}{{ newContactName | default:"is the existing contact with this lead\'s email address: converting joins this lead to that contact and fills only its empty Phone, Mobile and Title" }}.',
        // `visibleWhen` on a screen field is BARE CEL over the screen's own
        // field names — not the CEL value envelopes the rest of this flow uses
        // for filters and `update_record` fields, evaluated on the server. The
        // client re-evaluates the predicate against the values collected so far,
        // which is why it cannot be a server-evaluated envelope.
        fields: [
          // ⛔ NEVER `required` on a boolean screen field. A checkbox has no
          // unanswered state — clear IS an answer, and "convert this lead
          // WITHOUT an opportunity" is the commonest path. `required: true`
          // blocks on both sides of the wire: the client counts the untouched
          // box as an unanswered field and disables Submit, and from
          // 17.0.0-rc.2 the SERVER enforces the screen's declared contract too,
          // refusing the resume with `INVALID_SCREEN_INPUT: Screen field
          // "createOpportunity" is required` — so a runner that posts only what
          // the user touched cannot convert a lead at all. The variable's
          // declared `defaultValue` is what supplies the answer.
          //
          // DERIVED, not restated. The envelope reads the flow variable
          // `createOpportunity`, so the literal `false` is written exactly once in this
          // file — on the declaration — and the widget prefill cannot drift from
          // the value the engine binds.
          //
          // A screen field's `defaultValue` is a CEL value envelope evaluated
          // before the descriptor goes on the wire, so the client receives the
          // value, never the envelope: boolean `false`, which is what the
          // 17.0.0 GA template was measured to send. (`visibleWhen` below is the
          // opposite case: forwarded raw, never evaluated on the server. Same
          // node, two different dialects.)
          { name: 'createOpportunity', label: 'Create Opportunity?', type: 'boolean', defaultValue: cel`createOpportunity` },
          // PREFILLED FROM THE LEAD (REQ-0005 acceptance 2; the name since #2243,
          // see `OPPORTUNITY_NAME_DEFAULT` above). The defaults are
          // CEL envelopes over `leadRecord`, which `get_lead` bound before this
          // screen was reached — the fetch sits AHEAD of the screen for the
          // duplicate warning, and these ride the same ordering.
          //
          // ⚠️ Each envelope is evaluated before the descriptor goes on the
          // wire, so `estimated_amount` arrives as a NUMBER. `company` is
          // required on a lead; `estimated_amount` is not, so its read is
          // guarded: a lead with no estimate is served `null` where 17.x served
          // nothing (the migration entry: a field's `defaultValue` seeds the
          // field with null), and an ABSENT column on a sparse datasource no
          // longer fails the run at this screen.
          //
          // ⛔ The amount is prefilled, never copied silently. `estimated_amount`
          // is a pre-qualification guess and `crm_opportunity.amount` is a
          // number a rep defends in a forecast; conversion is the moment a human
          // turns one into the other, so the figure is shown in an editable box
          // and the rep confirms it. Writing it straight into
          // `create_opportunity` would put an unreviewed estimate into the
          // forecast and leave the two fields looking like copies of each other.
          //
          // `required` on the amount mirrors the column, for the reason given
          // at `closeDate` below: `crm_opportunity.amount` is `required` +
          // `notNull`, and without this a ticked box with no amount reached
          // `create_opportunity` after the account and contact were written,
          // leaving the lead half-converted (#2060 item 2). Visible-only, so
          // an unticked box still converts with no amount. The column's other
          // rule, `amount_positive` (greater than zero), cannot be said here:
          // a screen field's `min` is inclusive. `decision_amount` refuses it
          // instead, before any write (#2060 item 2b).
          { name: 'opportunityName', label: 'Opportunity Name', type: 'text', required: true, defaultValue: OPPORTUNITY_NAME_DEFAULT, visibleWhen: 'createOpportunity == true' },
          { name: 'opportunityAmount', label: 'Opportunity Amount', type: 'currency', required: true, defaultValue: cel`has(leadRecord.estimated_amount) ? leadRecord.estimated_amount : null`, visibleWhen: 'createOpportunity == true' },
          // The close date, DEFAULTED AND VISIBLE. `close_date` is what files
          // an opportunity into a forecast PERIOD, so ⛔ never stamp it silently
          // inside `create_opportunity`: a hidden +90 days files every converted
          // deal a quarter out and moves the forecast where nobody can see it.
          //
          // The +90 is written HERE and nowhere else, and here the layer is
          // FORCED rather than preferred. A screen field's `defaultValue` is
          // evaluated before the descriptor goes on the wire and a flow
          // variable's default is bound raw (see the declaration above), so this
          // is the only place the expression can be written at all.
          // `isoDate(daysFromNow(90))` writes the `YYYY-MM-DD` string 90 days out
          // on the UTC calendar — what 17.3.0's `{TODAY() + 90}` was measured to
          // send — and the value the rep sees is the value
          // `create_opportunity` writes.
          //
          // `required` mirrors the column — `crm_opportunity.close_date` is
          // `required` + `notNull` — and it is what keeps the refusal at the
          // SCREEN boundary. Measured both ways against a real ObjectQL engine:
          // WITHOUT it, a submission carrying no date reaches
          // `create_opportunity` and fails there with `Close Date is required`,
          // by which point the account and the contact have already been
          // written and the lead is left half-converted; WITH it the resume is
          // refused before any node runs, nothing is written, and the message
          // names the field. That path is not hypothetical — a rep who CLEARS
          // the prefilled date posts the key empty, and `isPresent('')` is
          // false. A hidden `required` never fires: the server contract skips it
          // when `visibleWhen` evaluates false, and so does the console, which
          // is the untouched-checkbox path this screen has always had to keep
          // working.
          { name: 'closeDate', label: 'Close Date', type: 'date', required: true, defaultValue: cel`isoDate(daysFromNow(90))`, visibleWhen: 'createOpportunity == true' },
        ],
      },
    },
    {
      // ⛔ This fetch must stay AHEAD of the screen: the duplicate warning and
      // the account notice read `leadRecord`, and a screen that suspends
      // before the fetch has nothing to read. The fetch itself never depended on the screen —
      // `recordId` is an input variable, seeded before the run starts.
      id: 'get_lead', type: 'get_record', label: 'Get Lead Record',
      config: { objectName: 'crm_lead', filter: { id: cel`recordId` }, outputVariable: 'leadRecord' },
    },
    {
      // Branching is on edges `e21` / `e22` / `e25` — see `decision_account`.
      // Three ways out, because `duplicate_status` carries two different KINDS
      // of fact and they get different answers: the machine's `suspected` guess
      // warns and lets the rep decide (`e21`, or `e21_phone` when the phone matched), a person's `confirmed` verdict
      // refuses outright (`e25`), and everything else converts silently (`e22`).
      id: 'decision_duplicate', type: 'decision', label: 'Duplicate Verdict?',
    },
    {
      // The warning names the record the way the UI names a person — by the
      // email address or phone number the two records share — and NOT by
      // `duplicate_of_lead` / `duplicate_of_contact`, which hold ids. That is
      // the house rule `test/record-id-not-in-prose.test.ts` states for every
      // sentence a user reads: "the id goes in the relationship field that
      // exists to carry it, or nowhere". The link itself is on the lead's
      // record page, in the Duplicate Management section, where it can be
      // clicked.
      //
      // "flagged at intake" is the app's own published definition of this
      // value, not a guess about provenance: `duplicate_status`'s help text
      // reads "Suspected = flagged automatically at intake" in all four
      // locales, and `lead_duplicate_check` is insert-only by design.
      //
      // This node assigns no text: `null` makes the `{{ duplicateWarning }}`
      // hole in `screen_1`'s `description` print its `default:`, and that
      // template is keyed in every locale pack (`flows.lead_conversion` in
      // `src/sales/translations/<locale>/app.ts`), so the warning reads in
      // the rep's own language (#2571). Off this screen, the lead's record
      // page shows the verdict in its Duplicate Management section, which
      // opens expanded; there is no banner since #2740.
      id: 'warn_duplicate', type: 'assignment', label: 'Compose Duplicate Warning',
      config: {
        assignments: {
          // `null` lets the template print the translated note (`screen_1`).
          duplicateWarning: null,
          phoneDuplicateWarning: ' ',
        },
      },
    },
    {
      // The same note when the check matched the phone number (#3276): the
      // template's other sentence. A lead flagged before `duplicate_matched_by`
      // existed matched by email, so an empty one takes the node above.
      id: 'warn_phone_duplicate', type: 'assignment', label: 'Compose Phone Duplicate Warning',
      config: { assignments: { duplicateWarning: ' ', phoneDuplicateWarning: null } },
    },
    {
      // The other branch assigns `null`, which is what makes the warning
      // CONDITIONAL: the description hole renders it as no description at
      // all (see `screen_1`). Same shape as `no_opportunity` below — both branches
      // write the variable so no downstream read ever meets an unset one.
      id: 'no_duplicate_warning', type: 'assignment', label: 'No Duplicate Warning',
      // One space, the "present" value that prints nothing (see `screen_1`).
      config: { assignments: { duplicateWarning: ' ', phoneDuplicateWarning: ' ' } },
    },
    {
      // The REFUSAL. A `confirmed` duplicate is a person's verdict, and the app
      // stops converting on it — the rule AGENTS.md states as "interception
      // stands on a person's judgement". `suspected` keeps the warn-and-allow
      // above: a machine's guess stays advisory, because `lead_duplicate_check`
      // matches on email EQUALITY and a shared inbox (`info@`, a switchboard
      // address) false-positives by construction. ⛔ Do not block on the guess —
      // it would need an override flag to stay usable, and an override flag is
      // the one shape this exhibit must not demonstrate.
      //
      // ## Why the refusal is HERE and not on `convert_lead`'s predicate
      //
      // A refusal must NAME the verdict and the surviving record, and measured
      // against `@objectstack/spec` 17.2.0 the action predicates cannot:
      // `visible` and `disabled` are each a bare boolean/CEL envelope with
      // nowhere to put a sentence, so `visible` hides a button that cannot then
      // explain itself and `disabled` greys one out with no reason attached.
      // `errorMessage` on the Action is a single static string — what the
      // console toasts on a FAILED run — and cannot say anything about THIS
      // lead. A refusing `end` node's `message` is a text slot rendered per
      // run and shown by `FlowRunner` as the dialog body.
      //
      // The flow is also the only choke point covering every door: the
      // record-header button, the list-row button and the `action_convert_lead`
      // AI tool all dispatch `POST /automation/lead_conversion/trigger`, while
      // `visible` / `disabled` are console-side and say nothing to the other
      // two.
      //
      // ## What the rep sees
      //
      // A first-class refusal (`EndConfigSchema` `outcome: 'refused'`), as in
      // `refuse_nonpositive_amount` and `quote_generation`'s `refuse_held`: the
      // run ends `refused`, is never resumed, and the console shows the message
      // under the flow's label with Close only — no Submit and no success
      // toast. Until #2060 item 2c each of the three refusals was a
      // message-only `waitForInput` screen whose Submit resumed into `end`, so
      // the run COMPLETED and the console toasted `convert_lead`'s "Lead
      // converted successfully!" over a lead it had not converted (measured in
      // the console on all three). Nothing is written on this path, because
      // every write in this flow is downstream of `screen_1`.
      //
      // An `end` node has no heading, so each message opens with the words the
      // screen's title carried ("Conversion refused") and the body follows
      // unchanged.
      //
      // ## What the copy may claim
      //
      // ⛔ NOT the shared email address, which is what `warn_duplicate` above
      // uses. That claim is safe for `suspected` because only
      // `lead_duplicate_check` writes it and it matches on email; `confirmed`
      // is written by a PERSON, and the lead form lets a reviewer point
      // `duplicate_of_type` + its lookup at any record they like. So the
      // refusal names the survivor through the relationship fields that exist
      // to carry it (`test/record-id-not-in-prose.test.ts`: "the id goes in the
      // relationship field that exists to carry it, or nowhere"), naming the
      // `duplicates` field group by its shipped label, "Duplicate Management".
      // That sentence also stays true on the `erased` tombstone, where the
      // verdict survives its pointer (`lead.hook.ts`, job 1c).
      //
      // ⛔ Never transcribe the vocabulary of `duplicate_of_type` into this
      // sentence ("an existing Lead" / "an existing Contact"). Those labels are
      // locale-pack facts with one source of truth, the rep can see them on the
      // section this line points at, and a hand-copied machine list in prose is
      // the drift AGENTS.md documentation rule 5 forbids.
      //
      // Translated as `refusals.refuse_confirmed_duplicate.message` in the packs.
      id: 'refuse_confirmed_duplicate', type: 'end', label: 'Conversion Refused',
      config: {
        outcome: 'refused',
        message:
          "Conversion refused. This lead's Duplicate Status is Confirmed: a reviewer compared it against an existing record and recorded that it repeats one. Converting would create a second account, contact and opportunity for the same buyer. The Duplicate Management section on this lead names the surviving record; disqualify this lead as a duplicate instead. Only a reviewer revising that verdict reopens conversion.",
      },
    },
    {
      // Branching is on edges `e28` / `e29` — see `decision_account`.
      id: 'decision_approval', type: 'decision', label: 'Approved for Conversion?',
    },
    {
      // The approval gate, on the surface a REST caller reaches (REQ-0005
      // acceptance 3). `convert_lead`'s `visible` predicate hides the button and
      // `lead.hook.ts` refuses the write, but this flow has its own door —
      // `POST /automation/lead_conversion/trigger` — and without this branch a
      // caller through that door would run the whole conversion and only be
      // refused at `mark_converted`, by which point the account, the contact and
      // the opportunity have already been written and the lead is left
      // half-converted. Refusing HERE, ahead of `screen_1`, is what makes the
      // gate whole: every create and update in this flow sits behind that
      // screen, and this path never reaches it.
      //
      // A refusing `end`, for the reason given at `refuse_confirmed_duplicate`;
      // translated as `refusals.refuse_unapproved.message` in the packs.
      id: 'refuse_unapproved', type: 'end', label: 'Conversion Refused',
      config: {
        outcome: 'refused',
        message:
          "Conversion refused. This lead has not been approved for conversion. An approver has to sign it off before it can become an account, contact and opportunity; the Conversion Approval field on the lead shows whether the decision is still pending or was refused. Keep working the lead in the meantime — nothing about it is frozen.",
      },
    },
    {
      // Branching is on edges `e31` / `e32` — see `decision_account`. The
      // match-key guard sits between the duplicate verdict and `screen_1`, so
      // it dominates `find_account` and a key-less lead is refused before the
      // rep fills in the form and before any write. It is the LAST of the
      // three refusals on purpose: an unapproved lead or a confirmed duplicate
      // is told that verdict first, and a missing key is a repairable data
      // gap rather than a verdict.
      id: 'decision_match_key', type: 'decision', label: 'Company Match Key?',
    },
    {
      // The KEY-LESS refusal (#2017). Why `find_account` must not run without
      // a key is recorded on that node; this is what the rep reads instead.
      //
      // A refusal, not a new account, and that is the flow's own stated intent
      // rather than a fresh choice: a conversion that stops is far cheaper to
      // diagnose than one that quietly attaches to the wrong account or
      // creates a duplicate one, and `screen_1` offers the rep no account
      // choice that could confirm a match by hand.
      //
      // The copy claims only what holds on every path into it: the key is
      // derived from `company` on every write that carries it
      // (`lead_duplicate_check`), and nothing has been written, because every
      // create and update in this flow sits behind `screen_1`.
      //
      // A refusing `end`, for the reason given at `refuse_confirmed_duplicate`;
      // translated as `refusals.refuse_no_match_key.message` in the packs.
      id: 'refuse_no_match_key', type: 'end', label: 'Conversion Refused',
      config: {
        outcome: 'refused',
        message:
          "Conversion refused. This lead's company has no match key, so conversion cannot tell which account it belongs to, and it will not guess: a guess could file the contact and opportunity under another customer. Saving the lead's Company rebuilds the key, so save it again, then convert. Nothing has been created.",
      },
    },
    {
      // Branching is on edges `e51` / `e45` — see `decision_account`. The
      // only gate AFTER `screen_1`, because it judges an answer the rep typed
      // there, and it dominates every write (`find_account`, which used to sit
      // between it and them, runs ahead of the screen since #2073 item 8 and
      // only reads).
      id: 'decision_amount', type: 'decision', label: 'Opportunity Amount Above Zero?',
    },
    {
      // The NON-POSITIVE AMOUNT refusal (#2060 item 2b). `crm_opportunity`'s
      // `amount_positive` refuses an amount of zero or less, and the platform
      // does not undo a failed run, so letting it reach `create_opportunity`
      // left the account and contact written and the lead unconverted. The
      // edges restate that rule's predicate exactly (`<= 0`, null excluded:
      // an empty amount is the screen's `required`), so the two cannot
      // disagree about which amounts convert.
      //
      // A first-class refusal (`EndConfigSchema` `outcome: 'refused'`), as in
      // `quote_generation` and the three refusals above, and ⛔ not a
      // message-only screen: the run ends `refused` rather than `completed`,
      // and the console shows the message with Close only. A screen here was
      // measured to toast "Saved — next step" over a refusal, and its Submit
      // toasts `convert_lead`'s "Lead converted successfully!". Translated as
      // `refusals.refuse_nonpositive_amount.message` in the packs.
      id: 'refuse_nonpositive_amount', type: 'end', label: 'Conversion Refused',
      config: {
        outcome: 'refused',
        message: 'Conversion refused: an opportunity amount must be greater than zero. Nothing was created. Convert the lead again with the amount the deal is worth, or leave Create Opportunity unticked to convert it without one.',
      },
    },
    {
      // ── The reused contact has another name (#2572, ruled A) ────────────
      //
      // `crm_contact.email` is unique, so a lead whose email address a
      // contact already holds can only join that contact. When the names
      // differ, that may be two people sharing an inbox, and the rep decides:
      // tick to reuse the contact, or cancel and change the lead's email
      // address first. Nothing is written before this answer. Branching on
      // `e62` / `e63`, then `e64` / `e65`.
      id: 'decision_contact_name', type: 'decision', label: 'Contact Name Differs?',
    },
    {
      id: 'confirm_contact', type: 'screen', label: 'Confirm the Contact',
      config: {
        description: 'This lead is {{ leadPersonName }}, but the contact with the same email address is {{ existingContactName }}. A contact\'s email address is unique, so converting joins this lead to that contact; it fills only the contact\'s empty Phone, Mobile and Title and changes nothing else. If they are different people, cancel and change the lead\'s email address first.',
        fields: [
          { name: 'matchedContactLink', label: 'Existing contact', type: 'record_link', reference: 'crm_contact', defaultValue: cel`matchedContact.id` },
          // Not `required`: a boolean has no unanswered state (see
          // `createOpportunity`). The answer is read on `e64` / `e65`.
          { name: 'reuseContactConfirmed', label: 'Convert this lead into this contact', type: 'boolean', defaultValue: false },
        ],
      },
    },
    {
      id: 'decision_contact_confirmed', type: 'decision', label: 'Reuse Confirmed?',
    },
    {
      // Unticked: the run ends before any write, with the way out named.
      // Translated as `refusals.refuse_contact_not_confirmed.message`.
      id: 'refuse_contact_not_confirmed', type: 'end', label: 'Conversion Cancelled',
      config: {
        outcome: 'refused',
        message: 'Not converted: you did not confirm joining this lead to the existing contact with the same email address. Nothing was created. If they are different people, change the lead\'s email address and convert it again.',
      },
    },
    {
      // Account dedupe: match on the NORMALIZED company name, never on the raw
      // one — "Acme Corp" and "ACME  Corp" are the same account.
      //
      // Both sides of this comparison are stored, hook-maintained columns, and
      // on 17.x that was forced rather than chosen: a flow template could not
      // normalize ANYTHING. `service-automation`'s `resolveToken` recognises exactly one
      // function form — `NOW()` / `TODAY()` — and every bare identifier in the
      // expression fallback is substituted before evaluation, so no string
      // method is reachable either: `{LOWER(x)}`, `{TRIM(x)}` and
      // `{x.toLowerCase()}` all resolve to `undefined`, and an unwrapped
      // `LOWER({x})` interpolates literally to "LOWER(Acme Corp)". A formula
      // field is no help either — it has no physical column to filter on. So
      // the producer canonicalizes (`account_protection`,
      // `lead_duplicate_check`) and this node does a plain, indexed equality
      // match. `test/account-name-normalized-match.test.ts` re-measures all of
      // that rather than trusting this paragraph.
      //
      // Normalize-then-EXACT only: lower + trim + collapse internal
      // whitespace. Fuzzy matching stays out of scope.
      //
      // A lead with NO `company_normalized` never reaches this node:
      // `decision_match_key`, ahead of `screen_1`, refuses it first. The node
      // cannot be left to refuse on its own, because "no key" arrives in two
      // shapes that behave differently (both measured on 17.7.0):
      //
      //   · ABSENT — a sparse datasource (`driver-memory` / `driver-mongodb`)
      //     on a row never written with the column. The token resolves to
      //     nothing and `get_record` refuses to run, so the run FAILS
      //     (`FLOW_FAILED`, "refusing to run — 1 filter condition(s) resolved
      //     to nothing and were dropped from the query …").
      //   · NULL — SQL, or any datasource once the column is written empty,
      //     which `lead_duplicate_check` does on purpose for a company that
      //     folds to nothing. The token resolves to `null`, and a bare `null`
      //     in a filter is the platform's documented HAS-NO-VALUE predicate
      //     (`$eq: null`, `@objectstack/spec` `data/filter.zod.ts`). This
      //     lookup then MATCHES every account whose own key is null, and the
      //     lead converts onto an unrelated customer's account (#2017).
      //
      // A key-less lead is not only a row written before the producer existed
      // (the backfill in docs/MAINTENANCE.md §3.3): a non-string company
      // written through the record API folds to `null` too. A conversion that
      // stops is far cheaper to diagnose than one that quietly attaches to the
      // wrong account or creates a duplicate one, so the answer is the
      // refusal the rep reads in `refuse_no_match_key`.
      //
      // Since 18.0.0-next.0 the operand is a CEL envelope: an absent key fails
      // the run before the query, and a null one refuses the node instead of
      // matching (the platform's `flow-value-slot-template-dialect-refused`
      // entry; not re-measured here). Neither shape converts onto another
      // account any more, and `decision_match_key` still refuses first, with
      // copy the rep can read.
      //
      // ⛔ Never paper this over with a second, case-sensitive lookup on the
      // raw `name`: a missing key means the producer could not derive one, and
      // a tolerant consumer path would hide that while restoring the exact bug
      // this node exists to fix.
      //
      // ## Why the match runs AHEAD of the screen (#2073 item 8)
      //
      // `screen_1` says which account the lead will join, and it can only say
      // what has already been read: `compose_account_notice` turns this node's
      // answer into the screen's account notice, and `decision_account`, after
      // the screen, branches on the SAME binding, so what the rep is told is
      // what the submit does. ⛔ Do not re-run the match after the screen: a
      // second read could choose another account than the one the screen
      // named. Moving it is the `get_lead` pattern — a read before the screen,
      // every write behind it — and this node writes nothing.
      //
      // ⚠️ The match is the CONVERTING USER's view, by design. The flow runs
      // as the user, so an account the rep may not read is not found, and the
      // screen tells the rep a new account will be created. Measured on
      // 18.0.0-next.5 as a `sales_rep`, for an account another rep owns: with
      // the SAME name the submit is refused by the per-organization unique
      // account name ("Duplicate record refused … No record was written."),
      // and the lead stays unconverted; with a name that differs only in case
      // or spacing a second account with the same match key is created.
      // ⛔ Never elevate this read to close that gap: a system-context match
      // would file the rep's contact and opportunity under an account they
      // cannot read, and name that account to them on this screen.
      id: 'find_account', type: 'get_record', label: 'Find Existing Account',
      config: { objectName: 'crm_account', filter: { name_normalized: cel`leadRecord.company_normalized` }, outputVariable: 'matchedAccount' },
    },
    {
      // The account notice's two values (#2073 item 8), read only by
      // `screen_1`'s body text. Exactly one is a name on every run: the
      // matched account's own `name` — it can differ from the lead's company
      // in case and spacing, and the account's spelling is the one the rep
      // will find in Accounts — or the lead's company, the name
      // `create_account` writes. The other is `null`, which the template's
      // `default:` turns into this branch's words (see `screen_1`).
      //
      // One node with two ternaries, not a decision and two assignments: it
      // only reads what `find_account` bound, the binding `decision_account`'s
      // edges read after the screen, so the notice and the branch cannot
      // disagree. `name` is `required` on `crm_account` and `company` on
      // `crm_lead`, so neither read needs a guard.
      id: 'compose_account_notice', type: 'assignment', label: 'Compose Account Notice',
      config: {
        assignments: {
          existingAccountName: cel`matchedAccount != null ? matchedAccount.name : null`,
          newAccountName: cel`matchedAccount == null ? leadRecord.company : null`,
          // The contact notice (#2572), read off `find_contact`, which now runs
          // before the screen. A contact's `full_name` is the name the rep
          // finds it by; a lead's name is its first and last name, the two
          // values `create_contact` writes.
          existingContactName: cel`matchedContact != null ? (has(matchedContact.full_name) && !isBlank(matchedContact.full_name) ? matchedContact.full_name : matchedContact.last_name) : (has(leadRecord.email) && !isBlank(leadRecord.email) ? null : ' ')`,
          // No email, so nobody was looked for (#3275): `null` prints the
          // screen's sentence for that, and one space above prints nothing.
          contactMatchNote: cel`has(leadRecord.email) && !isBlank(leadRecord.email) ? ' ' : null`,
          newContactName: cel`matchedContact == null ? (has(leadRecord.full_name) && !isBlank(leadRecord.full_name) ? leadRecord.full_name : leadRecord.last_name) : null`,
          leadPersonName: cel`has(leadRecord.full_name) && !isBlank(leadRecord.full_name) ? leadRecord.full_name : leadRecord.last_name`,
          // A different name on the contact the email matches: the rep
          // confirms the reuse on `confirm_contact` before anything is written.
          // The two NAMES are compared, each composed by the one rule every
          // surface shows (`personNameSource`, `../objects/_person-name.ts`),
          // not the two parts one by one (#2685). Compared part by part, a lead
          // entered as 姓「张伟」 with no given name, or as 姓「欧」名「阳娜娜」,
          // asked the rep to confirm joining the contact 「张伟」 / 「欧阳娜娜」,
          // the very name the screen had just shown for both. Both sides are
          // composed from the parts here, by the one rule, so the comparison
          // reads the same name whatever either object stores.
          contactNameDiffers: expression(`matchedContact != null && ${personNameSource('matchedContact')} != ${personNameSource('leadRecord')}`),
          // Fill only what the reused contact leaves empty (#2572): true when
          // the lead holds a Phone, Mobile or Title the contact lacks, so
          // `fill_contact_blanks` writes only when it has something to add.
          fillContactBlanks: cel`matchedContact != null && ((has(leadRecord.phone) && !isBlank(leadRecord.phone) && (!has(matchedContact.phone) || isBlank(matchedContact.phone))) || (has(leadRecord.mobile) && !isBlank(leadRecord.mobile) && (!has(matchedContact.mobile) || isBlank(matchedContact.mobile))) || (has(leadRecord.title) && !isBlank(leadRecord.title) && (!has(matchedContact.title) || isBlank(matchedContact.title))))`,
        },
      },
    },
    {
      // Branching is on edges `e5` / `e6`. No `config.condition` here: a
      // `decision` node's singular one is never evaluated.
      id: 'decision_account', type: 'decision', label: 'Account Already Exists?',
    },
    {
      // NEW-account branch. outputVariable is `createdAccount`; the assignment
      // below normalizes both branches onto a single `accountId` id string so
      // downstream nodes don't need to know which path ran.
      //
      // `name` carries the lead's company VERBATIM — the display value. The
      // match key `name_normalized` is deliberately absent: it is readonly and
      // hook-owned, and `account_protection` derives it from the `name` written
      // here, so an account created by this node is immediately findable by the
      // next conversion.
      //
      // ⛔ No `annual_revenue` here, ever, not even as null. The `sales_rep`
      // permission set makes it read-only, and the field lock refuses the KEY
      // whatever its value, so carrying it failed every rep's conversion into
      // a new account (#2016). `copy_account_revenue` below writes it.
      id: 'create_account', type: 'create_record', label: 'Create Account',
      config: {
        objectName: 'crm_account',
        fields: {
          // `company` is required on a lead; every other copied fact is
          // optional, so its read is guarded to null (an insert treats null as
          // it treated the key the template left out).
          name: cel`leadRecord.company`, phone: cel`has(leadRecord.phone) ? leadRecord.phone : null`,
          website: cel`has(leadRecord.website) ? leadRecord.website : null`,
          industry: cel`has(leadRecord.industry) ? leadRecord.industry : null`,
          number_of_employees: cel`has(leadRecord.number_of_employees) ? leadRecord.number_of_employees : null`,
          billing_address: cel`has(leadRecord.address) ? leadRecord.address : null`,
          owner_id: cel`current_user.id`, is_active: true,
          // The lead this account comes from (#2285): `account_approval`
          // starts no approval for an account carrying it, because qualifying
          // the lead was the gate. Only a flow run may write it, which
          // `account_protection` enforces; the note is on the field.
          converted_from_lead_id: cel`recordId`,
        },
        outputVariable: 'createdAccount',
      },
    },
    {
      // The ELEVATED half of the new-account branch, and the only elevation
      // in this flow (AGENTS.md house rule 9): the lead's annual revenue,
      // written onto the account `create_account` just created by
      // `lead_conversion_account_revenue` (`runAs: 'system'`). This flow stays
      // `runAs: 'user'`, so the account itself is still the converting user's
      // own write, held to their object and field permissions. Why the callee
      // copies one column instead of creating the account is recorded in its
      // header (`lead-conversion-account-revenue.flow.ts`).
      //
      // ⛔ `accountId` is only ever `createdAccount.id`: the callee writes
      // with the system context onto whatever account it is handed.
      id: 'copy_account_revenue', type: 'subflow', label: 'Copy Lead Revenue to Account',
      config: {
        flowName: 'lead_conversion_account_revenue',
        input: {
          accountId: cel`createdAccount.id`,
          annualRevenue: cel`has(leadRecord.annual_revenue) ? leadRecord.annual_revenue : null`,
        },
      },
    },
    {
      id: 'use_new_account', type: 'assignment', label: 'Use New Account',
      config: { assignments: { accountId: cel`createdAccount.id` } },
    },
    {
      id: 'use_existing_account', type: 'assignment', label: 'Reuse Existing Account',
      config: { assignments: { accountId: cel`matchedAccount.id` } },
    },
    {
      // Contact dedupe by email — GLOBAL, not per-account. ⛔ Never scope this
      // lookup to the account: `crm_contact` carries a global unique index on
      // `email`, so an account-scoped lookup misses a same-email contact under
      // another account and `create_contact` then explodes on the DB index
      // AFTER the account has been created, orphaning it.
      //
      // ⛔ Never reached by a lead with no email (#3275, `decision_lead_email`):
      // a null filter is the has-no-value predicate, which would match a
      // contact that has no email either and convert the lead into a stranger.
      id: 'find_contact', type: 'get_record', label: 'Find Existing Contact',
      config: {
        objectName: 'crm_contact',
        filter: { email: cel`leadRecord.email` },
        outputVariable: 'matchedContact',
      },
    },
    {
      // Branching is on edges `e68` / `e69` — see `decision_account`.
      id: 'decision_lead_email', type: 'decision', label: 'Lead Has an Email?',
    },
    {
      // No email, no lookup (#3275): the conversion creates a new contact. Bound
      // to `null`, the answer `find_contact` gives when it finds nobody, so
      // every later read of `matchedContact` has one.
      id: 'no_contact_match', type: 'assignment', label: 'No Contact to Match',
      config: { assignments: { matchedContact: null } },
    },
    {
      // Branching is on edges `e11` / `e46` — see `decision_account`.
      id: 'decision_contact', type: 'decision', label: 'Contact Already Exists?',
    },
    {
      // Does the account already have a primary contact? A brand-new account
      // has none, so its first contact takes the flag; an existing account's
      // primary keeps it (#2060 item 9). `create_contact` reads the answer.
      id: 'find_account_primary', type: 'get_record', label: 'Find Account Primary Contact',
      config: {
        objectName: 'crm_contact',
        filter: { crm_account: cel`accountId`, is_primary: true },
        outputVariable: 'accountPrimaryContact',
      },
    },
    {
      // `accountId` is a bare id string from whichever account branch ran.
      id: 'create_contact', type: 'create_record', label: 'Create Contact',
      config: {
        objectName: 'crm_contact',
        fields: {
          // The person's own facts travel with them (#2068). `crm_contact`
          // declares each of these on the lead's vocabulary (the two selects
          // reference the same `salutation` and `lead_source` picklists,
          // pinned by `test/actions-flows-integrity`), so a straight copy is
          // always legal. The two opt-outs are copied,
          // never defaulted: a lead that opted out must not become a contact
          // that has not — `email_opt_out` hides Send Email and silences
          // `contact_welcome`, `do_not_call` refuses a scheduled call. A
          // REUSED contact does not come through here: see
          // `decision_contact_do_not_call`.
          //
          // The two name parts are optional since #2684 (at least one is
          // required) and are read bare: `leadRecord` is the stored row, which carries an
          // unfilled part as null rather than leaving the key out (measured
          // on 19.0.0: a lead with only 姓氏 「张伟」 converts into a contact
          // whose `first_name` is null and whose title is 「张伟」,
          // `test/person-name-at-least-one.test.ts`). The rest are optional
          // (the email since #3275) and guarded to null, which an insert reads as the omitted key
          // the template wrote (each opt-out then takes its `false` default,
          // as before).
          salutation: cel`has(leadRecord.salutation) ? leadRecord.salutation : null`,
          mobile: cel`has(leadRecord.mobile) ? leadRecord.mobile : null`,
          lead_source: cel`has(leadRecord.lead_source) ? leadRecord.lead_source : null`,
          do_not_call: cel`has(leadRecord.do_not_call) ? leadRecord.do_not_call : null`,
          email_opt_out: cel`has(leadRecord.email_opt_out) ? leadRecord.email_opt_out : null`,
          first_name: cel`leadRecord.first_name`, last_name: cel`leadRecord.last_name`,
          email: cel`has(leadRecord.email) ? leadRecord.email : null`, phone: cel`has(leadRecord.phone) ? leadRecord.phone : null`,
          title: cel`has(leadRecord.title) ? leadRecord.title : null`, crm_account: cel`accountId`,
          // Primary only when the account has none: a `true` here on an
          // account that has one would take the flag from that contact
          // (`contact_primary_per_account` keeps one per account).
          is_primary: cel`accountPrimaryContact == null`, owner_id: cel`current_user.id`,
        },
        outputVariable: 'createdContact',
      },
    },
    {
      id: 'use_new_contact', type: 'assignment', label: 'Use New Contact',
      config: { assignments: { contactId: cel`createdContact.id` } },
    },
    {
      id: 'use_existing_contact', type: 'assignment', label: 'Reuse Existing Contact',
      config: { assignments: { contactId: cel`matchedContact.id` } },
    },
    {
      // ── A reused contact keeps what it has (#2572, ruled A) ────────────
      //
      // The lead's Phone, Mobile and Title fill only the reused contact's
      // EMPTY ones; a value the contact holds is never overwritten. Each field
      // writes the contact's own value when it has one, so the write changes
      // only the blanks. Reached only when `fillContactBlanks` found one
      // (`e60` / `e61`), so a contact with nothing to add is not written.
      id: 'decision_contact_blanks', type: 'decision', label: 'Contact Has Blanks to Fill?',
    },
    {
      id: 'fill_contact_blanks', type: 'update_record', label: 'Fill Contact Blanks from Lead',
      config: {
        objectName: 'crm_contact',
        filter: { id: cel`contactId` },
        fields: {
          phone: cel`has(matchedContact.phone) && !isBlank(matchedContact.phone) ? matchedContact.phone : (has(leadRecord.phone) ? leadRecord.phone : null)`,
          mobile: cel`has(matchedContact.mobile) && !isBlank(matchedContact.mobile) ? matchedContact.mobile : (has(leadRecord.mobile) ? leadRecord.mobile : null)`,
          title: cel`has(matchedContact.title) && !isBlank(matchedContact.title) ? matchedContact.title : (has(leadRecord.title) ? leadRecord.title : null)`,
        },
      },
    },
    {
      // ── A REUSED contact keeps the stricter consent (#2068) ──────────────
      //
      // `create_contact` copies the lead's opt-outs onto a NEW contact. A
      // reused contact already holds its own answer, and an opt-out is a
      // promise to a person that a conversion never takes back — so this path
      // only ever RAISES a flag, one node per flag, and only when the lead
      // carries it. The `raise_*` nodes write the literal `true`, ⛔ never a
      // copy of `leadRecord.x`: a copy would write the lead's `false` over a contact
      // who had opted out. `crm_account` carries neither flag, so the account
      // half of "the stricter value wins" has nothing to write.
      //
      // The edges read the LEAD's flag only, not whether the contact already
      // holds it. Reading `vars.matchedContact.x` needs a
      // `has(vars.matchedContact)` guard, which
      // `test/flow-variable-conditions.test.ts` forbids on this flow (a
      // `get_record` binds it on every path) — and writing `true` over `true`
      // changes nothing.
      //
      // Branching on `e35` / `e36`, then `e38` / `e39`: each pair is TOTAL and
      // partitions by De Morgan, so exactly one edge holds on every shape
      // `get_lead` can bind — pinned in `test/flow-conversion.test.ts`.
      id: 'decision_contact_do_not_call', type: 'decision', label: 'Lead Is Do-Not-Call?',
    },
    {
      id: 'raise_contact_do_not_call', type: 'update_record', label: 'Carry Do-Not-Call to Contact',
      config: { objectName: 'crm_contact', filter: { id: cel`contactId` }, fields: { do_not_call: true } },
    },
    {
      id: 'decision_contact_email_opt_out', type: 'decision', label: 'Lead Opted Out of Email?',
    },
    {
      id: 'raise_contact_email_opt_out', type: 'update_record', label: 'Carry Email Opt-Out to Contact',
      config: { objectName: 'crm_contact', filter: { id: cel`contactId` }, fields: { email_opt_out: true } },
    },
    {
      // Branching is on edges `e16` / `e17` — see `decision_account`.
      id: 'decision_opportunity', type: 'decision', label: 'Create Opportunity?',
    },
    {
      // Campaign attribution (#2515). `crm_lead` has no campaign field: the
      // lead's campaigns are its `crm_campaign_member` rows. Every membership
      // the lead ever RESPONDED on (`has_responded`, which an unsubscribe
      // after a response keeps, #2365) with its response time; a membership
      // that never responded credits nothing.
      //
      // Read AS THE CONVERTING USER, like every read here: a member row is
      // `controlled_by_parent`, so a converter who cannot read the campaign
      // finds none of its members and the deal is filed without one — the
      // flow never names a campaign the user cannot open. `get_record` takes
      // no sort, so the pick is the next node's; the limit is far above the
      // memberships one person carries (one per campaign, #2498).
      id: 'find_responded_memberships', type: 'get_record', label: 'Find Responded Campaign Memberships',
      config: {
        objectName: 'crm_campaign_member',
        filter: { crm_lead: cel`recordId`, has_responded: true, response_date: { $ne: null } },
        fields: ['crm_campaign', 'response_date'],
        limit: 500,
        outputVariable: 'respondedMemberships',
      },
    },
    {
      // The MOST RECENT response wins (ruling 2026-11-15): the membership no
      // other one responded after. No responded membership, no campaign —
      // the deal's Campaign stays empty, never a guess. The deal is new, so
      // there is no Campaign a rep chose to keep: this is its only write of
      // the field, and a Campaign set on the deal afterwards is never touched
      // (no node of this flow updates an opportunity).
      id: 'pick_opportunity_campaign', type: 'assignment', label: 'Pick Most Recent Responded Campaign',
      config: {
        assignments: {
          opportunityCampaignId: cel`size(respondedMemberships) == 0 ? null : respondedMemberships.filter(m, !respondedMemberships.exists(o, o.response_date > m.response_date))[0].crm_campaign`,
        },
      },
    },
    {
      // `close_date` comes from the screen field, which is the only layer that
      // can carry the `isoDate(daysFromNow(90))` expression — see the
      // `closeDate` declaration. An unbound `closeDate` fails the run at this
      // node rather than inventing a quarter, which is the failure this node
      // is allowed to have.
      id: 'create_opportunity', type: 'create_record', label: 'Create Opportunity',
      config: {
        objectName: 'crm_opportunity',
        fields: {
          name: cel`opportunityName`, crm_account: cel`accountId`, primary_contact: cel`contactId`,
          amount: cel`opportunityAmount`, stage: 'prospecting', probability: 10,
          lead_source: cel`has(leadRecord.lead_source) ? leadRecord.lead_source : null`,
          close_date: cel`closeDate`, owner_id: cel`current_user.id`,
          crm_campaign: cel`opportunityCampaignId`,
        },
        outputVariable: 'createdOpportunity',
      },
    },
    {
      // Normalize both opportunity branches onto a single `opportunityId`, the
      // same pattern as accountId/contactId. ⛔ Never reference
      // `createdOpportunity.id` downstream instead: on the "No" branch the
      // create node never ran, and the unbound read fails the run (on 17.x the
      // unresolved token interpolated into the `converted_opportunity` lookup
      // as a placeholder).
      id: 'use_new_opportunity', type: 'assignment', label: 'Use New Opportunity',
      config: { assignments: { opportunityId: cel`createdOpportunity.id` } },
    },
    {
      id: 'no_opportunity', type: 'assignment', label: 'No Opportunity',
      config: { assignments: { opportunityId: null } },
    },
    {
      id: 'mark_converted', type: 'update_record', label: 'Mark Lead as Converted',
      config: {
        objectName: 'crm_lead', filter: { id: cel`recordId` },
        fields: {
          // `status: 'converted'` rides along so list views agree with the
          // conversion flags (the qualified → converted transition is legal
          // per the lead_status_progression state machine).
          is_converted: true, status: 'converted', converted_date: cel`isoDatetime(now())`,
          converted_account: cel`accountId`, converted_contact: cel`contactId`,
          converted_opportunity: cel`opportunityId`,
        },
      },
    },
    {
      // ADR-0012: deliver via the `notify` node (inbox + email). The legacy
      // `script` + `actionType:'email'` shape is a no-op stub in 7.4.
      id: 'send_notification', type: 'notify', label: 'Send Confirmation',
      config: {
        recipients: [cel`current_user.id`],
        channels: ['inbox', 'email'],
        topic: 'lead_converted',
        template: 'crm.lead_converted',
        templateData: {
          person_name: personName('leadRecord'),
          first_name: cel`leadRecord.first_name`, last_name: cel`leadRecord.last_name`,
        },
        actionUrl: '/crm_account/{{accountId}}',
      },
    },
    {
      // The account as it stands AFTER the conversion, read for the result
      // screen's approval sentence (#2297). ⛔ Not `createdAccount`: that is
      // the row as `create_account` inserted it, and `approval_status` is
      // written after the insert by `account_approval`'s approval node (its
      // `approvalStatusField` mirror), so only a fresh read can say whether
      // the account is waiting on a decision. One read covers both account
      // branches, because `accountId` is already normalized onto one id.
      //
      // The row is always there for this user: a new account is theirs
      // (`owner_id` is the converting user), and a reused one is the very row
      // `find_account` found under their own read access.
      id: 'get_result_account', type: 'get_record', label: 'Read Converted Account',
      config: { objectName: 'crm_account', filter: { id: cel`accountId` }, outputVariable: 'resultAccount' },
    },
    {
      // The approval sentence's two values, in the shape `compose_account_notice`
      // uses for the same reason: no locale pack reaches a variable's text, so
      // the sentence lives whole in the screen's translated template and these
      // only carry the account's name into exactly one of its two holes. The
      // other is `null`, which the template's `default:` turns into that
      // branch's words.
      //
      // Read from the account, ⛔ never assumed from the branch: whether a new
      // account goes through `account_approval` is decided by that flow and by
      // `account_protection`, not here, and an existing account can still be
      // waiting on the approval opened when it was created. The screen states
      // what holds for the record the rep is about to open.
      id: 'compose_result_notice', type: 'assignment', label: 'Compose Approval Notice',
      config: {
        assignments: {
          pendingApprovalAccountName: cel`has(resultAccount.approval_status) && resultAccount.approval_status == 'pending' ? resultAccount.name : null`,
          noApprovalAccountName: cel`has(resultAccount.approval_status) && resultAccount.approval_status == 'pending' ? null : resultAccount.name`,
        },
      },
    },
    {
      // THE RESULT SCREEN (#2285 ruling B, second half; #2297). The run ends
      // here instead of on a toast: the rep sees the records the conversion
      // created or reused, each as a link to its page, and whether the
      // account is waiting on an approval.
      //
      // Every write is behind this screen, so it changes nothing: Submit only
      // completes the run, and a rep who closes the dialog instead leaves a
      // lead that is already fully converted. A `record_link` field (spec
      // 18.2.0) takes no input, so the screen pauses every caller: one that
      // resumes `screen_1` through the REST door or the AI tool's
      // `resume_run` gets the run back `paused` on this screen, the
      // conversion already written and the links' ids on it, and one more
      // resume with no values completes it.
      //
      // The opportunity link is always declared. With no opportunity,
      // `opportunityId` is `null` and the console shows "—" with no link, which
      // says what happened. It cannot be hidden instead: a screen field's
      // `visibleWhen` reads only the values the dialog collects, and the
      // dialog never seeds a `record_link` field's value.
      //
      // The sentence for an account that needs no approval says where the
      // lead went, not what is absent: "No account approval is pending for
      // X" read as a warning on the screen's first line (#2432 row 7).
      //
      // Translated as `screens.result` in the packs.
      id: 'result', type: 'screen', label: 'Lead Converted',
      config: {
        description: '{{ pendingApprovalAccountName | default:"The lead is now part of the account " }}{{ noApprovalAccountName | default:" is waiting for account approval by a sales manager" }}.',
        fields: [
          { name: 'accountLink', label: 'Account', type: 'record_link', reference: 'crm_account', defaultValue: cel`accountId` },
          { name: 'contactLink', label: 'Contact', type: 'record_link', reference: 'crm_contact', defaultValue: cel`contactId` },
          { name: 'opportunityLink', label: 'Opportunity', type: 'record_link', reference: 'crm_opportunity', defaultValue: cel`opportunityId` },
        ],
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],

  edges: [
    // ⛔ A retired edge's id stays VACANT and every surviving edge keeps the id
    // it has always had — `e1`, `e2`, `e3`, `e4`, `e7`, `e12`, `e15`, `e20`,
    // `e26`, `e30`, `e31`, `e33`, `e44` and `e49` are gaps on purpose.
    // Renumbering to close a gap rewrites ids that other notes, tests and run
    // logs refer to.
    { id: 'e0', source: 'start', target: 'get_lead', type: 'default' },
    // ⛔ When you add an edge, take the next id AFTER THE HIGHEST IN USE — do
    // not reuse a vacant one, and do not assume an unused-looking id is free.
    // A duplicate id is INERT (traversal filters out-edges by `source`, never
    // by `id`), so nothing fails and the collision survives to trap the next
    // editor picking out of the sequence. `e1`, `e2`, `e3`, `e4`, `e7`, `e12`,
    // `e15`, `e20`, `e26`, `e30`, `e31`, `e33`, `e44` and `e49` are vacant retired ids
    // and stay that way; `e27` is above the highest live id, not a gap-fill.
    { id: 'e27', source: 'get_lead', target: 'decision_approval', type: 'default' },
    // ── The approval gate (REQ-0005 step 7) ────────────────────────────
    //
    // The same TOTAL, PARTITIONING pair the duplicate verdict below is written
    // as, and for the same measured reason: a decision node declaring no
    // `config.conditions` takes EVERY out-edge whose condition holds, in
    // parallel, so two overlapping guards would refuse the conversion and
    // continue it in one run. `e29` is `e28` negated by De Morgan.
    //
    // ⚠️ The polarity is fail-OPEN, unlike the duplicate branch, and that is the
    // gate's off switch rather than a slip. Only the two verdicts a live
    // approval writes refuse; `not_required` — the shipped default — and an
    // absent column (a lead from before the field existed) both continue, so
    // with the gate off this pair is invisible and conversion behaves exactly as
    // it did before. `lead.hook.ts` and `convert_lead.visible` carry the same
    // polarity, because the three have to agree about what "off" means.
    { id: 'e28', source: 'decision_approval', target: 'refuse_unapproved', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.conversion_approval_status)
      && (vars.leadRecord.conversion_approval_status == "pending" || vars.leadRecord.conversion_approval_status == "rejected")`, label: 'Not approved' },
    { id: 'e29', source: 'decision_approval', target: 'decision_duplicate', type: 'default', condition: P`!has(vars.leadRecord) || !has(vars.leadRecord.conversion_approval_status)
      || (vars.leadRecord.conversion_approval_status != "pending" && vars.leadRecord.conversion_approval_status != "rejected")`, label: 'Clear' },
    // ⚠️ Both conditions are TOTAL, and on this surface that is not a style
    // preference: a flow condition is interpreted strict CEL on every run, and
    // an unguarded field read against a driver that omits absent columns
    // (`driver-memory` / `driver-mongodb`) aborts — which FAILS THE RUN, so an
    // unguarded read here would make ordinary leads unconvertible. Measured, in
    // exactly that shape: `condition failed to evaluate as CEL: No such key:
    // duplicate_status`. The full table is in
    // `test/flow-condition-totality.test.ts`.
    //
    // TWO guards, in the spelling `test/flow-variable-conditions.test.ts`
    // requires, and the outer one is not decoration: `vars.leadRecord` is a
    // KEY, so a plain `vars.leadRecord != null` would itself abort with
    // `Unknown variable` on the run where `get_lead` bound nothing — the guard
    // would be the fault it was written to prevent. `has(vars.leadRecord)`
    // answers instead of reading.
    //
    // The THREE edges PARTITION by De Morgan (`!(a && b && c)` written out as
    // `!a || !b || !c`, with the two verdict tests conjoined under the last
    // term), so exactly one is true for every record shape, including the
    // shapes where the column, the row or both are missing.
    //
    // ⛔ `e22`'s third term must carry BOTH inequalities. A decision node that
    // declares no `config.conditions` reports no branch, so traversal takes
    // EVERY out-edge whose condition holds, IN PARALLEL — with `e22` left at
    // `!= "suspected"` a confirmed lead satisfies `e22` AND `e25`, showing the
    // refusal and converting the lead in the same run. Measured on
    // `AutomationEngine.evaluateCondition` across all seven record shapes; the
    // pin is in `test/lead-duplicate-visibility.test.ts`.
    { id: 'e21', source: 'decision_duplicate', target: 'warn_duplicate', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.duplicate_status) && vars.leadRecord.duplicate_status == "suspected" && (!has(vars.leadRecord.duplicate_matched_by) || vars.leadRecord.duplicate_matched_by != "phone")`, label: 'Suspected, same email' },
    { id: 'e21_phone', source: 'decision_duplicate', target: 'warn_phone_duplicate', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.duplicate_status) && vars.leadRecord.duplicate_status == "suspected" && has(vars.leadRecord.duplicate_matched_by) && vars.leadRecord.duplicate_matched_by == "phone"`, label: 'Suspected, same phone' },
    { id: 'e25', source: 'decision_duplicate', target: 'refuse_confirmed_duplicate', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.duplicate_status) && vars.leadRecord.duplicate_status == "confirmed"`, label: 'Confirmed' },
    { id: 'e22', source: 'decision_duplicate', target: 'no_duplicate_warning', type: 'default', condition: P`!has(vars.leadRecord) || !has(vars.leadRecord.duplicate_status) || (vars.leadRecord.duplicate_status != "suspected" && vars.leadRecord.duplicate_status != "confirmed")`, label: 'Clean' },
    // Every clear duplicate branch passes the match-key guard before the form.
    { id: 'e23', source: 'warn_duplicate', target: 'decision_match_key', type: 'default' },
    { id: 'e23_phone', source: 'warn_phone_duplicate', target: 'decision_match_key', type: 'default' },
    { id: 'e24', source: 'no_duplicate_warning', target: 'decision_match_key', type: 'default' },
    // ── The match-key guard (#2017) ────────────────────────────────────
    //
    // TOTAL and PARTITIONING, for the reason recorded at `e28` / `e29`: `e32`
    // is `e48` negated by De Morgan, so exactly one holds for every shape
    // `get_lead` can bind — unbound, a null row, the column absent, null,
    // empty, or keyed. `has()` alone is not the test: on a row that carries
    // the column as null it answers true, so the value needs `isBlank` too.
    // Fail-CLOSED, unlike the approval gate: without a key there is nothing to
    // match on, and a guess is the defect.
    //
    // `e31` (decision_match_key → screen_1) is RETIRED and stays vacant
    // (#2073 item 8): the account match sits between them now, so the screen
    // can say which account the lead will join. `e48` carries `e31`'s
    // condition unchanged, onto `find_account`; `e67` and `e50` lead on
    // through the notice to the screen.
    { id: 'e48', source: 'decision_match_key', target: 'find_account', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.company_normalized) && !isBlank(vars.leadRecord.company_normalized)`, label: 'Has match key' },
    { id: 'e32', source: 'decision_match_key', target: 'refuse_no_match_key', type: 'default', condition: P`!has(vars.leadRecord) || !has(vars.leadRecord.company_normalized) || isBlank(vars.leadRecord.company_normalized)`, label: 'No match key' },
    // `find_contact` runs before the screen since #2572, so the screen can
    // name the contact: `e68` leads to it, `e58` on to the notices, and
    // `e10` (`find_contact` → `decision_contact`) is retired for `e8` / `e9`.
    // `e49` (`find_account` → `find_contact`) is RETIRED and stays vacant
    // (#3275): only a lead with an email looks for its contact. `e68` / `e69`
    // are TOTAL and PARTITIONING, for the reason recorded at `e28` / `e29`.
    { id: 'e67', source: 'find_account', target: 'decision_lead_email', type: 'default' },
    { id: 'e68', source: 'decision_lead_email', target: 'find_contact', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.email) && !isBlank(vars.leadRecord.email)`, label: 'Has an email' },
    { id: 'e69', source: 'decision_lead_email', target: 'no_contact_match', type: 'default', condition: P`!has(vars.leadRecord) || !has(vars.leadRecord.email) || isBlank(vars.leadRecord.email)`, label: 'No email' },
    { id: 'e70', source: 'no_contact_match', target: 'compose_account_notice', type: 'default' },
    { id: 'e58', source: 'find_contact', target: 'compose_account_notice', type: 'default' },
    { id: 'e50', source: 'compose_account_notice', target: 'screen_1', type: 'default' },
    // `e26`, `e30` and `e33` (each refusal → `end`) are RETIRED and stay
    // vacant (#2060 item 2c): `e25`, `e28` and `e32` end the run at a refusing
    // `end`, which no edge leaves, so no node that writes is downstream of a
    // refusal — every create/update sits behind `screen_1`.
    // `e2` (screen_1 → find_account) is RETIRED and stays vacant (#2060 item
    // 2b): the amount gate sits between them now, on `e43` – `e45`. The pair
    // is TOTAL and PARTITIONING (`e45` is `e51` negated by De Morgan), pinned
    // in `test/flow-conversion.test.ts`; an unticked box never reads the amount.
    // `e45` ends the run at its target, a refusing `end`: no edge leaves it.
    // `e44` (decision_amount → find_account) and `e4` (find_account →
    // decision_account) are RETIRED and stay vacant (#2073 item 8): the match
    // runs ahead of the screen now, so an accepted amount goes straight to
    // the account branch, on `e51`, which carries `e44`'s condition unchanged.
    { id: 'e43', source: 'screen_1', target: 'decision_amount', type: 'default' },
    { id: 'e51', source: 'decision_amount', target: 'decision_contact_name', type: 'default', condition: P`vars.createOpportunity != true || vars.opportunityAmount == null || vars.opportunityAmount > 0`, label: 'Amount accepted' },
    // The reused contact's name (#2572). TOTAL and PARTITIONING pairs.
    { id: 'e62', source: 'decision_contact_name', target: 'confirm_contact', type: 'default', condition: P`vars.contactNameDiffers == true`, label: 'Name differs' },
    { id: 'e63', source: 'decision_contact_name', target: 'decision_account', type: 'default', condition: P`vars.contactNameDiffers != true`, label: 'Same name or new contact' },
    { id: 'e66', source: 'confirm_contact', target: 'decision_contact_confirmed', type: 'default' },
    { id: 'e64', source: 'decision_contact_confirmed', target: 'decision_account', type: 'default', condition: P`vars.reuseContactConfirmed == true`, label: 'Confirmed' },
    { id: 'e65', source: 'decision_contact_confirmed', target: 'refuse_contact_not_confirmed', type: 'default', condition: P`vars.reuseContactConfirmed != true`, label: 'Not confirmed' },
    { id: 'e45', source: 'decision_amount', target: 'refuse_nonpositive_amount', type: 'default', condition: P`vars.createOpportunity == true && vars.opportunityAmount != null && vars.opportunityAmount <= 0`, label: 'Zero or less' },
    // Existing account → reuse; no account → create. Both converge on create_contact.
    // `find_account` is reached only with a match key (`e48`), so a match
    // here is an equality on a real key, never the has-no-value predicate.
    // ⛔ No second copy of the key test on these two edges: it could never
    // be false here, and an inert restatement of a live predicate is the
    // shape #650 retired from this repo's decision nodes.
    { id: 'e5', source: 'decision_account', target: 'use_existing_account', type: 'default', condition: P`vars.matchedAccount != null`, label: 'Existing' },
    { id: 'e6', source: 'decision_account', target: 'create_account', type: 'default', condition: P`vars.matchedAccount == null`, label: 'New' },
    // `e7` (create_account → use_new_account) is RETIRED and stays vacant
    // (#2016): the revenue copy sits between them now, on `e41` / `e42`.
    { id: 'e41', source: 'create_account', target: 'copy_account_revenue', type: 'default' },
    { id: 'e42', source: 'copy_account_revenue', target: 'use_new_account', type: 'default' },
    // Both account branches converge on the contact-dedupe lookup.
    { id: 'e8', source: 'use_new_account', target: 'decision_contact', type: 'default' },
    { id: 'e9', source: 'use_existing_account', target: 'decision_contact', type: 'default' },
    // Existing contact → reuse; none → create, after reading whether the
    // account already has a primary (`e12` retired for `e46` / `e47`, #2060
    // item 9). Both converge on decision_opportunity, the reuse path through
    // the consent raise below.
    { id: 'e11', source: 'decision_contact', target: 'use_existing_contact', type: 'default', condition: P`vars.matchedContact != null`, label: 'Existing' },
    { id: 'e46', source: 'decision_contact', target: 'find_account_primary', type: 'default', condition: P`vars.matchedContact == null`, label: 'New' },
    { id: 'e47', source: 'find_account_primary', target: 'create_contact', type: 'default' },
    { id: 'e13', source: 'create_contact', target: 'use_new_contact', type: 'default' },
    { id: 'e14', source: 'use_new_contact', target: 'decision_opportunity', type: 'default' },
    // ── The reused contact's consent raise (#2068) ─────────────────────
    //
    // `e15` (use_existing_contact → decision_opportunity) is RETIRED and stays
    // vacant; `e34` replaces it. Each pair below is TOTAL and PARTITIONING, and
    // only a flag the lead carries as `true` takes the raise.
    { id: 'e34', source: 'use_existing_contact', target: 'decision_contact_blanks', type: 'default' },
    { id: 'e60', source: 'decision_contact_blanks', target: 'fill_contact_blanks', type: 'default', condition: P`vars.fillContactBlanks == true`, label: 'Has blanks' },
    { id: 'e61', source: 'decision_contact_blanks', target: 'decision_contact_do_not_call', type: 'default', condition: P`vars.fillContactBlanks != true`, label: 'Nothing to fill' },
    { id: 'e59', source: 'fill_contact_blanks', target: 'decision_contact_do_not_call', type: 'default' },
    { id: 'e35', source: 'decision_contact_do_not_call', target: 'raise_contact_do_not_call', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.do_not_call) && vars.leadRecord.do_not_call == true`, label: 'Do not call' },
    { id: 'e36', source: 'decision_contact_do_not_call', target: 'decision_contact_email_opt_out', type: 'default', condition: P`!has(vars.leadRecord) || !has(vars.leadRecord.do_not_call) || vars.leadRecord.do_not_call != true`, label: 'Callable' },
    { id: 'e37', source: 'raise_contact_do_not_call', target: 'decision_contact_email_opt_out', type: 'default' },
    { id: 'e38', source: 'decision_contact_email_opt_out', target: 'raise_contact_email_opt_out', type: 'default', condition: P`has(vars.leadRecord) && has(vars.leadRecord.email_opt_out) && vars.leadRecord.email_opt_out == true`, label: 'Opted out' },
    { id: 'e39', source: 'decision_contact_email_opt_out', target: 'decision_opportunity', type: 'default', condition: P`!has(vars.leadRecord) || !has(vars.leadRecord.email_opt_out) || vars.leadRecord.email_opt_out != true`, label: 'Emailable' },
    { id: 'e40', source: 'raise_contact_email_opt_out', target: 'decision_opportunity', type: 'default' },
    { id: 'e16', source: 'decision_opportunity', target: 'find_responded_memberships', type: 'default', condition: P`vars.createOpportunity == true`, label: 'Yes' },
    // #2515: the Yes branch picks the campaign the new deal is credited to.
    { id: 'e56', source: 'find_responded_memberships', target: 'pick_opportunity_campaign', type: 'default' },
    { id: 'e57', source: 'pick_opportunity_campaign', target: 'create_opportunity', type: 'default' },
    { id: 'e17', source: 'decision_opportunity', target: 'no_opportunity', type: 'default', condition: P`vars.createOpportunity != true`, label: 'No' },
    { id: 'e18', source: 'create_opportunity', target: 'use_new_opportunity', type: 'default' },
    { id: 'e18a', source: 'use_new_opportunity', target: 'mark_converted', type: 'default' },
    { id: 'e18b', source: 'no_opportunity', target: 'mark_converted', type: 'default' },
    { id: 'e19', source: 'mark_converted', target: 'send_notification', type: 'default' },
    // `e20` (send_notification → end) is RETIRED and stays vacant (#2297): the
    // run ends on the result screen now, after a fresh read of the account.
    { id: 'e52', source: 'send_notification', target: 'get_result_account', type: 'default' },
    { id: 'e53', source: 'get_result_account', target: 'compose_result_notice', type: 'default' },
    { id: 'e54', source: 'compose_result_notice', target: 'result', type: 'default' },
    { id: 'e55', source: 'result', target: 'end', type: 'default' },
  ],
};
