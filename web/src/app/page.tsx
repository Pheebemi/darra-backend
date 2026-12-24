import { getHomeData } from "@/components/home3d/data";
import { Home } from "@/components/home3d/home";

export const revalidate = 120;

export default async function HomePage() {
  return <Home data={await getHomeData()} />;
}
