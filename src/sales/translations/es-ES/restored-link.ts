// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusal of the three hooks `createRestoredLinkHook` makes (hotcrm#3192),
 * written once: the app package's pack and the pack of Revenue each name it
 * under their own hooks.
 */
export const restoredLinkRefusals = {
  refusals: {
    RECORD_LOCKED: {
      message: 'Este registro está cerrado, así que no se puede rellenar un vínculo vacío en él. Un vínculo que se vació al eliminar el registro que indicaba vuelve cuando ese registro se restaura desde la papelera.',
    },
  },
};
