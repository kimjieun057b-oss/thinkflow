import { notFound } from "next/navigation";

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { getCards, getConnections, getProject, listProjects } from "@/lib/local-store/project-data";

export default async function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const project = await getProject(id);
  if (!project) notFound();

  const [projects, cards, connections] = await Promise.all([
    listProjects(),
    getCards(id).then((result) => result ?? []),
    getConnections(id).then((result) => result ?? []),
  ]);

  return (
    <WorkspaceShell
      project={project}
      projects={projects}
      initialCards={cards}
      initialConnections={connections}
    />
  );
}
