"use client";
import { useParams } from "next/navigation";
import { AgentScreen } from "@/ui/agent/AgentScreen";
export default function Page() {
  const params = useParams<{ id: string }>();
  return <AgentScreen draftId={params.id} />;
}
