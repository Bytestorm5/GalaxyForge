"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ProjectCard } from "../../components/ProjectCard";
import { useAuth } from "../../lib/auth";
import { projectsApi } from "../../lib/api";
import type { Project } from "../../lib/types";

export default function ProjectsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push("/login");
      return;
    }
    projectsApi
      .list()
      .then(setProjects)
      .catch((err) => setError(err.message ?? "Failed to load projects"))
      .finally(() => setLoading(false));
  }, [user, authLoading, router]);

  if (authLoading || loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: "var(--muted)" }}>Loading...</span>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "28px" }}>
        <div>
          <h1 style={{ fontSize: "26px", fontWeight: 700 }}>Projects</h1>
          <p style={{ color: "var(--muted)", marginTop: "4px", fontSize: "14px" }}>
            Welcome, {user?.username}
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <Link href="/projects/new">
            <button>New project</button>
          </Link>
          <button
            onClick={() => {
              localStorage.removeItem("galaxyforge_token");
              localStorage.removeItem("galaxyforge_user");
              router.push("/login");
            }}
            style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.15)", fontSize: "13px" }}
          >
            Sign out
          </button>
        </div>
      </div>

      {error && (
        <div style={{ color: "#ff7a7a", marginBottom: "16px", padding: "10px 14px", background: "rgba(255,0,0,0.08)", borderRadius: "10px" }}>
          {error}
        </div>
      )}

      {projects.length === 0 ? (
        <div className="panel" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2 style={{ color: "var(--muted)", fontWeight: 400 }}>No projects yet</h2>
          <p style={{ marginTop: "8px", marginBottom: "24px" }}>Create your first galaxy project to get started.</p>
          <Link href="/projects/new">
            <button>Create project</button>
          </Link>
        </div>
      ) : (
        <div className="list">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      )}
    </div>
  );
}
