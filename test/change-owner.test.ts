// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import { resolveUserActionTransfer } from '@objectstack/spec/data';
import stack from './helpers/composed-stack';

/**
 * Change Owner — which objects offer it, and which roles may use it (#2697).
 *
 * The platform's Change Owner action (objectstack#35315) needs two things on a
 * record: the OBJECT offers it (`userActions.transfer`, resolved by the
 * platform's `resolveUserActionTransfer`: on by default, off on a
 * `controlled_by_parent` detail), and the USER's permission set holds
 * `allowTransfer` on the object. Both halves are this app's business facts,
 * ruled on the card (maintainer, 2026-11-19), so both are pinned here as
 * whole rosters: an object or a role nobody classified turns this red.
 *
 * Resolved through the platform's own resolver, over the composed stack every
 * suite reads — ⛔ no re-implementation of the default here.
 */

type AnyRec = Record<string, any>;

const objects: AnyRec[] = (stack as any).objects ?? [];
const permissionSets: AnyRec[] = (stack as any).permissions ?? [];
const objectByName = new Map(objects.map((o) => [o.name as string, o]));

/** Business objects: everything this app authors (platform `sys_*` excluded). */
const businessObjects = objects
  .map((o) => o.name as string)
  .filter((n) => typeof n === 'string' && !n.startsWith('sys_'))
  .sort();

/**
 * The ruled classification, every business object once.
 *
 *   - `on`: offered on every record;
 *   - `off`: offered on none;
 *   - `narrowed`: on, with a per-record `visibleWhen` (pinned further down).
 */
const OFFERS: Record<string, 'on' | 'off' | 'narrowed'> = {
  // On by default, no declaration.
  crm_account: 'on',
  crm_opportunity: 'on',
  crm_task: 'on',
  crm_case: 'on',
  crm_campaign: 'on',
  crm_price_book: 'on',
  crm_knowledge_article: 'on',
  // On, narrowed by state.
  crm_lead: 'narrowed', // not once converted
  crm_event: 'narrowed', // only while planned
  // Details with a real owner: opted in against the detail default.
  crm_contact: 'on',
  crm_quote: 'on',
  crm_contract: 'on',
  crm_sales_order: 'on',
  // The owner is the actor by rule: opted out.
  crm_forecast: 'off',
  crm_expense: 'off',
  crm_expense_report: 'off',
  crm_expense_request: 'off',
  // Reference data: opted out.
  crm_product: 'off',
  crm_expense_standard: 'off',
  // The details: off by the `controlled_by_parent` default. Four also say so
  // themselves, since their owner is that of their order or contract
  // (hotcrm#3069): the payment plan, the invoice request, the invoice and the
  // payment.
  crm_article_feedback: 'off',
  crm_billing_info: 'off',
  crm_billing_milestone: 'off',
  crm_campaign_member: 'off',
  crm_contract_change: 'off',
  crm_event_attendee: 'off',
  crm_expense_request_line: 'off',
  crm_invoice: 'off',
  crm_invoice_line: 'off',
  crm_invoice_request: 'off',
  crm_invoice_request_line: 'off',
  crm_invoice_reversal: 'off',
  crm_opportunity_line_item: 'off',
  crm_payment: 'off',
  crm_price_book_entry: 'off',
  crm_quote_line_item: 'off',
  crm_sales_order_line: 'off',
};

/**
 * Who may change the owner, per role: the objects each permission set holds
 * `allowTransfer` on. A set not listed holds it nowhere.
 */
const TRANSFERS: Record<string, string[] | 'every business object'> = {
  system_admin: 'every business object',
  sales_manager: [
    'crm_account', 'crm_contact', 'crm_contract', 'crm_event', 'crm_forecast', 'crm_lead',
    'crm_opportunity', 'crm_quote', 'crm_sales_order', 'crm_task',
  ],
  // The escalation hook opens a task under the account owner
  // (`test/ownership-model.test.ts`).
  service_agent: ['crm_task'],
  // #2697: the role that owns the reassignment.
  service_director: ['crm_case'],
  marketing_user: ['crm_campaign'],
  // Implied by Modify All until hotcrm#3069 part C, written out since: it is the
  // right Move to Another Company asks for (`test/company-documents.test.ts`).
  // Change Owner itself stays off on a payment.
  ar_accountant: ['crm_payment'],
};

const transfersIn = (set: AnyRec): string[] =>
  Object.entries((set.objects ?? {}) as Record<string, AnyRec>)
    .filter(([, p]) => p?.allowTransfer === true)
    .map(([o]) => o)
    .sort();

describe('which objects offer Change Owner', () => {
  it('classifies every business object, and nothing else', () => {
    expect(businessObjects.length, 'no business objects read — the roster would pass vacuously').toBeGreaterThan(30);
    expect(Object.keys(OFFERS).sort()).toEqual(businessObjects);
  });

  it.each(Object.entries(OFFERS))('%s: %s', (name, expected) => {
    const resolved = resolveUserActionTransfer(objectByName.get(name)) as AnyRec;
    expect(resolved.enabled, `${name}: offered`).toBe(expected !== 'off');
    expect(resolved.predicates != null, `${name}: narrowed per record`).toBe(expected === 'narrowed');
  });
});

