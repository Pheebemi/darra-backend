export type { Item, Kind } from "@/lib/product";

/** What an object wears: a real product, or a picture the visitor picked. */
export interface Art {
  title: string;
  seller?: string;
  when?: string | null;
  where?: string | null;
  cover: string | null;
}
