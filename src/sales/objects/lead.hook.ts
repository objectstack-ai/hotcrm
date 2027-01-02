// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi, HookTextContext } from './_hook-api';

/**
 * Lead automation hook.
 *
 * - Auto-scores incoming leads into `rating` (1-5) using industry/title/email/phone weights.
 * - Refuses edits to a converted lead — but not the engine's reference cleanup,
 *   so a converted lead never makes its conversion products undeletable.
 * - When status flips to `qualified`, schedules a follow-up `crm_task` for the current user.
 * - Normalizes `email` and flags a re-captured address as a suspected duplicate.
 */

// ⚠️ The scoring constants and `computeRating` live INSIDE `lead_automation`'s
// handler: L2 hook bodies run body-only in the QuickJS sandbox, so module scope
// is not reachable at runtime. Tune the weights in the handler — a module-level
// copy is dead code that silently diverges from the copy that actually runs.

/**
 * Who owns a NEW lead is not this file's answer. Since @objectstack 18.3.0 the
 * declared assignment rule `lead_intake_assignment`
 * (`src/sales/assignment-rules/lead.assignment-rule.ts`, ADR-0142 D5) routes an
 * ownerless new lead into the `lead_intake` queue and hands it to the
 * least-loaded rep, after every beforeInsert hook here has run — so the guest
 * owner strip in `lead_automation` below always precedes it. The app's former
 * round-robin hook, `lead_auto_assign`, was deleted with that adoption
 * (hotcrm#2395).
 */

