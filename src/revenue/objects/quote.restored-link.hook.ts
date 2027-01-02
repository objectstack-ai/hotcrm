// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { createRestoredLinkHook } from '../../sales/objects/_restored-link';

/** A settled quote takes back a link only from a restore out of the recycle bin (hotcrm#3192). */
export default [createRestoredLinkHook('crm_quote', 'quote_restored_link')];
