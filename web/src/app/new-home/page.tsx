import type { Metadata } from "next";
import { getHomeData } from "@/components/home3d/data";
import { NewHome } from "@/components/home3d/new-home";

// The redesigned home page, on its own link while it is being tried out.
// Nothing on the site links here and search engines are told to skip it.
export const metadata: Metadata = {
  title: { absolute: "Darra: books, beats and tickets" },
  robots: { index: false, follow: false },
};

export const revalidate = 120;

export default async function NewHomePage() {
  return <NewHome data={await getHomeData()} />;
}
