import { Suspense } from "react";
import { HomeApp } from "@/components/HomeApp";
import { getCatalog } from "@/lib/data";

export default function Home() {
  return (
    <Suspense>
      <HomeApp catalog={getCatalog()} />
    </Suspense>
  );
}
