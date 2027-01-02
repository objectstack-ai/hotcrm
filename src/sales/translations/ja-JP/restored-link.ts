// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusal of the three hooks `createRestoredLinkHook` makes (hotcrm#3192),
 * written once: the app package's pack and the pack of Revenue each name it
 * under their own hooks.
 */
export const restoredLinkRefusals = {
  refusals: {
    RECORD_LOCKED: {
      message: 'このレコードは確定済みのため、空の関連付けを入力することはできません。関連先のレコードの削除で空になった関連付けは、そのレコードをごみ箱から復元すると元に戻ります。',
    },
  },
};
