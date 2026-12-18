import type { Metadata } from "next";
import { GamePage } from "@/games/GamePage";

export const metadata: Metadata = { title: "Carrom" };

export default function Page() {
  return <GamePage game="carrom" />;
}
