/**
 * Sellers upload covers in every shape. Trimming a little to fill the object is
 * fine, but past this point the crop starts eating the words on the cover, so
 * the whole picture is shown on a blurred copy of itself instead.
 */
export const showWhole = (image: number, box: number) => Math.min(image / box, box / image) < 0.78;

/** Width divided by height of the area each object gives its cover. */
export const COVER_RATIO = { ticket: 0.754, book: 2 / 3, disc: 1, card: 0.8 } as const;
