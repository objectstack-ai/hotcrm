// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { createRestoredLinkHook } from './_restored-link';

/** A closed opportunity takes back a link only from a restore out of the recycle bin (hotcrm#3192). */
export default [createRestoredLinkHook('crm_opportunity', 'opportunity_restored_link')];
