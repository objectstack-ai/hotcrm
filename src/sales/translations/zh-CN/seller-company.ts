// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusals of the seller company hook (hotcrm#3066), written once for the
 * five hooks `createSellerCompanyHook` makes: the app package's pack and the
 * packs of Revenue and Order to Cash each name them under their own hooks.
 */
export const sellerCompanyRefusals = {
  refusals: {
    VALIDATION_FAILED: {
      message: '这个业务单元是集团的顶层单元，不是公司。请选择它下面的一家公司作为卖方公司。',
      reasons: {
        switched_off: { message: '这家公司已停用，不能选为卖方公司。请选择一家启用中的公司。' },
      },
    },
    RECORD_LOCKED: {
      message: '不能用一次更新签署多份单据，因为每份单据都要留存各自卖方的名称。请逐份接受报价或激活合同。',
    },
  },
};
