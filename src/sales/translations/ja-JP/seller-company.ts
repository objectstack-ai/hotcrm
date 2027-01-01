// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusals of the seller company hook (hotcrm#3066), written once for the
 * five hooks `createSellerCompanyHook` makes: the app package's pack and the
 * packs of Revenue and Order to Cash each name them under their own hooks.
 */
export const sellerCompanyRefusals = {
  refusals: {
    VALIDATION_FAILED: {
      message: 'このビジネスユニットはグループの最上位ユニットであり、会社ではありません。販売会社には、その下にある会社を選択してください。',
      reasons: {
        switched_off: { message: 'この会社は無効になっているため、販売会社に選択できません。有効な会社を選択してください。' },
      },
    },
    RECORD_LOCKED: {
      message: '一度の更新で複数の書類に署名することはできません。書類ごとに、それぞれの販売会社の名称を残すためです。見積は 1 件ずつ承認済みにし、契約は 1 件ずつ有効化してください。',
    },
  },
};