const leadHook: Hook = {
  name: 'lead_automation',
  object: 'crm_lead',
  events: ['beforeInsert', 'beforeUpdate', 'afterUpdate'],
  priority: 200,
  description:
    'Score new leads, lock converted leads, and create follow-up task on qualification.',
  // `target`, `subject` and `fields` are the English phrases the handler
  // composes (with the field labels it writes out); the other languages name
  // the lead from `lead` and leave the attempted fields to the English log.
  refusals: {
    RECORD_LOCKED: {
      message: 'Cannot change {{fields}} on {{subject}}; only its Description and Notes can still be edited. Make changes on the converted records instead.',
      status: 409,
      params: ['target', 'subject', 'fields', 'lead'],
      reasons: {
        convert_pending: { message: 'Cannot convert {{target}}: its conversion is still awaiting approval. Conversion opens once an approver signs it off — the Conversion Approval field on the lead shows where it stands.' },
        convert_rejected: { message: 'Cannot convert {{target}}: its conversion was rejected. Conversion opens once an approver signs it off — the Conversion Approval field on the lead shows where it stands.' },
      },
    },
  },
  // The qualification follow-up task's title, in the organization's language
  // (#2522): translations at `hooks.lead_automation.texts.<key>.message` in
  // the app package's locale packs. Everyone in the organization reads the
  // task, so it is never the qualifying rep's language.
  texts: {
    follow_up_named: { message: 'Follow up with qualified lead: {{ lead }}', params: ['lead'] },
    follow_up_untitled: { message: 'Follow up with qualified lead' },
  },
  handler: async (ctx: HookContext & HookTextContext) => {
    // The refusal envelope (#1075). Mirrored from `./_refusal.ts` because a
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
    const { event, input } = ctx;

    const HIGH_VALUE_INDUSTRIES = new Set(['technology', 'finance', 'healthcare']);
    // A senior title in every language the app ships (#2946 item 8): the
    // English list alone scored 「IT 总监」 as junior, so a zh org's director
    // lost the 1.5 stars an English "IT Director" got. `\b` is a Latin word
    // boundary and never matches beside CJK text, so the CJK titles are a
    // second pattern with no boundary.
    const SENIOR_TITLE_PATTERN = /\b(ceo|cto|cfo|cio|coo|founder|fundador|fundadora|vp|vice president|vicepresidente|presidente|director|directora|head of|jefe de|jefa de)\b/i;
    const SENIOR_TITLE_CJK_PATTERN = /(总监|總監|总经理|總經理|副总|副總|总裁|總裁|首席|董事长|董事長|创始人|創始人|负责人|負責人|部長|部长|本部長|取締役|社長|役員)/;
    // A personal mailbox earns no company-email point (#3257). The WHOLE
    // domain after the last `@`, lower-cased, is compared with one list: the
    // old suffix pattern missed domains (126.com, sina.cn) and was unanchored,
    // so `someone@techqq.com` read as personal. The families below take one
    // or two labels after their name, for every country (yahoo.co.jp).
    const PERSONAL_MAIL_DOMAINS = new Set([
      'gmail.com', 'googlemail.com', 'ymail.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com',
      'proton.me', 'protonmail.com', 'qq.com', 'vip.qq.com', 'foxmail.com', '163.com', 'vip.163.com', '126.com',
      'yeah.net', 'sina.com', 'sina.cn', 'vip.sina.com', 'sohu.com', '139.com', '189.cn', 'aliyun.com', '21cn.com', 'tom.com',
      'vip.126.com', '188.com', 'vip.21cn.com', 'msn.cn', 'mail.ru', 'yandex.com', 'zoho.com', 'naver.com', 'web.de', 't-online.de',
    ]);
    const PERSONAL_MAIL_FAMILY = /^(yahoo|hotmail|outlook|live|gmx)(\.[a-z0-9-]+){1,2}$/;
    function isPersonalMailbox(email: string): boolean {
      const domain = email.slice(email.lastIndexOf('@') + 1).trim().toLowerCase().replace(/\.$/, '');
      return PERSONAL_MAIL_DOMAINS.has(domain) || PERSONAL_MAIL_FAMILY.test(domain);
    }
    function computeRating(input: Record<string, unknown>): number {
      let score = 0;
      const email = typeof input.email === 'string' ? input.email.trim() : '';
      // Phone OR mobile (#2946 item 8): a lead reached on a mobile alone was
      // scored as having no number at all.
      const phone = [input.phone, input.mobile].filter((v) => typeof v === 'string').join('').trim();
      const title = typeof input.title === 'string' ? input.title : '';
      const industry = typeof input.industry === 'string' ? input.industry : '';
      const employees = typeof input.number_of_employees === 'number' ? input.number_of_employees : 0;
      const revenue = typeof input.annual_revenue === 'number' ? input.annual_revenue : 0;
      if (email && !isPersonalMailbox(email)) score += 1;
      if (phone.length > 0) score += 0.5;
      if (SENIOR_TITLE_PATTERN.test(title) || SENIOR_TITLE_CJK_PATTERN.test(title)) score += 1.5;
      if (HIGH_VALUE_INDUSTRIES.has(industry)) score += 1;
      if (employees >= 200) score += 0.5;
      if (revenue >= 10_000_000) score += 0.5;
      // Cap at 5, floor at 1, round to WHOLE stars — `rating` is a 1-5 star
      // field; half values rendered inconsistently in the star widget.
      const clamped = Math.max(1, Math.min(5, score));
      return Math.round(clamped);
    }

    if (event === 'beforeInsert') {
      // Web-to-Lead: anonymous submissions from the public form get sensible
      // defaults stamped server-side so they cannot be spoofed by the client.
      // Guests are unauthenticated, so we identify them by the absence of
      // `ctx.user?.id`. (The `guest_portal` profile already restricts them to
      // INSERT-only on `crm_lead`.)
      //
      // ⚠️ `!ctx.session?.isSystem` is required, not decoration: a SYSTEM write
      // (seed load, backfill, seed-ownership claim) also arrives with no user id, and
      // the strip below would otherwise blank the owner and conversion state of
      // every system-written lead. The converted-lead lock further down reads
      // that same absence as the system-write signal, so the two readings have
      // to agree. `case.hook.ts`'s guest branch carries the same correction.
      const isGuestSubmission = !ctx.user?.id && !ctx.session?.isSystem;
      if (isGuestSubmission) {
        if (!input.lead_source) input.lead_source = 'web';
        if (!input.status)      input.status      = 'new';
        // Never trust client-supplied conversion / ownership fields on a public
        // form — OVERWRITE them with a safe value.
        //
        // ✅ HISTORY, RESOLVED — and the conclusion is unchanged. Through
        // 17.2.0, `delete input.x` in a hook was a SILENT NO-OP: ObjectQL's
        // flat-record input Proxy had no `deleteProperty` trap, so the key
        // survived the delete and reached storage, while an ASSIGNMENT to the
        // same key on the same `input` landed normally. This block was ten
        // `delete` statements and every one of them did nothing; the symptom was
        // a guest insert storing `is_converted: true` and an `owner_id` it
        // supplied itself. Assignment is what this block uses.
        //
        // Upstream objectstack#12277 shipped in **17.3.0**, so every later
        // pin carries the fix and `delete` is effective on both execution paths.
        // ⛔ That is still not a licence to spell this block with `delete`: the
        // assignments are load-bearing as WRITES — `lead_duplicate_check` stands
        // down only on a NON-BLANK verdict, so these columns must arrive `null`
        // rather than ABSENT. `case.hook.ts`'s copy carries the full note and
        // the measurement; `test/hook-input-shape.test.ts` pins the new contract.
        //
        // `null` is the no-value spelling throughout, and it is load-bearing
        // twice over: the platform's assignment step routes a lead whose
        // `owner_id` is empty (ADR-0142 D5, `lead_intake_assignment`), and
        // `lead_duplicate_check` stands down only on a NON-BLANK
        // `duplicate_status` / `duplicate_of_type` — where its own `isBlank`
        // counts `null` as blank. Both therefore still run on a sanitised guest
        // submission, which is exactly what the removed deletes were for.
        input.is_converted           = false;
        input.converted_account      = null;
        input.converted_contact      = null;
        input.converted_opportunity  = null;
        input.converted_date         = null;
        input.owner_id               = null;
        // Same reasoning for the duplicate link: a submitter who can post
        // `duplicate_status: 'confirmed'` can switch OFF the intake dedupe for
        // their own submission (`lead_duplicate_check` stands down on a record
        // that already carries a verdict) and park a link to any record id they
        // care to guess. Guests state facts about themselves, never about the
        // pipeline.
        input.duplicate_of_type      = null;
        input.duplicate_of_lead      = null;
        input.duplicate_of_contact   = null;
        input.duplicate_status       = null;
      }

      if (typeof input.rating !== 'number') {
        input.rating = computeRating(input);
      }
    }

    // ── The conversion approval gate (REQ-0005 step 7) ─────────────────
    //
    // 「线索对应审批流程，审批通过后方可转化为正式商机」. This is the WRITE-PATH
    // half of the gate; `convert_lead`'s `visible` predicate is the other, and
    // it only hides a button. Hiding a button is not a control: the conversion
    // screen flow is reachable over REST (`POST /automation/lead_conversion/
    // trigger`), and so is a bare `PATCH` that sets `is_converted` itself. Both
    // land HERE, because both are an update to `crm_lead`.
    //
    // ⚠️ A TRANSITION GATE, not an invariant (AGENTS.md metadata semantics rule
    // 7), and the difference is the `!wasConverted` term rather than a comment
    // claiming it. The refusal is conditioned on the record CROSSING into
    // converted on THIS write; a lead that was already converted before the
    // gate existed is untouched by it forever, whatever its approval column
    // says (REQ-0005 acceptance 4). ⛔ Never restate this as a `validations[]`
    // script: a validation is evaluated against `{...previous, ...data}`, where
    // "already converted" and "converting now" are the same state, so it would
    // brick every later write to every historical converted lead.
    //
    // ⚠️ The verdict is read off `previous`, never off `input`. The approval
    // column is `readonly: true`, so a caller-supplied value is stripped before
    // storage on the non-system path — but `stripReadonlyFields` is not a thing
    // this guard may lean on (it does not run on inserts, nor for a system
    // write), and reading the STORED verdict is the correct semantics anyway:
    // what may convert a lead is what an approver decided, not what the writer
    // attached to the request.
    //
    // ⚠️ Fail OPEN on an absent or unrecognised verdict, and that is the gate's
    // off switch, not an oversight. With the gate off — the shipped default —
    // every lead carries `not_required`, and a lead that predates the column
    // carries nothing at all; both must convert exactly as they did before this
    // field existed. So only the two verdicts a live approval actually writes
    // refuse. (`convert_lead`'s predicate carries the same polarity and the
    // same reason, against its own fail-CLOSED neighbours.)
    //
    // ⚠️ "Already converted" is `is_converted`, the same reading as the lock
    // below (#2189). A lead stored at Converted with nothing converted is NOT
    // converted, so setting `is_converted` on it is a conversion this gate
    // judges — reading the status here as well would let exactly that write
    // past an approval the lock no longer stands in front of.
    // ── First contact moves a New lead to Contacted (#2540, ruled A) ──────
    //
    // Contacted is a fact, not a judgement, and the app already records it
    // in the same moment: every logged call, meeting or email reaches the
    // lead as a write of `last_contacted_date` (`event_activity_bubble` for a
    // held event, `task_activity_bubble` for a completed task). So the status
    // follows that write here, the one place every writer passes through,
    // rather than in each bubble.
    //
    // Only from New, and only when this write does not set the status
    // itself: a later contact finds the lead Contacted already and changes
    // nothing, and Qualified, Unqualified and Converted are left alone. The
    // state machine allows New → Contacted, and `trackHistory` on `status`
    // puts the change on the lead's timeline.
    if (event === 'beforeUpdate') {
      const previous = ctx.previous;
      const stampsContact =
        input.last_contacted_date !== undefined && input.last_contacted_date !== null && input.last_contacted_date !== '';
      if (stampsContact && input.status === undefined && previous?.status === 'new') {
        input.status = 'contacted';
      }
    }

    if (event === 'beforeUpdate') {
      const previous = ctx.previous;
      const wasConverted = previous?.is_converted === true;
      const isConverting =
        !wasConverted && (input.is_converted === true || input.status === 'converted');
      const verdict = previous?.conversion_approval_status;
      if (isConverting && (verdict === 'pending' || verdict === 'rejected')) {
        // Name the lead the way `display_title` does — see the converted-lead
        // lock below for why an id never appears in a sentence a user reads.
        // A CJK family name comes first, with no space (#2431): the rule of
        // `personNameSource` (`./_person-name.ts`), whose character class
        // `test/person-name-order.test.ts` holds this literal equal to.
        const [given, family] = [previous?.first_name, previous?.last_name]
          .map((part) => (typeof part === 'string' ? part.trim() : ''));
        const person = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
          ? `${family}${given}`
          : [given, family].filter(Boolean).join(' ');
        const company =
          typeof previous?.company === 'string' ? previous.company.trim() : '';
        const label = [person, company].filter(Boolean).join(' - ');
        const state = verdict === 'rejected' ? 'was rejected' : 'is still awaiting approval';
        throw Object.assign(refuse(
          `Cannot convert ${label ? `lead ${label}` : 'this lead'}: its conversion ${state}. Conversion opens once an approver signs it off — the Conversion Approval field on the lead shows where it stands.`,
          'RECORD_LOCKED',
          409,
        ), { reason: verdict === 'rejected' ? 'convert_rejected' : 'convert_pending', params: { target: label ? `lead ${label}` : 'this lead', lead: label } });
      }
    }

    // Converted-lead lock — USER edits only (`ctx.user?.id` is this repo's
    // system-write signal, cf. opportunity/quote/account hooks): a blanket
    // throw also rejected system writes (seed-ownership claims, flow
    // backfills). Narrative notes and framework-managed columns stay editable;
    // identity and conversion fields stay locked.
    //
    // This is the ONLY converted-lead guard — there is deliberately no second,
    // friendlier script validation over the same four identity fields, because
    // this throw always won the race and a second layer could only drift. The
    // message below therefore has to carry the whole story, hence the
    // attempted-field list.
    //
    // ⚠️ The lock keys on `is_converted`, ⛔ not on `status` (#2189). The
    // conversion flow writes the two together, so for every lead it converted
    // they agree; they disagree only on a lead that reached Converted some
    // other way, with no account or contact behind it. Reading the status too
    // froze such a lead for good, telling the user to "make changes on the
    // converted records" when there were none. A write into that state is now
    // refused by the `converted_only_by_conversion` validation on `crm_lead`,
    // and a lead stored in it before the rule is released: it can be edited
    // again, its status set back, and Convert Lead then converts it.
    if (event === 'beforeUpdate' && ctx.user?.id) {
      const previous = ctx.previous;
      const wasConverted = previous?.is_converted === true;
      if (wasConverted) {
        const ALLOWED = new Set([
          'description', 'notes',
          // The stored record title (#2230): the engine computes it before this
          // hook, so a write carries it whenever the stored value differs from
          // the computed one. Its inputs are frozen here, so that is only a row
          // stored before the title was (the backfill's re-save).
          'display_title',
          // The stored 姓名 (#2703), computed the same way and frozen the same
          // way: a lead saved while it was a formula holds NULL until a write
          // computes it, so on a self-run upgrade the first Description or
          // Notes edit, or the delete of its contact, carries it.
          'full_name',
          // Framework-managed / system columns (cf. opportunity.hook.ts).
          'id', 'owner_id', 'created_at', 'updated_at',
          'created_by', 'updated_by', 'space_id', 'organization_id', 'org_id', 'version',
        ]);
        const violating = Object.keys(input).filter(
          (k) => !ALLOWED.has(k) && input[k] !== previous?.[k],
        );
        if (violating.length > 0) {
          // Every lookup on `crm_lead` a referential clear can attack.
          const REFERENCE_FIELDS = new Set([
            'converted_account', 'converted_contact', 'converted_opportunity',
            'duplicate_of_lead', 'duplicate_of_contact',
          ]);
          // ───────────────────────────────────── the reference-cleanup yield ──
          // #720. The engine implements `deleteBehavior: 'set_null'` by UPDATING
          // the row that HOLDS the lookup, so deleting the account / contact /
          // opportunity a converted lead points at (or the lead / contact it was
          // flagged as a duplicate of) arrives here as an ordinary user
          // `beforeUpdate` — and this lock refused it, which made a converted
          // lead able to keep all three of its conversion products undeletable
          // forever (a GDPR erasure that cannot be carried out).
          //
          // Measured on 17.1.0 — the version this repo pinned AT THE TIME of
          // the measurement, not the current pin (the cascade shape below has
          // NOT been re-measured on any later pin — not 17.3.0, #1676, not
          // 17.4.0, PR #1814, and not 17.5.0) — with a probe hook at priority 199 immediately
          // ahead of each guard, not assumed.
          // The engine builds its cleanup write on the CALLER's own context
          // plus two engine keys, so on the path a REST `DELETE` takes, the
          // cascade and a user's hand-clear of the same lookup are identical
          // everywhere a guard can look: payload
          // `{ id, <link>: null, updated_at, updated_by }`, `ctx.user` the
          // CALLER, `ctx.session` the caller's own `{ userId, isSystem }`.
          // (Both `updated_by` and the identity drop out together when the
          // DELETE itself carried no `userId` — a rig artefact, not this app's
          // path.) So the WRITE SHAPE is not a discriminator, and the yield
          // below is not one either: it lets ANY caller clear a declared link
          // on a settled record. That is the trade #720 accepted, not a side
          // effect of it.
          //
          // ⚠️ A marker DOES reach a hook — and is deliberately not read. An
          // earlier version of this note concluded "no marker reaches a hook,
          // and the WRITE SHAPE is the only evidence there is"; it reasoned
          // only about `ctx.session`, whose allow-list really does omit
          // `__`-prefixed operation-private keys, and missed the other route
          // into the context. `ObjectQL.cascadeDeleteRelations` builds
          // `{ ...context, __referentialFieldClear: true }`, readable at
          // `ctx.api.executionContext.__referentialFieldClear`: measured `true`
          // on every cascade into `crm_opportunity`, `crm_quote` and
          // `crm_lead`, `undefined` on every hand-clear (#1165, #1412).
          //
          // ⛔ The #1165 ruling (2026-08-25) reviewed that and upheld NOT
          // reading it, on two grounds. It is an operation-private key — an
          // undeclared dependency that can vanish in a patch release. And
          // reachability through the SHIPPED path is unproven: a hook body runs
          // body-only in QuickJS, where `buildSandboxApi` passes `engineCtx.api`
          // only when that exposes `object()`, and otherwise a shim with no
          // `executionContext` at all. Green in a kernel rig and silently false
          // in production is the worst outcome a guard can have. The declared
          // replacement `ctx.referentialFieldClear` is asked for upstream as
          // objectstack-ai/objectstack#13644.
          //
          // ⛔ Keep this narrow (maintainer's ruling on #720, Option A): a write
          // yields ONLY when every one of its non-system changes is a DECLARED
          // link going from a value to `null`. One business field alongside it,
          // or a link repointed to a NEW value, and the refusal below still
          // fires. The three freeze guards share this block verbatim — sharing
          // it as an imported helper is not possible (hook bodies run body-only
          // in the sandbox and cannot reach module scope), so
          // `test/freeze-guard-reference-cleanup.test.ts` pins the three copies
          // as identical text and pins both directions of the narrowness.
          const isReferenceCleanup = violating.every(
            (k) => REFERENCE_FIELDS.has(k) && input[k] === null && previous?.[k] != null,
          );
          if (isReferenceCleanup) return;
          // hotcrm#3192: an EMPTY link being filled is what a restore from the
          // recycle bin writes. ⛔ Not allowed here, only handed on: the
          // `*_restored_link` hook right after this one (`_restored-link.ts`)
          // refuses it unless the delete's own entry names this very link.
          const isLinkFill = violating.every(
            (k) => REFERENCE_FIELDS.has(k) && input[k] != null && previous?.[k] == null,
          );
          if (isLinkFill) return;

          // Name the lead the way `crm_lead.display_title` does — the person
          // and the company, joined — rather than appending the record id,
          // which is unmatchable against every lead surface in this app (record
          // page, list view, breadcrumb, lookup picker), all of which title a
          // lead `Ada Lovelace - Acme`. Composed from the two stored columns
          // because a lead stored before its title was (#2230) holds none.
          // A CJK family name comes first, with no space (#2431): the rule of
          // `personNameSource` (`./_person-name.ts`), whose character class
          // `test/person-name-order.test.ts` holds this literal equal to.
          const [given, family] = [previous?.first_name, previous?.last_name]
            .map((part) => (typeof part === 'string' ? part.trim() : ''));
          const person = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
            ? `${family}${given}`
            : [given, family].filter(Boolean).join(' ');
          const company =
            typeof previous?.company === 'string' ? previous.company.trim() : '';
          const label = [person, company].filter(Boolean).join(' - ');
          const lead = label ? `converted lead ${label}` : 'a converted lead';

          // Two sentences, one per reader (#2338 item 14), the shape the
          // closed-deal freeze took for item 12. The message is the diagnostic
          // and keeps the attempted API keys — nothing gets a turn after this
          // throw, so it is the only place a log or an API caller learns which
          // key tripped the lock, and `test/converted-lead-guard.test.ts` pins
          // it. The `userMessage` is what the console shows, and it names the
          // same fields by their labels: users were shown "(attempted:
          // company)". A lowered body cannot read the object's metadata, so the
          // labels are written out here, one per field the lock holds;
          // `test/refusal-labels.test.ts` reads them off `crm_lead` and fails
          // when a field is added, relabelled or dropped without this table.
          const FIELD_LABELS: Record<string, string> = {
            salutation: 'Salutation', first_name: 'First Name', last_name: 'Last Name',
            company: 'Company', company_normalized: 'Company (Normalized)',
            title: 'Job Title', industry: 'Industry', email: 'Email', phone: 'Phone',
            mobile: 'Mobile', phone_normalized: 'Phone (Normalized)', mobile_normalized: 'Mobile (Normalized)',
            website: 'Website', status: 'Lead Status', rating: 'Lead Score',
            lead_source: 'Lead Source', need_type: 'Need Type',
            need_type_label: 'Need Type (Text)', estimated_amount: 'Estimated Amount',
            conversion_approval_status: 'Conversion Approval', is_converted: 'Converted',
            converted_account: 'Converted Account', converted_contact: 'Converted Contact',
            converted_opportunity: 'Converted Opportunity', converted_date: 'Converted Date',
            address: 'Address', annual_revenue: 'Annual Revenue',
            number_of_employees: 'Number of Employees', do_not_call: 'Do Not Call',
            email_opt_out: 'Email Opt Out', next_followup_date: 'Next Follow-up Date',
            last_contacted_date: 'Last Contacted', disqualification_reason: 'Disqualification Reason',
            duplicate_of_type: 'Duplicate Of', duplicate_of_lead: 'Duplicate Of Lead',
            duplicate_of_contact: 'Duplicate Of Contact', duplicate_status: 'Duplicate Status',
            duplicate_matched_by: 'Matched By',
          };
          // A key that is no field of `crm_lead` has no label, and keeps its spelling.
          const attempted = [...new Set(violating.map((k) => FIELD_LABELS[k] ?? k))];
          const named = attempted.length > 1
            ? `${attempted.slice(0, -1).join(', ')} and ${attempted[attempted.length - 1]}`
            : attempted[0];

          throw Object.assign(refuse(
            `Cannot edit ${lead} (attempted: ${violating.join(', ')}). Make changes on the converted records instead.`,
            'RECORD_LOCKED',
            409,
            `Cannot change ${named} on ${lead}; only its Description and Notes can still be edited. Make changes on the converted records instead.`,
          ), { params: { subject: lead, fields: named, lead: label } });
        }
      }
    }

    if (event === 'afterUpdate') {
      const previous = ctx.previous;
      const becameQualified =
        input.status === 'qualified' && previous?.status !== 'qualified';
      if (!becameQualified) return;

      const api = ctx.api as HookApi | undefined;
      if (!api) return;

      const leadId =
        (typeof input.id === 'string' && input.id) ||
        (typeof previous?.id === 'string' && previous.id) ||
        undefined;
      const ownerId =
        (typeof input.owner_id === 'string' && input.owner_id) ||
        (typeof previous?.owner_id === 'string' && previous.owner_id) ||
        ctx.user?.id;

      // ONE calendar, and it is UTC — the day step is taken with `setUTCDate`
      // because the result is rendered with `toISOString()` below. `setDate`
      // reads and writes the LOCAL calendar and preserves wall-clock time, so
      // in a DST-observing deployment a two-day step across a spring-forward
      // advances 47 h, not 48, and the rendered UTC day is one short. It is
      // invisible at `TZ=UTC`, where the two calendars coincide.
      const dueDate = new Date();
      dueDate.setUTCDate(dueDate.getUTCDate() + 2);

      // Title the task with the lead's name, not its record id. **All Tasks**
      // is where a rep starts the day; a queue of rows reading `Follow up with
      // qualified lead (EMtmaScoa3I-uYFG)` is a queue nobody can triage, and
      // the key matches nothing on any lead page or in search. Both halves
      // prefer the value THIS write is setting, since a qualifying write may be
      // renaming the lead in the same payload.
      //
      // ⚠️ The 255 cap is load-bearing, exactly as in `case.hook.ts`:
      // `crm_task.subject` declares `maxLength: 255` and the engine enforces
      // it, while `crm_lead.company` alone allows 255 — so an uncapped title is
      // rejected, and the `catch` below swallows that rejection, leaving no
      // follow-up task and no trace. Truncating the TAIL keeps the
      // discriminating head intact.
      // A CJK family name comes first, with no space (#2431): the rule of
      // `personNameSource` (`./_person-name.ts`), whose character class
      // `test/person-name-order.test.ts` holds this literal equal to.
      // A part the payload carries is the part as this write leaves it, even
      // when the write clears it (`''` or null): both parts are optional since
      // #2684, so a cleared part must not reappear in the title from the
      // pre-image. Only a part the payload does not carry is read from it.
      const [given, family] = [
        'first_name' in input ? input.first_name : previous?.first_name,
        'last_name' in input ? input.last_name : previous?.last_name,
      ]
        .map((part) => (typeof part === 'string' ? part.trim() : ''));
      const person = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
        ? `${family}${given}`
        : [given, family].filter(Boolean).join(' ');
      const company =
        (typeof input.company === 'string' && input.company.trim()) ||
        (typeof previous?.company === 'string' && previous.company.trim()) ||
        '';
      const label = [person, company].filter(Boolean).join(' - ');

      try {
        // Inside the `try`: `ctx.text` rejects when the organization's
        // Localization setting cannot be read, and that must not fail the
        // qualifying write any more than a refused insert does.
        const titled = label
          ? await ctx.text('follow_up_named', { lead: label })
          : await ctx.text('follow_up_untitled');
        await api.object('crm_task').insert({
          subject: titled.length > 255 ? `${titled.slice(0, 254)}…` : titled,
          status: 'not_started',
          priority: 'high',
          type: 'follow_up',
          due_date: dueDate.toISOString().slice(0, 10),
          // Unlike a payload stamp in a beforeInsert hook, this is a SEPARATE
          // insert on `ctx.api` — a new operation carrying the caller's context, so the
          // #3004 transfer guard does apply to it. When the qualifier is the
          // lead's own rep (`owner_id` == caller) it is not a transfer at all;
          // a manager qualifying a rep's lead holds `allowTransfer`. Any other
          // caller is denied and the catch below drops the task rather than
          // landing it on the wrong desk.
          owner_id: ownerId,
          related_to_type: 'crm_lead',
          related_to_lead: leadId,
        });
      } catch {
        // Side-effect failure must not break the parent transaction. No
        // `console` in the L2 hook sandbox — logging would throw its own
        // ReferenceError and mask the real failure (cf. #471).
      }
    }
  },
};

