import type { Metadata } from "next";
import { GamePage } from "@/games/GamePage";

export const metadata: Metadata = { title: "Property Grid" };

export default function Page() {
  return <GamePage game="property-tycoon" />;
}
