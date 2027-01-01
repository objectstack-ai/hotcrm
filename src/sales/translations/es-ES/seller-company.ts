// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The refusals of the seller company hook (hotcrm#3066), written once for the
 * five hooks `createSellerCompanyHook` makes: the app package's pack and the
 * packs of Revenue and Order to Cash each name them under their own hooks.
 */
export const sellerCompanyRefusals = {
  refusals: {
    VALIDATION_FAILED: {
      message: 'Esta unidad de negocio es la unidad superior del grupo y no es una empresa. Elija como empresa vendedora una de las empresas que están por debajo.',
      reasons: {
        switched_off: { message: 'Esta empresa está desactivada, así que no se puede elegir como empresa vendedora. Elija una activa.' },
      },
    },
    RECORD_LOCKED: {
      message: 'Una sola actualización no puede firmar varios documentos, porque cada uno conserva el nombre de su propia empresa vendedora. Acepte cada cotización o active cada contrato por separado.',
    },
  },
};
