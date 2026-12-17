/** Shape of every product photo: the shop's cards and gallery use this ratio, so nothing gets cut off. */
export const PRODUCT_IMAGE = { width: 1200, height: 900, ratio: 4 / 3, label: '৪:৩' } as const;

/** Most photos one product may have. */
export const MAX_PRODUCT_IMAGES = 8;
