import type { Metadata } from "next";
import MultiplayerClient from "./MultiplayerClient";

export const metadata: Metadata = { title: "Multiplayer" };

export default function Page() {
  return <MultiplayerClient />;
}
