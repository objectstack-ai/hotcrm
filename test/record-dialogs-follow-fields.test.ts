// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack, { type AnyRec } from './helpers/composed-stack';
import { dialogFields, dialogOffers } from './helpers/record-dialog';

/**
 * The New and Edit dialogs follow the fields (#2820).
 *
 * On 19 the console's record create and edit surfaces load no internal form
 * view (objectstack#36425): they lay the record out by the object's field
 * groups and follow the rules on its fields. The fourteen internal forms this
 * app declared are gone, and what they curated is now said on the fields:
 *
 *  - NO PERSON TYPES IT — `uiReadonly: true`. A flow, a hook or an action is
 *    the writer; the console offers the field on no editing surface, and every
 *    server write keeps it (unlike `readonly`, which would strip a
 *    user-context hook's write).
 *  - NOT ASKED ON NEW — `showOnCreate: false`. A person fills it in later, on
 *    Edit or inline on the record.
 *
 * Each row names why. A field leaving this table is a decision about who
 * types it; make it here and on the field together.
 */

const objects = new Map<string, AnyRec>(((stack as AnyRec).objects ?? []).map((o: AnyRec) => [o.name, o]));
const views: AnyRec[] = (stack as AnyRec).views ?? [];

const NO_PERSON_TYPES: Record<string, Record<string, string>> = {
  crm_lead: {
    is_converted: 'Convert Lead writes it; `converted_flag_only_by_conversion` refuses any other way',
    converted_account: 'Convert Lead',
    converted_contact: 'Convert Lead',
    converted_opportunity: 'Convert Lead',
    converted_date: 'Convert Lead',
    last_contacted_date: 'the activity bubble and Send Email',
  },
  crm_case: {
    first_response_date: '`event.hook.ts` is its single writer',
    // Ruled 2026-11-28 (hotcrm#2820, comment 7241041044): no checkbox on Edit.
    is_sla_violated: 'the SLA sweep and the late resolve or close derive it, never a person',
  },
  crm_account: {
    converted_from_lead_id: 'Convert Lead; `account_protection` refuses any other writer',
    last_activity_date: 'the activity bubble — the churn clock',
  },
  crm_contact: {
    last_contacted_date: 'the activity bubble and Send Email',
  },
  crm_contract: {
    change_reason: 'the Change action',
    change_amendment: 'the Change action',
  },
  crm_task: {
    reminder_sent: 'the `task_due_reminder` sweep',
  },
  crm_opportunity: {
    probability: '`opportunity_lifecycle` derives it from the stage on every save (#2815)',
  },
  // hotcrm#3142: no status on the New form; the steps move it.
  crm_invoice_request: {
    status: 'born Draft; Submit, the approval, Cancel Request, Register Invoice and Invoicing Complete move it',
  },
  crm_invoice_reversal: {
    status: 'born In Approval; the approval and Register Red Reversal move it',
  },
  // hotcrm#3223: no status on the invoice's New or Edit form.
  crm_invoice: {
    status: 'born Issued, or as an import brings it in; Void, Request Red Reversal and Register Red Reversal move it',
  },
};

const NOT_ASKED_ON_NEW: Record<string, Record<string, string>> = {
  crm_lead: {
    next_followup_date: '`lead_assignment` stamps it on insert; a rep moves it later',
  },
  crm_case: {
    sla_due_date: 'the hook stamps it from the priority; a service manager may renegotiate it',
    escalation_reason: 'a new case is not escalated; Escalate Case asks for it',
    resolved_by_article: 'Close Case asks for it',
    internal_notes: 'staff prose written while working the case (#1428)',
  },
};

describe('no internal record form is declared (#2820)', () => {
  it('every view container leaves New and Edit to the fields', () => {
    const declared = views
      .filter((v) => v.form !== undefined || v.formViews?.default !== undefined || v.formViews?.create !== undefined)
      .map((v) => v.list?.data?.object ?? v.object);
    expect(declared).toEqual([]);
  });

  it('the public forms stay, as `form` items (#2843, ADR-0159)', () => {
    // A form with a consumer is a `form` item; no view carries a form at all.
    expect(views.filter((v) => v.formViews !== undefined).map((v) => v.list?.data?.object ?? v.object)).toEqual([]);
    const shared = ((stack as AnyRec).forms ?? [] as AnyRec[])
      .filter((f: AnyRec) => f.sharing?.enabled === true)
      .map((f: AnyRec) => f.name);
    expect(shared.sort()).toEqual(['crm_case.web_to_case', 'crm_lead.web_to_lead']);
  });
});

describe('fields no person types are offered on no dialog', () => {
  for (const [object, rows] of Object.entries(NO_PERSON_TYPES)) {
    for (const [field, why] of Object.entries(rows)) {
      it(`${object}.${field} — ${why}`, () => {
        const def = objects.get(object)?.fields?.[field];
        expect(def, `${object}.${field} is gone`).toBeDefined();
        expect(def.uiReadonly, `${object}.${field} is offered to a person again`).toBe(true);
        expect(def.readonly, `${object}.${field}: readonly would strip its writer`).not.toBe(true);
        expect(dialogOffers(field, def, 'create')).toBe(false);
        expect(dialogOffers(field, def, 'edit')).toBe(false);
      });
    }
  }
});

describe('fields filled in after the record exists wait for Edit', () => {
  for (const [object, rows] of Object.entries(NOT_ASKED_ON_NEW)) {
    for (const [field, why] of Object.entries(rows)) {
      it(`${object}.${field} — ${why}`, () => {
        const def = objects.get(object)?.fields?.[field];
        expect(def, `${object}.${field} is gone`).toBeDefined();
        expect(def.showOnCreate, `${object}.${field} is asked on New again`).toBe(false);
        expect(dialogOffers(field, def, 'create')).toBe(false);
        expect(dialogOffers(field, def, 'edit')).toBe(true);
      });
    }
  }
});

describe('the lead create dialog matches what the retired form offered', () => {
  it('a new lead is asked for no conversion, duplicate or follow-up field', () => {
    const offered = dialogFields(objects.get('crm_lead')!, 'create', { status: 'new' });
    for (const field of [
      ...Object.keys(NO_PERSON_TYPES.crm_lead),
      ...Object.keys(NOT_ASKED_ON_NEW.crm_lead),
      'disqualification_reason', 'duplicate_of_type', 'duplicate_of_lead', 'duplicate_of_contact', 'duplicate_status',
    ]) {
      expect(offered, field).not.toContain(field);
    }
    expect(offered).toEqual(expect.arrayContaining(['first_name', 'last_name', 'company', 'email', 'status', 'rating']));
  });
});

describe('the knowledge article dialogs name the article before its body (#3099)', () => {
  const article = objects.get('crm_knowledge_article')!;
  // The dialogs draw the groups in order, each group's fields as declared.
  const inGroupOrder = (mode: 'create' | 'edit') => {
    const offered = dialogFields(article, mode);
    return ((article.fieldGroups ?? []) as AnyRec[])
      .flatMap((g) => offered.filter((name) => article.fields[name].group === g.key));
  };

  it('New and Edit ask for title, summary, body, then the rest', () => {
    for (const mode of ['create', 'edit'] as const) {
      expect(inGroupOrder(mode), mode).toEqual([
        'title', 'summary', 'body', 'related_to_case',
        'status', 'audience', 'language',
        'category', 'tags',
      ]);
    }
  });

  it("the body's group still leads, so the record page opens on the article (#2369 row 7)", () => {
    expect(article.fieldGroups[0].key).toBe(article.fields.body.group);
  });
});
