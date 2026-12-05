import { Suspense } from "react";
import BoothExperience from "@/components/BoothExperience";

export default async function BoothPage({ params }) {
  const { id } = await params;

  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center">
          <p className="font-mono-label text-xs uppercase tracking-[0.22em] text-[#6F6A63]">
            Opening Photo Booth...
          </p>
        </main>
      }
    >
      <BoothExperience sessionId={id} />
    </Suspense>
  );
}
