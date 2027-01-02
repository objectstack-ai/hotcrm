// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusal of the three hooks `createRestoredLinkHook` makes (hotcrm#3192),
 * written once: the app package's pack and the pack of Revenue each name it
 * under their own hooks.
 */
export const restoredLinkRefusals = {
  refusals: {
    RECORD_LOCKED: {
      message: 'No se puede rellenar a mano un vínculo vacío en {{name}}. Al restaurar un registro desde la papelera solo vuelven los vínculos que su eliminación vació.',
    },
  },
};
