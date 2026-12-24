import { getHomeData } from "@/components/home/data";
import { Home } from "@/components/home/home";

export const revalidate = 120;

export default async function HomePage() {
  return <Home data={await getHomeData()} />;
}
