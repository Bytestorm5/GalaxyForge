"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "../../../lib/auth";
import { projectsApi } from "../../../lib/api";

export default function NewProjectPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [publicView, setPublicView] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError("");
    try {
      const project = await projectsApi.create(name.trim(), publicView);
      router.push(`/projects/${project.id}`);
    } catch (err: any) {
      setError(err.message ?? "Failed to create project");
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    display: "block",
    width: "100%",
    padding: "10px 12px",
    borderRadius: "10px",
    marginTop: "6px",
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
      <div className="panel" style={{ width: "100%", maxWidth: "440px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <h2>New project</h2>
          <Link href="/projects" style={{ color: "var(--muted)", fontSize: "13px" }}>
            Cancel
          </Link>
        </div>
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div>
            <label style={{ fontSize: "13px", color: "var(--muted)" }}>Project name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="My galaxy"
              style={inputStyle}
            />
          </div>
          <label style={{ display: "flex", gap: "10px", alignItems: "center", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={publicView}
              onChange={(e) => setPublicView(e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
            />
            <span style={{ fontSize: "14px" }}>
              Allow public viewing{" "}
              <span style={{ color: "var(--muted)", fontSize: "12px" }}>
                (anyone with the link can view, no login required)
              </span>
            </span>
          </label>
          {error && (
            <div style={{ color: "#ff7a7a", fontSize: "13px", padding: "8px 12px", background: "rgba(255,0,0,0.08)", borderRadius: "8px" }}>
              {error}
            </div>
          )}
          <button type="submit" disabled={loading || !name.trim()}>
            {loading ? "Creating..." : "Create project"}
          </button>
        </form>
      </div>
    </div>
  );
}
