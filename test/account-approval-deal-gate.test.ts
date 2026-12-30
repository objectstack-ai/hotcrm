// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import quoteHooks from '../src/revenue/objects/quote.hook';
import salesOrderHooks from '../src/sales/objects/sales_order.hook';
import contractHooks from '../src/sales/objects/contract.hook';
import projectHooks from '../src/psa/objects/project.hook';
import { packFor } from './helpers/composed-stack';
import { SalesOrderDraftContractFlow, SalesOrderDraftContractAccountFlow } from '../src/sales/flows/sales-order-draft-contract.flow';
import { INVOICE_KIND } from './helpers/invoice-kind';
import {
  approveAccount, hotcrmStack, signUpPerson, systemInsert, systemUpdate, committedFile, today, draftContractFromOrder,
  type Person,
} from './helpers/verify-stack';
import { PSA_ON } from './helpers/psa-composition';

type Rec = Record<string, any>;

/**
 * An account Pending or Rejected in account approval gets no new deal step
 * (hotcrm#2981, the maintainer-approved spec on hotcrm#2978, REQ-0003
 * acceptance 6).
 *
 * Refused while the account is Pending or Rejected: accepting a quote, a new
 * order, a new contract (by hand, an order contract or a framework agreement, and
 * Draft Contract from an order, hotcrm#2961) and a new Delivery project.
 * Unchanged: opportunities, quotes, activities, presales and internal
 * projects, invoices and payments, and every record the account already has.
 * An Approved account and one with no approval status (older accounts, Convert
 * Lead's, #2285) pass. A system write is judged too.
 *
 * Every leg is a real write on the shipped app booted by `@objectstack/verify`,
 * through the door a person uses (REST, an action, the Draft Contract flow) or
 * the system's own write door. The Pending account is a real one: a sales rep
 * creates it and `account_approval` opens its request. Rejected is written as
 * the system, the verdict the approval writes.
 */

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let pm: Person;
let admin: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@account-approval-deal-gate.test', {
    name: 'Gate Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  manager = await signUpPerson(verify, 'manager@account-approval-deal-gate.test', {
    name: 'Gate Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  // The projects' door is Project Delivery's: the `on` leg drives it (hotcrm#3214).
  if (PSA_ON) {
    pm = await signUpPerson(verify, 'pm@account-approval-deal-gate.test', {
      name: 'Gate PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
    });
  }
}, 120_000);

type Verdict = 'pending' | 'rejected' | 'approved' | 'empty';

const stored = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];

/**
 * A rep's new account, with its contact, at `verdict`. Every account starts
 * the real way, from a person's create, so `account_approval` opens its
 * request and mirrors Pending onto it; the other verdicts are then written as
 * the system, as the approval (or, for empty, an account older than the
 * column) leaves them.
 */
const accountAt = async (verdict: Verdict): Promise<{ account: string; contact: string; name: string }> => {
  const n = ++k;
  const name = `Gatekeeper Holdings ${n}`;
  const account = String((await verify.hooks.run('crm_account', 'insert', { name }, { as: rep.token })).id);
  await vi.waitFor(async () => {
    expect((await stored('crm_account', account))?.approval_status, 'the new account was not sent for approval').toBe('pending');
  }, { timeout: 10_000, interval: 50 });
  const contact = String((await verify.hooks.run('crm_contact', 'insert', {
    first_name: 'Gale', last_name: `Keeper ${n}`, email: `gale${n}@account-approval-deal-gate.test`, crm_account: account,
  }, { as: rep.token })).id);
  if (verdict !== 'pending') {
    await systemUpdate(verify, 'crm_account', { id: account, approval_status: verdict === 'empty' ? null : verdict });
  }
  return { account, contact, name };
};

/** Move an account to `verdict` after the fact, as the approval (or a resubmission) does. */
const setVerdict = (account: string, verdict: Verdict) =>
  systemUpdate(verify, 'crm_account', { id: account, approval_status: verdict === 'empty' ? null : verdict });

