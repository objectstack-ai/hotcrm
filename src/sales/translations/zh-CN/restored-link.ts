// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusal of the three hooks `createRestoredLinkHook` makes (hotcrm#3192),
 * written once: the app package's pack and the pack of Revenue each name it
 * under their own hooks.
 */
export const restoredLinkRefusals = {
  refusals: {
    RECORD_LOCKED: {
      message: '这条记录已结束，不能补填空着的关联。因所关联的记录被删除而清空的关联，从回收站恢复该记录后会自动填回。',
    },
  },
};
