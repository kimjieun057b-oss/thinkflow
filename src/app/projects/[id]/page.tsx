import { notFound } from "next/navigation";

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { getCards, getConnections, getProject } from "@/lib/local-store/project-data";

export default async function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const project = await getProject(id);
  if (!project) notFound();

  const [cards, connections] = await Promise.all([
    getCards(id).then((result) => result ?? []),
    getConnections(id).then((result) => result ?? []),
  ]);

  return (
    <WorkspaceShell project={project} initialCards={cards} initialConnections={connections} />
  );
}