describe('a list carries no owner change of its own (#3139)', () => {
  it('leaves the owner of the ticked rows to Change Owner', () => {
    // A view's own bulk update is offered to every reader of the list, while
    // Change Owner is offered only to whoever may transfer. The accounts list
    // carried both, and a sales rep was refused on every row.
    const defs = ((stack as any).views as AnyRec[]).flatMap((view) =>
      Object.entries({ list: view.list, ...(view.listViews ?? {}) } as Record<string, AnyRec | undefined>)
        .flatMap(([key, list]) => ((list?.bulkActionDefs ?? []) as AnyRec[])
          .map((def) => ({ where: `${list?.data?.object}.${key}.${def.name}`, def }))));
    expect(defs.map((d) => d.where), 'CONTROL: the accounts list still has a bar').toContain('crm_account.list.update_tier');

    const writesOwner = defs.filter(({ def }) =>
      'owner_id' in (def.patch ?? {}) || ((def.params ?? []) as AnyRec[]).some((param) => param.name === 'owner_id'));
    expect(writesOwner.map((d) => d.where)).toEqual([]);
  });
});

describe('the per-record narrowing', () => {
  const offered = (object: string, record: AnyRec): boolean => {
    const when = objectByName.get(object)?.userActions?.transfer?.visibleWhen;
    expect(when, `${object}.userActions.transfer.visibleWhen`).toBeTruthy();
    const result = ExpressionEngine.evaluate<boolean>(when as never, { record });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    return (result as AnyRec).value === true;
  };

  it('a converted lead offers no Change Owner', () => {
    expect(offered('crm_lead', { is_converted: true, status: 'converted' })).toBe(false);
  });

  it('CONTROL — an open lead offers it, and so does the first render before the record loads', () => {
    expect(offered('crm_lead', { is_converted: false, status: 'qualified' })).toBe(true);
    expect(offered('crm_lead', {})).toBe(true);
  });

  it('a held, cancelled or no-show event offers no Change Owner (ruled B)', () => {
    for (const status of ['held', 'cancelled', 'no_show']) {
      expect(offered('crm_event', { status }), status).toBe(false);
    }
  });

  it('CONTROL — a planned event offers it, and so does the first render', () => {
    expect(offered('crm_event', { status: 'planned' })).toBe(true);
    expect(offered('crm_event', {})).toBe(true);
  });
});

describe('which roles may change the owner', () => {
  it('names only permission sets the app ships', () => {
    const shipped = new Set(permissionSets.map((p) => p.name as string));
    expect(Object.keys(TRANSFERS).filter((s) => !shipped.has(s))).toEqual([]);
  });

  it.each(permissionSets.map((p) => [p.name as string, p] as const))('%s', (name, set) => {
    const expected = TRANSFERS[name] ?? [];
    expect(transfersIn(set)).toEqual(expected === 'every business object' ? businessObjects : [...expected].sort());
  });

  it('every grant comes with edit on the same object', () => {
    const bad = permissionSets.flatMap((set) =>
      transfersIn(set)
        .filter((o) => set.objects[o]?.allowEdit !== true)
        .map((o) => `${set.name}.${o}`));
    expect(bad).toEqual([]);
  });

  it('the #2697 grants add edit and transfer, and nothing else', () => {
    // The card names edit and transfer, nothing more: no create where there was
    // none, no delete, no View All or Modify All, no wider scope.
    expect(permissionSets.find((p) => p.name === 'service_director')?.objects.crm_case).toMatchObject({
      allowCreate: false, allowRead: true, allowEdit: true, allowDelete: false,
      viewAllRecords: false, modifyAllRecords: false, allowTransfer: true, readScope: 'own',
    });
    // No write scope: the edit reaches the director's own cases, not every case it reads.
    expect(permissionSets.find((p) => p.name === 'service_director')?.objects.crm_case?.writeScope).toBeUndefined();
    for (const [set, object] of [['marketing_user', 'crm_campaign'], ['sales_manager', 'crm_contract']]) {
      const grant = permissionSets.find((p) => p.name === set)?.objects[object];
      // `sales_manager.crm_contract` holds delete since hotcrm#3087, for a
      // Draft never submitted alone (`contract_delete_guard`,
      // `test/contract-rep-drafts.test.ts`); not part of #2697.
      expect(grant?.allowDelete, `${set}.${object}`).toBe(set === 'sales_manager');
      expect(grant?.modifyAllRecords, `${set}.${object}`).toBe(false);
      // A manager changes the contracts of their own company by this scope since
      // each contract is its own owner's (hotcrm#3069 part C); before, by the
      // edit right on the account the contract followed.
      expect(grant?.writeScope, `${set}.${object}`).toBe(set === 'sales_manager' ? 'company' : undefined);
    }
  });
});
