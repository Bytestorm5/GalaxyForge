import Link from "next/link";
import type { Project } from "../lib/types";

type Props = {
  project: Project;
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  write: "Editor",
  view: "Viewer",
};

export function ProjectCard({ project }: Props) {
  const roleLabel = project.role ? (ROLE_LABELS[project.role] ?? project.role) : null;

  return (
    <div className="card">
      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
        <span style={{ fontWeight: 600 }}>{project.name}</span>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {roleLabel && <span className="badge">{roleLabel}</span>}
          {project.public_view && (
            <span className="badge" style={{ background: "rgba(100, 255, 150, 0.12)", color: "#7dffa0" }}>
              Public
            </span>
          )}
        </div>
      </div>
      <div style={{ display: "flex", gap: "8px" }}>
        <Link href={`/projects/${project.id}`}>
          <button style={{ fontSize: "13px" }}>Open</button>
        </Link>
        <Link href={`/projects/${project.id}/settings`}>
          <button style={{ fontSize: "13px" }}>Settings</button>
        </Link>
      </div>
    </div>
  );
}
