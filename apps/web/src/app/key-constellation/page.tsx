import type { Metadata } from "next";
import { KeyCapacityConstellationLazy } from "@/components/key/key-capacity-constellation-lazy";

export const metadata: Metadata = {
  title: "KEY 360° Capacity Constellation — KeyFlowOS",
  description: "Full 360° multidirectional geodesic star-sphere spatial navigation centered on KEY.",
};

export default function KeyConstellationPage() {
  return <KeyCapacityConstellationLazy initialLayout="star-sphere" />;
}