/**
 * Soft lead dedupe.
 *
 * A prospect who enquires twice must not be REJECTED — a re-captured address is
 * recorded as a fact instead of refused, so the public Web-to-Lead form never
 * answers a returning visitor with a save error.
 *
 * Five jobs, all `before`-phase so the values land in the same write:
 *
 * 1. **Normalize `email`** (trim + lowercase, a blank one to NULL), exactly as
 *    `contact_integrity` does on `crm_contact`. ⚠️ This is what makes the dedupe lookup below a
 *    plain equality match: there is no case-insensitive predicate to lean on —
 *    ObjectQL's `$regex` compiles to a LIKE *substring* on SQL, which would
 *    match `a@b.com` inside `xa@b.com` — so the canonical form has to be
 *    established by the PRODUCER at write time rather than worked around by
 *    every reader. Also on update: an edit reintroducing mixed case would
 *    silently make the record invisible to every later dedupe.
 *
 * 1b. **Fold `company` into `company_normalized`** — a SEPARATE column, not an
 *    in-place rewrite, because `company` is the display value the conversion
 *    flow copies onto the account it creates. It is the lead half of the pair
 *    `crm_account.name_normalized` completes, and it exists for the same reason
 *    as the email fold: the reader (a flow template) can compare two stored
 *    columns but cannot compute either one.
 *
 * 1d. **Write the phone match keys** (#3276), `phone_normalized` and
 *    `mobile_normalized`, so `+86 138 0000 1234` and `13800001234` compare
 *    equal. The rules are in `./_phone-key.ts`.
 *
 * 2. **Link a repeated address or number to the record it repeats** — on insert only.
 *    The email decides first; the numbers are compared when it found nothing.
 *    `duplicate_matched_by` says which of the two it was.
 *    An existing `crm_contact` wins over an open lead: the prospect who already
 *    became a contact is the further-along record, and the one the conversion
 *    flow would reuse anyway. Within a kind the OLDEST record wins, so a cluster
 *    of five re-submissions all point at the same origin instead of chaining.
 *
 * 3. **Retire the whole claim when the record it named is gone** — on update
 *    only, and the exact mirror of job 2: the hook that stamps a duplicate link
 *    is the one that takes it back down. See the note at the block itself.
 *
 * The write is `duplicate_status: 'suspected'` — a machine's guess, explicitly
 * distinguished from the `confirmed` verdict a human records when disqualifying
 * as a duplicate. The hook stands down on any record that already carries a
 * verdict, so `confirmed` can never be reverted to `suspected` by a later
 * write, and on any record that already names a survivor.
 *
 * Detection is INSERT-only by design: a later edit re-scanning would re-open a
 * question a human may have already closed, and the review queue
 * (`suspected_duplicates`) is the affordance for anything intake missed.
 *
 * ⚠️ Priority 300 — after `lead_automation` (200), whose guest branch strips
 * client-supplied `duplicate_*` from anonymous submissions. Running earlier
 * would let a spoofed `duplicate_status` switch this hook off.
 *
 * ## `runAs: 'system'` (#2014, AGENTS.md rule 9), and the organization pin
 *
 * Whether an address is already in the CRM is the CRM's fact, not the
 * writer's privilege. As the caller, job 2 saw only what the writer may read:
 * the anonymous form reads nothing, so a web duplicate always landed
 * unflagged, and a rep's scan missed a colleague's contact or lead. So the
 * hook elevates. Elevation reaches the insert-time reads, the only
 * `ctx.api` calls here; what it writes is the verdict, the link and which
 * detail matched on the NEW lead, nothing else. Of a record the writer may not
 * open, it copies no name and no number (#3276).
 *
 * The verdict never reaches an anonymous submitter: ruling #2014 item 4 (B)
 * waited for objectstack#22437, and since 18.0.0-next.0 the form answers the
 * new record's id and nothing else, so no public form is an email-existence
 * oracle. `test/hooks-runtime.test.ts` pins that answer through the real door.
 *
 * AGENTS.md rule 10: every read is pinned to one organization, the new lead's
 * `organization_id` when the write names one, else the writer's own, so a
 * match is never found in another organization (#3276). The anonymous form
 * names neither and lands only on an install with exactly one organization
 * (with two, the platform refuses an organization-less insert), so its
 * unpinned read has no other organization to reach.
 */
