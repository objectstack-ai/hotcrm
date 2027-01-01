// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { bootStackOnce, type VerifyStack } from '@objectstack/verify';
import artifact from '../../objectstack.config';
import { bootOptions, seedClaimSettled } from './verify-stack';

type Rec = Record<string, any>;

/** The organization of a {@link groupStack} boot, and its units by name. */
export interface Group {
  verify: VerifyStack;
  organizationId: string;
  /** The top unit: it stands for the group and is no company of its own. */
  top: Rec;
  /** 华东 and 华南, the two companies below it, each with a company profile. */
  east: Rec;
  south: Rec;
}

export const EAST_PROFILE = { legal_name: '海辰华东科技有限公司', tax_id: '91310000MA1EAST01X' };
export const SOUTH_PROFILE = { legal_name: '海辰华南科技有限公司', tax_id: '91440000MA1SOUTH2Y' };

/**
 * The app on an organization that is a group of two companies (hotcrm#3066):
 * one top unit, 华东 and 华南 below it (the shape the platform's group page
 * prescribes). A boot of its own, because the open framework allows one
 * company: `companies: 'any-number'` is the handle's stand-in for the service
 * that lifts that limit.
 */
export const groupStack = async (): Promise<Group> => {
  const verify = await bootStackOnce(artifact, bootOptions({ companies: 'any-number' }));
  await seedClaimSettled(verify);
  const organizationId = String((await verify.contextFor(await verify.signIn())).tenantId);
  const unit = async (doc: Rec): Promise<Rec> =>
    (await verify.seed('sys_business_unit', [{ kind: 'company', active: true, organization_id: organizationId, ...doc }]))[0]!;
  const top = await unit({ name: '海辰集团', code: 'HC' });
  const east = await unit({ name: '华东公司', code: 'HC-EAST', parent_business_unit_id: top.id, ...EAST_PROFILE });
  const south = await unit({ name: '华南公司', code: 'HC-SOUTH', parent_business_unit_id: top.id, ...SOUTH_PROFILE });
  return { verify, organizationId, top, east, south };
};

/** Make `userId` a member of `unit`, their primary one: the company of the records they create. */
export const joinUnit = async (group: Group, userId: string, unit: Rec): Promise<void> => {
  await group.verify.seed('sys_business_unit_member', [{ business_unit_id: unit.id, user_id: userId, is_primary: true }]);
};
