// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusal of the three hooks `createRestoredLinkHook` makes (hotcrm#3192),
 * written once: the app package's pack and the pack of Revenue each name it
 * under their own hooks.
 */
export const restoredLinkRefusals = {
  refusals: {
    RECORD_LOCKED: {
      message: '不能手工填写「{{name}}」上空着的关联。从回收站恢复一条记录时，只会填回删除它时清空的关联。',
    },
  },
};