const leadDuplicateCheckHook: Hook = {
  name: 'lead_duplicate_check',
  object: 'crm_lead',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 300,
  runAs: 'system',
  description:
    'Normalize lead email and the company and phone match keys; flag a re-captured address or phone number as a suspected duplicate of the record it repeats.',
  handler: async (ctx: HookContext) => {
    // #3276. Mirrored from `./_phone-key.ts` because a lowered body has no
    // module scope; `test/phone-key.test.ts` holds every copy to it.
    function phoneKey(raw: unknown): string | null {
      if (typeof raw !== 'string' || raw.trim() === '') return null;
      // Full-width digits and signs, as a Chinese keyboard types them.
      let text = raw.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toLowerCase();
      const digits = (part: string): string => part.replace(/\D/g, '');
      // What follows a whole number is an extension or a second number.
      for (const mark of text.matchAll(/ext|x|分机|分機|内线|內線|转|轉|#|,|;|、|\//g)) {
        if (digits(text.slice(0, mark.index)).length < 7) continue;
        text = text.slice(0, mark.index);
        break;
      }
      const abroad = /^\D*\+|^\D*00/.test(text);
      // `+44 (0)20 …`: the 0 is for callers inside the country.
      if (abroad) text = text.replace(/\(0\)/, '');
      // A complete mainland number, mobile or area code and number, or nothing.
      const mainland = (number: string): string | undefined => {
        const national = number.replace(/^0/, '');
        return /^(1[3-9]\d{9}|(10|2\d)\d{8}|[3-9]\d{2}\d{7,8})$/.test(national) ? national : undefined;
      };
      const complete = (part: string): string | undefined => {
        const all = digits(part).replace(/^00+/, '');
        if (abroad) return all.startsWith('86') ? mainland(all.slice(2)) : undefined;
        return mainland(all) ?? (all.startsWith('86') ? mainland(all.slice(2)) : undefined);
      };
      let key = complete(text);
      if (key === undefined) {
        // `010-12345678-801`: an extension with no word before it.
        const tail = /^(.*\d)[\s)]*[-–—\s(*][\s(]*\d{1,6}[\s)]*$/.exec(text);
        if (tail) key = complete(tail[1]!);
      }
      if (key === undefined) {
        const all = digits(text);
        const number = abroad ? all.replace(/^0+/, '') : all;
        if (!abroad) key = number;
        else key = number.startsWith('86') ? number.slice(2).replace(/^0/, '') : `+${number}`;
      }
      const length = digits(key).length;
      return length < 7 || length > 15 ? '-' : key;
    }
    const { event, input } = ctx;

    // A duplicate cluster larger than this is pathological; every member points
    // at the same origin either way, so the scan is bounded rather than paged.
    const SCAN_LIMIT = 50;
    // The people behind one switchboard, among whom the same name is looked for.
    const SWITCHBOARD_LIMIT = 500;

    /** Absent, null or whitespace — the shape `isBlank` tests in CEL. */
    const isBlank = (value: unknown): boolean =>
      value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

    // 1. Canonical email. `input.email` is absent on a partial update; leave it
    //    alone then rather than writing an empty string over a real address.
    //    A blank one is stored as NULL (#3275), so "has no email" is one value
    //    for every reader that filters on the column.
    if (typeof input.email === 'string') {
      const canonical = input.email.trim().toLowerCase();
      input.email = canonical === '' ? null : canonical;
    }
    const email = typeof input.email === 'string' ? input.email : '';

    // 1b. Canonical COMPANY, into its own column (#626). Same doctrine as the
    //     email above — the canonical form is established by the producer at
    //     write time — but it cannot be done in place: `company` is the display
    //     value and is copied verbatim onto the account `lead_conversion`
    //     creates, so folding it would ship "acme corp" as the account name.
    //     `crm_account.name_normalized` is the other half of the pair; the flow
    //     compares the two columns because it can compute neither
    //     (`resolveToken` knows only `NOW()` / `TODAY()`).
    //
    //     Runs before the insert-only early return below, so an edit that
    //     rewrites `company` re-folds the key instead of leaving a stale one.
    //     Absent key ⇒ untouched: a partial update that never mentions
    //     `company` must not blank the match key.
    if ('company' in input) {
      const rawCompany = input.company;
      const normalizedCompany =
        typeof rawCompany === 'string'
          ? rawCompany.trim().toLowerCase().replace(/\s+/g, ' ')
          : '';
      input.company_normalized = normalizedCompany === '' ? null : normalizedCompany;
    }

    // 1d. The phone match keys (#3276), one for each of the two fields. An
    //     insert writes both, so a caller's own value never stands; an update
    //     only the one whose number it carries.
    if (event === 'beforeInsert' || 'phone' in input) input.phone_normalized = phoneKey(input.phone);
    if (event === 'beforeInsert' || 'mobile' in input) input.mobile_normalized = phoneKey(input.mobile);
    // What matched is this hook's to say, like the keys.
    if (event === 'beforeInsert') input.duplicate_matched_by = null;

    // 1c. Retire a duplicate claim once the record it named is gone.
    //
    //     ⚠️ Platform constraint. `duplicate_of_type` is a DISCRIMINATOR, and
    //     `lead.object.ts` pairs it with the lookup it names through
    //     `requiredWhen` — so "the type is set" and "that lookup is populated"
    //     are ONE fact stated in two columns. Neither lookup declares a
    //     `deleteBehavior`, so both take the spec default `set_null`, and the
    //     engine implements `set_null` by UPDATING the row that HOLDS the
    //     lookup. Deleting the contact (or lead) a lead was flagged against
    //     therefore arrives here as `{ id, duplicate_of_<x>: null, … }`, nulls
    //     one half of the pair, and the row instantly breaks its own rule — so
    //     the whole delete rolls back with `Duplicate Of Contact is required`,
    //     an error naming a field on an object the caller never addressed.
    //
    //     The blast radius is why this matters: the flag is stamped
    //     automatically at intake on any OPEN lead that merely re-uses a
    //     contact's email, so an ordinary duplicate makes that CONTACT
    //     undeletable — and because `crm_contact.crm_account` is a
    //     master-detail with `deleteBehavior: 'cascade'`, the ACCOUNT above it
    //     too. A GDPR "delete this person" request with no way to carry it out.
    //
    //     The rule restored here is one line: **the discriminator may not
    //     outlive the lookup it names.** When a write leaves that lookup blank,
    //     the claim is retired WHOLE — type and status go with the link — and
    //     the lead simply stops saying it duplicates something.
    //
    //     ⚠️ This is deliberately NOT a second spelling of #720's "is this write
    //     the engine's reference cleanup?" predicate in `lead_automation` above.
    //     Re-measured on 17.1.0 with a probe hook at priority 199: the engine's
    //     cleanup write and a user's hand-clear of the same lookup are identical
    //     in everything this block could read — identical `input`
    //     (`{ id, <link>: null, updated_at, updated_by }`), identical
    //     `ctx.user`, identical `ctx.session` — because the engine builds the
    //     cleanup on the CALLER's own context. They are not indistinguishable
    //     outright, though: a marker is reachable at
    //     `ctx.api.executionContext.__referentialFieldClear`, `true` on the
    //     cascade and `undefined` on the hand-clear. The #1165 ruling of
    //     2026-08-25 upheld NOT reading it — an operation-private key is an
    //     undeclared dependency, and a hook body in QuickJS can be handed an
    //     api shim with no `executionContext` at all (#1412; the declared
    //     replacement is asked for as objectstack-ai/objectstack#13644).
    //     None of which changes this block, and that is the point: asking "is
    //     the pair still whole?" needs no provenance at all, and answers both
    //     callers the same correct way — a lead whose link you removed no
    //     longer duplicates anything, however the removal was spelled.
    //
    //     It does NOT loosen the pairing, which is the thing to check when
    //     reading this: a write that STATES a type without naming a record is
    //     still refused by `requiredWhen`, on insert and on update. That is what
    //     the `restated` guard below protects — a payload carrying its own
    //     non-blank `duplicate_of_type` is an author's claim, so it is left for
    //     the rule to judge instead of being quietly deleted.
    //
    //     ⚠️ Priority 300 is load-bearing here, not just for job 2:
    //     `lead_automation` (200) must see the CALLER's payload before these two
    //     nulls are added to it. Its reference-cleanup yield passes a write only
    //     when every non-system change is a declared LOOKUP going value→null,
    //     and `duplicate_of_type` / `duplicate_status` are neither — so at a
    //     lower priority this block would make the converted-lead lock refuse
    //     the very cleanup that yield exists to allow.
    // D3 stand-down on the predicate path — the `email` / `company_normalized`
    // normalisation above reads only the payload, so it is batch-scoped by
    // construction and keeps running. This block is not: see `forecast.hook.ts`.
    if (event === 'beforeUpdate' && ctx.dispatch?.mode !== 'per-row') {
      const previous = ctx.previous;
      const LINK_OF_TYPE: Record<string, string> = {
        crm_lead: 'duplicate_of_lead',
        crm_contact: 'duplicate_of_contact',
      };
      const restated = 'duplicate_of_type' in input && !isBlank(input.duplicate_of_type);
      const declared = previous?.duplicate_of_type;
      const link = typeof declared === 'string' ? LINK_OF_TYPE[declared] : undefined;
      if (!restated && link && link in input && isBlank(input[link])) {
        // Two outcomes, and which applies turns on ONE question: did a human
        // ever look at these two records and agree? `duplicate_status` already
        // records exactly that, so the question is answered from the record's
        // own vocabulary rather than from a second rule restated here.
        //
        //   `confirmed` — a person compared the two records and said yes. The
        //     record it named is gone, but the VERDICT is about what the
        //     reviewer found, not about the pointer. So the claim is
        //     TOMBSTONED: the discriminator moves to `erased` and the status
        //     stands, and the lead goes on saying "confirmed duplicate of a
        //     record that has since been erased".
        //
        //   anything else — the machine's `suspected` guess, or no opinion at
        //     all. Retired WHOLE; there is no human verdict to preserve.
        //
        // ⚠️ `'erased'` is spelled INLINE on purpose. L2 hook bodies run
        // body-only in the QuickJS sandbox, so `DUPLICATE_OF_TYPE_ERASED` from
        // `lead.object.ts` would resolve at authoring time and arrive as
        // `undefined`. The canonical constant is the one in `lead.object.ts`;
        // `test/lead-duplicate-management.test.ts` pins this literal to it and
        // pins this block as its only writer, so the two cannot drift.
        //
        // The verdict is read from `previous`, and the write must be SILENT
        // about it — `'duplicate_status' in input` disqualifies the tombstone.
        // That keeps the tombstone on the erasure path and off every other one:
        // the engine's `set_null` cleanup never mentions the status, while a
        // caller that DOES mention it is managing the claim by hand, and a
        // hand-blanked pointer is not an erasure. It also means no payload can
        // manufacture a tombstone by supplying its own `confirmed`.
        if (!('duplicate_status' in input) && previous?.duplicate_status === 'confirmed') {
          input.duplicate_of_type = 'erased';
          // `duplicate_status` deliberately UNTOUCHED — it stays `confirmed`,
          // which is what keeps the surviving state readable as a verdict.
        } else {
          input.duplicate_of_type = null;
          // `duplicate_status` goes with it. Its readers in this app are the
          // `suspected_duplicates` review queue (`src/sales/views/lead.view.ts`),
          // whose whole workflow is "open the two records and compare them";
          // the `duplicate_disqualification_requires_survivor` validation,
          // which demands a NAMED survivor; the duplicate form block; and this
          // hook's own insert-time stand-down, which reads the payload and
          // never the stored row. With no link left, none of them can act on
          // `suspected`, and leaving it would park a permanently unworkable row
          // in that queue. The verdict is not lost: `duplicate_status` declares
          // `trackHistory: true`, so who decided what, and when, stays on the
          // record's field history.
          input.duplicate_status = null;
          input.duplicate_matched_by = null;
        }
      } else if (!isBlank(previous?.duplicate_matched_by)) {
        // A person who clears the claim or names another record: what matched
        // was said about the record the check found (#3276).
        const cleared = 'duplicate_status' in input && isBlank(input.duplicate_status);
        const renamed = ['duplicate_of_type', 'duplicate_of_lead', 'duplicate_of_contact']
          .some((key) => key in input && !isBlank(input[key]) && input[key] !== previous?.[key]);
        if (cleared || renamed) input.duplicate_matched_by = null;
      }
    }

    if (event !== 'beforeInsert') return;

    // 2. Never overwrite an opinion the record already carries. The
    //    `duplicate_status` half is the load-bearing one: it is what keeps a
    //    human's `confirmed` verdict safe from any later automatic write.
    if (!isBlank(input.duplicate_status) || !isBlank(input.duplicate_of_type)) return;

    const api = ctx.api as HookApi | undefined;
    if (!api) return;

    /** Oldest row wins; an undated row only wins if nothing dated is present. */
    const original = (rows: Array<Record<string, unknown>>): string | undefined => {
      let best: string | undefined;
      let bestKey = Infinity;
      for (const row of rows) {
        const id = typeof row.id === 'string' ? row.id : '';
        if (!id) continue;
        const raw = row.created_at;
        const parsed =
          typeof raw === 'string' || typeof raw === 'number' || raw instanceof Date
            ? new Date(raw as string).getTime()
            : Number.NaN;
        const key = Number.isFinite(parsed) ? parsed : Infinity;
        if (best === undefined || key < bestKey) {
          best = id;
          bestKey = key;
        }
      }
      return best;
    };

    // The rule-10 pin on the reads below (see the note above the hook).
    // The row's own first, then the writer's: a person's insert names none here.
    const organizationId = [input.organization_id, ctx.user?.organizationId, ctx.session?.organizationId]
      .find((candidate): candidate is string => typeof candidate === 'string' && candidate !== '');
    const inOrganization: Record<string, string> = organizationId ? { organization_id: organizationId } : {};

    /** The record the new lead repeats: a contact before an open lead, the oldest of its kind. */
    const link = async (
      by: 'email' | 'phone',
      read: (object: string, where: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>,
    ): Promise<boolean> => {
      const contactId = original(await read('crm_contact', inOrganization));
      // Open leads only. A predecessor that already converted is represented by
      // the contact it created, which the line above matches on the same
      // address or number — pointing at the locked lead instead would name a
      // record nobody can work.
      const leadId = contactId ? undefined : original(await read('crm_lead', { is_converted: false, ...inOrganization }));
      if (!contactId && !leadId) return false;
      input.duplicate_of_type = contactId ? 'crm_contact' : 'crm_lead';
      if (contactId) input.duplicate_of_contact = contactId;
      else input.duplicate_of_lead = leadId;
      input.duplicate_status = 'suspected';
      input.duplicate_matched_by = by;
      return true;
    };

    // Best-effort ENHANCEMENT, never a gate on the write. A failed read must not reject the very
    // submission this feature exists to accept, so the duplicate lands
    // unflagged rather than not landing at all.
    try {
      // The email decides first (#3276). ⛔ Never read with an empty one
      // (#3275): a null filter matches every record that has no email either.
      if (email && await link('email', async (object, where) => (await api.object(object).find({
        where: { email, ...where },
        fields: ['id', 'created_at'],
        top: SCAN_LIMIT,
      })) ?? [])) return;

      // Then the numbers (#3276), each in either field of the other record. A
      // mainland mobile belongs to one person and matches by itself. Any other
      // number may be a switchboard, so it takes the same name too.
      const keys = [...new Set([input.phone_normalized, input.mobile_normalized])]
        .filter((key): key is string => typeof key === 'string' && key !== '-');
      const mobiles = keys.filter((key) => /^1[3-9]\d{9}$/.test(key));
      const shared = keys.filter((key) => !mobiles.includes(key));
      // One name however it is split over the two fields, and in any letter
      // case. A family name in Chinese, Japanese or Korean script comes first,
      // the rule of `./_person-name.ts`, whose character class
      // `test/person-name-order.test.ts` holds this literal equal to.
      const nameOf = (row: Record<string, unknown>): string => {
        const [given, family] = [row.first_name, row.last_name]
          .map((part) => (typeof part === 'string' ? part.trim() : ''));
        const name = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(family)
          ? `${family}${given}`
          : `${given}${family}`;
        return name.replace(/\s+/g, '').toLowerCase();
      };
      const name = nameOf(input);
      await link('phone', async (object, where) => {
        const holding = async (numbers: string[], top: number): Promise<Array<Record<string, unknown>>> =>
          numbers.length === 0 ? [] : (await api.object(object).find({
            where: { ...where, $or: [{ phone_normalized: { $in: numbers } }, { mobile_normalized: { $in: numbers } }] },
            fields: ['id', 'created_at', 'first_name', 'last_name'],
            top,
          })) ?? [];
        return [
          ...await holding(mobiles, SCAN_LIMIT),
          ...(name ? await holding(shared, SWITCHBOARD_LIMIT) : []).filter((row) => nameOf(row) === name),
        ];
      });
    } catch {
      // Swallow: see above. (No `console` in the L2 hook sandbox.)
    }
  },
};

export default [leadHook, leadDuplicateCheckHook];
