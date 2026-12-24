import { createFileRoute } from "@tanstack/react-router";
import { Desk } from "@/components/desk/desk";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <Desk />
    </main>
  );
}