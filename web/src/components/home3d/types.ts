/** The physical object a product is shown as. "card" has no 3D model. */
export type Kind = "ticket" | "book" | "disc";
export type Shape = Kind | "card";

export interface Item {
  id: number;
  href: string;
  title: string;
  seller: string;
  price: string;
  cover: string | null;
  shape: Shape;
  /** Already formatted in Nigerian time, e.g. "Fri 18 Dec, 9:00 am". */
  when: string | null;
}

export interface HomeData {
  events: Item[];
  books: Item[];
  music: Item[];
  latest: Item[];
}

/** What a 3D object wears: a real product, or a picture the visitor picked. */
export interface Art {
  title: string;
  seller?: string;
  when?: string | null;
  cover: string | null;
}
