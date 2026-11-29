import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { listProjects } from "@/lib/local-store/project-data";

export default async function Home() {
  const projects = await listProjects();

  return <DashboardShell projects={projects} />;
}