/** A REST write as `token`, in `locale`: status, code and the sentence the caller reads. */
const rest = async (method: string, path: string, token: string, body?: Rec, locale = 'en') => {
  const res = await verify.raw(`/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'accept-language': locale },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const parsed = (() => { try { return JSON.parse(text) as Rec; } catch { return {} as Rec; } })();
  return {
    status: res.status, code: parsed.code as string | undefined, message: String(parsed.error ?? ''), text,
    id: (parsed.id ?? parsed.record?.id ?? parsed.data?.id) as string | undefined,
  };
};

const HOOKS: Record<string, { list: Rec[]; name: string }> = {
  quote: { list: quoteHooks as Rec[], name: 'quote_account_approval' },
  order: { list: salesOrderHooks as Rec[], name: 'sales_order_account_approval' },
  contract: { list: contractHooks as Rec[], name: 'contract_account_approval' },
  project: { list: projectHooks as Rec[], name: 'project_account_approval' },
};
const hookOf = (door: keyof typeof HOOKS): Rec => {
  const hook = HOOKS[door]!.list.find((h) => h.name === HOOKS[door]!.name);
  if (!hook) throw new Error(`no ${HOOKS[door]!.name} hook registered`);
  return hook;
};

/** The declared sentence for `door` (English) or the pack's (a locale): Pending's, or Rejected's. */
const sentence = (door: keyof typeof HOOKS, verdict: 'pending' | 'rejected', locale?: string): string => {
  const catalogue = locale
    ? (packFor(locale) as Rec).hooks[HOOKS[door]!.name].refusals.VALIDATION_FAILED
    : hookOf(door).refusals.VALIDATION_FAILED;
  return String(verdict === 'pending' ? catalogue.message : catalogue.reasons.account_rejected.message);
};

/** The sentence a Draft Contract refusal node answers with, as the flow declares it. */
const draftRefusal = (verdict: 'pending' | 'rejected'): string => {
  const end = (SalesOrderDraftContractFlow.nodes as Rec[]).find((x) => x.id === `refuse_account_${verdict}`);
  if (!end) throw new Error(`sales_order_draft_contract has no refuse_account_${verdict} node`);
  return String(end.config.message);
};

/** The refusal a person reads: the 400 envelope and the sentence, naming no account. */
const expectRefused = (
  res: Awaited<ReturnType<typeof rest>>, door: keyof typeof HOOKS, verdict: 'pending' | 'rejected', name: string, locale?: string,
) => {
  expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
  expect(res.message).toBe(sentence(door, verdict, locale));
  expect(res.text, 'the refusal names the account').not.toContain(name);
};

// ─── The fixtures each door needs ─────────────────────────────────────────

/** A rep's deal on `account`, written as the system (it predates whatever is judged). */
const dealOn = async (account: string, contact: string): Promise<string> =>
  String((await verify.seed('crm_opportunity', [{
    name: `Gate deal ${++k}`, crm_account: account, primary_contact: contact, stage: 'proposal', amount: 3_000,
    close_date: '2030-06-30', owner_id: rep.id,
  }]))[0]!.id);

/** A rep's Presented quote with one line, on `account` — creating and presenting one is not judged. */
const presentedQuote = async (account: string, contact: string): Promise<string> => {
  const n = ++k;
  const opportunity = await dealOn(account, contact);
  const id = String((await verify.hooks.run('crm_quote', 'insert', {
    name: `Gate quote ${n}`, crm_account: account, crm_contact: contact, crm_opportunity: opportunity,
    quote_date: today(), expiration_date: '2030-12-31', payment_terms: 'due_on_receipt',
    signed_copy: await committedFile(verify, rep.id),
  }, { as: rep.token })).id);
  const [product] = await verify.seed('crm_product', [{ name: `Gate widget ${n}`, list_price: 1_500, is_active: true }]);
  await verify.hooks.run('crm_quote_line_item', 'insert', { crm_quote: id, crm_product: product!.id, quantity: 2, unit_price: 1_450 }, { as: rep.token });
  for (const status of ['in_review', 'presented']) {
    await verify.hooks.run('crm_quote', 'update', { id, status }, { as: rep.token });
  }
  return id;
};

const orderDoc = (account: string, contact?: string): Rec => ({
  name: `Gate order ${++k}`, crm_account: account, ...(contact ? { crm_contact: contact } : {}),
});

const contractDoc = (account: string, contact: string, form: 'framework' | 'other'): Rec => ({
  name: `Gate contract ${++k}`, crm_account: account, crm_contact: contact, status: 'draft', contract_form: form,
  contract_type: 'subscription', contract_value: 12_000, billing_frequency: 'monthly', payment_terms: 'net_30',
  contract_term_months: 12, start_date: '2030-01-01', end_date: '2031-01-01',
});

const projectDoc = (account: string, kind?: string): Rec => ({
  name: `Gate project ${++k}`, crm_account: account, ...(kind ? { kind } : {}),
});

const ordersOf = (account: string) => verify.rows('crm_sales_order', { crm_account: account });
const contractsOf = (account: string) => verify.rows('crm_contract', { crm_account: account });
const projectsOf = (account: string) => verify.rows('crm_project', { crm_account: account });

// ─── Refused while Pending or Rejected ────────────────────────────────────

describe.each(['pending', 'rejected'] as const)('a %s account gets no new deal step', (verdict) => {
  it('Accept Quote is refused, the quote stays Presented and no order is created', async () => {
    const { account, contact, name } = await accountAt(verdict);
    const quote = await presentedQuote(account, contact);
    const res = await rest('PATCH', `/data/crm_quote/${quote}`, rep.token, { status: 'accepted' });
    expectRefused(res, 'quote', verdict, name);
    const zh = await rest('PATCH', `/data/crm_quote/${quote}`, rep.token, { status: 'accepted' }, 'zh-CN');
    expectRefused(zh, 'quote', verdict, name, 'zh-CN');
    expect((await stored('crm_quote', quote))?.status).toBe('presented');
    // The order an acceptance creates (`quote_accepted_order`) never starts.
    await new Promise((r) => setTimeout(r, 300));
    expect(await ordersOf(account)).toEqual([]);
  }, 60_000);

  it('a system write cannot accept the quote either', async () => {
    const { account, contact } = await accountAt(verdict);
    const quote = await presentedQuote(account, contact);
    await expect(systemUpdate(verify, 'crm_quote', { id: quote, status: 'accepted' }))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
    expect((await stored('crm_quote', quote))?.status).toBe('presented');
  }, 60_000);

  it('New Order is refused for a person and for the system', async () => {
    const { account, name } = await accountAt(verdict);
    expectRefused(await rest('POST', '/data/crm_sales_order', rep.token, orderDoc(account)), 'order', verdict, name);
    expectRefused(await rest('POST', '/data/crm_sales_order', rep.token, orderDoc(account), 'zh-CN'), 'order', verdict, name, 'zh-CN');
    await expect(systemInsert(verify, 'crm_sales_order', orderDoc(account)))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
    expect(await ordersOf(account)).toEqual([]);
  }, 60_000);

  // By hand a contract is a framework agreement or Other: an order contract is
  // drafted from its order (`contract_form_and_change`), the door below.
  it.each(['framework', 'other'] as const)('a hand-made %s contract is refused', async (form) => {
    const { account, contact, name } = await accountAt(verdict);
    expectRefused(await rest('POST', '/data/crm_contract', manager.token, contractDoc(account, contact, form)), 'contract', verdict, name);
    expectRefused(
      await rest('POST', '/data/crm_contract', manager.token, contractDoc(account, contact, form), 'zh-CN'),
      'contract', verdict, name, 'zh-CN',
    );
    expect(await contractsOf(account)).toEqual([]);
  }, 60_000);

  it('Draft Contract on an existing order ends on its refusal screen, with the gate\'s sentence and nothing drafted', async () => {
    // The order was placed while the account was approved; the account is
    // then sent back to approval (or rejected), and the rep runs Draft Contract.
    const { account, contact } = await accountAt('approved');
    const order = String((await verify.hooks.run('crm_sales_order', 'insert', orderDoc(account, contact), { as: rep.token })).id);
    await setVerdict(account, verdict);
    const run = await draftContractFromOrder(verify, order, rep.token) as Rec;
    // Refused before the form question, as the flow's other refusals are: an
    // `end` with the gate's own sentence, not a run failing at the insert.
    expect(run.status, JSON.stringify(run).slice(0, 400)).toBe('refused');
    expect(run.refusalMessage).toBe(draftRefusal(verdict));
    expect(draftRefusal(verdict)).toBe(sentence('contract', verdict));
    expect((packFor('zh-CN') as Rec).flows.sales_order_draft_contract.refusals[`refuse_account_${verdict}`].message)
      .toBe(sentence('contract', verdict, 'zh-CN'));
    expect(await contractsOf(account)).toEqual([]);
    expect((await stored('crm_sales_order', order))?.crm_contract ?? null).toBeNull();
  }, 60_000);

  it.each(['order', 'framework'] as const)('the hook still backstops Draft Contract (%s) when the account leaves Approved while the form is open', async (form) => {
    const { account, contact } = await accountAt('approved');
    const order = String((await verify.hooks.run('crm_sales_order', 'insert', orderDoc(account, contact), { as: rep.token })).id);
    const started = await verify.flows.run('sales_order_draft_contract', { recordId: order, objectName: 'crm_sales_order' }, { as: rep.token }) as Rec;
    expect((started.screen as Rec | undefined)?.nodeId).toBe('choose_form');
    await setVerdict(account, verdict);
    const run = await (verify.flows.resume(started as never, { contractForm: form }, { as: rep.token }) as Promise<Rec>).catch((err: Rec) => err);
    // The insert is the elevated callee's, and it is judged like any other.
    expect(run.code).toBe('FLOW_FAILED');
    expect(run.details?.innerRefusal?.code).toBe('VALIDATION_FAILED');
    expect(String(run.details?.innerRefusal?.message)).toContain(sentence('contract', verdict));
    expect(await contractsOf(account)).toEqual([]);
    expect((await stored('crm_sales_order', order))?.crm_contract ?? null).toBeNull();
  }, 60_000);

  it.runIf(PSA_ON)('a new Delivery project is refused, and so is one that names no kind (Delivery is the default)', async () => {
    const { account, name } = await accountAt(verdict);
    expectRefused(await rest('POST', '/data/crm_project', pm.token, projectDoc(account, 'delivery')), 'project', verdict, name);
    expectRefused(await rest('POST', '/data/crm_project', pm.token, projectDoc(account, 'delivery'), 'zh-CN'), 'project', verdict, name, 'zh-CN');
    expectRefused(await rest('POST', '/data/crm_project', pm.token, projectDoc(account)), 'project', verdict, name);
    expect(await projectsOf(account)).toEqual([]);
  }, 60_000);
});

// ─── Unchanged while Pending ──────────────────────────────────────────────

describe('a pending account keeps every follow-up step, and every record it already has', () => {
  it('opportunities, quotes, activities, presales and internal projects are still created', async () => {
    const { account, contact } = await accountAt('pending');
    const deal = await rest('POST', '/data/crm_opportunity', rep.token, {
      name: `Gate follow-up ${++k}`, crm_account: account, stage: 'prospecting', amount: 5_000, close_date: '2030-06-30',
    });
    expect(deal.status, deal.text).toBe(201);
    // Creating and presenting a quote are unchanged; only accepting it waits.
    const quote = await presentedQuote(account, contact);
    expect((await stored('crm_quote', quote))?.status).toBe('presented');
    const task = await rest('POST', '/data/crm_task', rep.token, {
      subject: `Call Gale ${++k}`, status: 'not_started', related_to_type: 'crm_account', related_to_account: account,
    });
    expect(task.status, task.text).toBe(201);
    if (PSA_ON) {
      for (const kind of ['presales', 'internal']) {
        const res = await rest('POST', '/data/crm_project', pm.token, projectDoc(account, kind));
        expect(res.status, `${kind}: ${res.text}`).toBe(201);
      }
      expect((await projectsOf(account)).map((p) => p.kind).sort()).toEqual(['internal', 'presales']);
    }
  }, 60_000);

  it('an existing order is edited, confirmed, invoiced and collected; an existing contract and delivery project are edited', async () => {
    const { account, contact } = await accountAt('approved');
    const order = String((await verify.hooks.run('crm_sales_order', 'insert', { ...orderDoc(account, contact), subtotal: 1_000 }, { as: rep.token })).id);
    const contract = String((await verify.hooks.run('crm_contract', 'insert', contractDoc(account, contact, 'framework'), { as: manager.token })).id);
    const project = PSA_ON ? String((await verify.hooks.run('crm_project', 'insert', projectDoc(account, 'delivery'), { as: pm.token })).id) : undefined;
    await setVerdict(account, 'pending');

    const edited = await rest('PATCH', `/data/crm_sales_order/${order}`, rep.token, { description: 'Edited while pending' });
    expect(edited.status, edited.text).toBe(200);
    // Approved before (hotcrm#3090), so Confirm Order confirms it directly.
    await systemUpdate(verify, 'crm_sales_order', { id: order, approved_amount: 1_000_000 });
    await verify.actions.run('crm_sales_order', 'confirm_sales_order', { as: rep.token, recordId: order });
    expect((await stored('crm_sales_order', order))?.status).toBe('confirmed');
    const invoice = await rest('POST', '/data/crm_invoice', admin, {
      ...INVOICE_KIND, invoice_number: `INV-GATE-${++k}`, crm_account: account, crm_sales_order: order, issue_date: today(), amount: 400,
    });
    expect(invoice.status, invoice.text).toBe(201);
    const payment = await rest('POST', '/data/crm_payment', admin, {
      crm_account: account, crm_sales_order: order, payment_date: today(), amount: 400,
    });
    expect(payment.status, payment.text).toBe(201);

    const contractEdit = await rest('PATCH', `/data/crm_contract/${contract}`, manager.token, { description: 'Edited while pending' });
    expect(contractEdit.status, contractEdit.text).toBe(200);
    if (PSA_ON) {
      const projectEdit = await rest('PATCH', `/data/crm_project/${project}`, pm.token, { description: 'Edited while pending' });
      expect(projectEdit.status, projectEdit.text).toBe(200);
    }
  }, 60_000);
});

// ─── Approved and empty pass ──────────────────────────────────────────────

describe.each(['approved', 'empty'] as const)('an %s account: everything works as before', (verdict) => {
  it('accepts a quote (creating its order), and takes a new order, hand-made contracts and a delivery project', async () => {
    const { account, contact } = await accountAt(verdict);
    const quote = await presentedQuote(account, contact);
    const accepted = await rest('PATCH', `/data/crm_quote/${quote}`, rep.token, { status: 'accepted' });
    expect(accepted.status, accepted.text).toBe(200);
    await vi.waitFor(async () => {
      expect(await verify.rows('crm_sales_order', { crm_quote: quote }), 'the accepted quote created no order').toHaveLength(1);
    }, { timeout: 15_000, interval: 50 });
    const order = await rest('POST', '/data/crm_sales_order', rep.token, orderDoc(account));
    expect(order.status, order.text).toBe(201);
    for (const form of ['framework', 'other'] as const) {
      const res = await rest('POST', '/data/crm_contract', manager.token, contractDoc(account, contact, form));
      expect(res.status, `${form}: ${res.text}`).toBe(201);
    }
    if (PSA_ON) {
      const project = await rest('POST', '/data/crm_project', pm.token, projectDoc(account, 'delivery'));
      expect(project.status, project.text).toBe(201);
    }
  }, 60_000);
});

// ─── The construct ────────────────────────────────────────────────────────

describe('the gate is a transition gate, read as the system', () => {
  it.each(Object.keys(HOOKS) as (keyof typeof HOOKS)[])('%s: elevated read, creation (or acceptance) only', (door) => {
    const hook = hookOf(door);
    expect(hook.runAs).toBe('system');
    // AGENTS.md metadata semantics rule 7: the event list IS the gate. Only
    // the quote judges an update, and only the one that makes it Accepted.
    expect(hook.events).toEqual(door === 'quote' ? ['beforeInsert', 'beforeUpdate'] : ['beforeInsert']);
  });

  it('Draft Contract reads the account\'s approval through its elevated callee, before the form question', () => {
    const read = (SalesOrderDraftContractFlow.nodes as Rec[]).find((x) => x.id === 'read_account')!;
    expect(read.type).toBe('subflow');
    expect(read.config.flowName).toBe(SalesOrderDraftContractAccountFlow.name);
    expect(SalesOrderDraftContractAccountFlow.name).toBe('sales_order_draft_contract_account');
    expect(SalesOrderDraftContractAccountFlow.runAs).toBe('system');
    // It answers the verdict and nothing else.
    expect((SalesOrderDraftContractAccountFlow.variables as Rec[]).filter((v) => v.isOutput).map((v) => v.name)).toEqual(['approvalStatus']);
  });

  it('the four locales carry each sentence, and none names the account', () => {
    // The project's sentence is Project Delivery's pack, in a build carrying it (hotcrm#3214).
    const doors = (Object.keys(HOOKS) as (keyof typeof HOOKS)[]).filter((door) => PSA_ON || door !== 'project');
    for (const door of doors) {
      for (const locale of ['zh-CN', 'ja-JP', 'es-ES']) {
        for (const verdict of ['pending', 'rejected'] as const) {
          expect(sentence(door, verdict, locale), `${door} ${verdict} ${locale}`).toBeTruthy();
          expect(sentence(door, verdict, locale)).not.toMatch(/\{\{/);
        }
      }
    }
    // The Chinese wording is the spec's, word for word: 「该客户」, never a name.
    expect(sentence('order', 'pending', 'zh-CN')).toBe('该客户尚未通过客户审批，暂不能创建订单。请联系审批人在审批中心处理后再试。');
    expect(sentence('quote', 'pending', 'zh-CN')).toBe('该客户尚未通过客户审批，暂不能接受报价。请联系审批人在审批中心处理后再试。');
    expect(sentence('contract', 'pending', 'zh-CN')).toBe('该客户尚未通过客户审批，暂不能创建合同。请联系审批人在审批中心处理后再试。');
    if (PSA_ON) expect(sentence('project', 'pending', 'zh-CN')).toBe('该客户尚未通过客户审批，暂不能创建交付项目。请联系审批人在审批中心处理后再试。');
    for (const door of doors) {
      expect(sentence(door, 'rejected', 'zh-CN')).toBe('该客户的审批已被驳回，请修改客户信息后重新提交审批。');
    }
  });
});
