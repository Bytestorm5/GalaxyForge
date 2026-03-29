"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MemberList } from "../../../../components/MemberList";
import { useAuth } from "../../../../lib/auth";
import { projectsApi } from "../../../../lib/api";
import type { Member, Project } from "../../../../lib/types";

export default function ProjectSettingsPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [publicView, setPublicView] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const isOwner = project?.role === "owner";

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const [p, m] = await Promise.all([
        projectsApi.get(projectId),
        projectsApi.listMembers(projectId),
      ]);
      setProject(p);
      setName(p.name);
      setPublicView(p.public_view);
      setMembers(m);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!authLoading) {
      if (!user) { router.push("/login"); return; }
      load();
    }
  }, [user, authLoading, load, router]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg("");
    try {
      await projectsApi.update(projectId, { name, public_view: publicView });
      setProject((p) => p ? { ...p, name, public_view: publicView } : p);
      setSaveMsg("Saved.");
    } catch (err: any) {
      setSaveMsg(err.message ?? "Failed to save");
    } finally {
      setSaving(false);
      setTimeout(() => setSaveMsg(""), 3000);
    }
  };

  const handleDelete = async () => {
    try {
      await projectsApi.delete(projectId);
      router.push("/projects");
    } catch (err: any) {
      alert(err.message ?? "Failed to delete project");
    }
  };

  const handleAddMember = async (username: string, role: string) => {
    await projectsApi.addMember(projectId, username, role);
    const m = await projectsApi.listMembers(projectId);
    setMembers(m);
  };

  const handleRemoveMember = async (userId: string) => {
    await projectsApi.removeMember(projectId, userId);
    setMembers((prev) => prev.filter((m) => m.user_id !== userId));
  };

  const inputStyle: React.CSSProperties = {
    display: "block",
    width: "100%",
    padding: "10px 12px",
    borderRadius: "10px",
    marginTop: "6px",
  };

  if (authLoading || loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: "var(--muted)" }}>Loading...</span>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div style={{ display: "flex", gap: "12px", alignItems: "center", marginBottom: "28px" }}>
        <Link href={`/projects/${projectId}`}>
          <button style={{ fontSize: "13px", padding: "6px 12px" }}>← Editor</button>
        </Link>
        <Link href="/projects">
          <button style={{ fontSize: "13px", padding: "6px 12px" }}>Projects</button>
        </Link>
        <h1 style={{ fontSize: "22px", fontWeight: 700, marginLeft: "8px" }}>
          {project?.name} — Settings
        </h1>
      </div>

      {/* General settings */}
      {isOwner && (
        <div className="panel" style={{ marginBottom: "20px" }}>
          <h2 style={{ marginBottom: "16px" }}>General</h2>
          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div>
              <label style={{ fontSize: "13px", color: "var(--muted)" }}>Project name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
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
                Allow public viewing
                <span style={{ color: "var(--muted)", fontSize: "12px", marginLeft: "6px" }}>
                  (anyone with the link can view)
                </span>
              </span>
            </label>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </button>
              {saveMsg && <span style={{ fontSize: "13px", color: saveMsg.startsWith("Failed") ? "#ff7a7a" : "var(--accent)" }}>{saveMsg}</span>}
            </div>
          </form>
        </div>
      )}

      {/* Members */}
      <div className="panel" style={{ marginBottom: "20px" }}>
        <h2 style={{ marginBottom: "16px" }}>Members</h2>
        {project && user && (
          <MemberList
            members={members}
            ownerId={project.owner_id}
            currentUserId={user.user_id}
            isOwner={isOwner}
            onAdd={handleAddMember}
            onRemove={handleRemoveMember}
          />
        )}
      </div>

      {/* Danger zone */}
      {isOwner && (
        <div
          className="panel"
          style={{ borderColor: "rgba(255, 80, 80, 0.2)", background: "rgba(255, 0, 0, 0.04)" }}
        >
          <h2 style={{ marginBottom: "8px", color: "#ff7a7a" }}>Danger zone</h2>
          <p style={{ marginBottom: "16px", fontSize: "14px" }}>
            Deleting this project will permanently remove all galaxy data, stars, hyperlanes, and member access. This cannot be undone.
          </p>
          {!deleteConfirm ? (
            <button
              onClick={() => setDeleteConfirm(true)}
              style={{ background: "rgba(255, 80, 80, 0.12)", borderColor: "rgba(255, 80, 80, 0.35)", color: "#ff7a7a" }}
            >
              Delete project
            </button>
          ) : (
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <span style={{ fontSize: "13px", color: "var(--muted)" }}>Are you sure?</span>
              <button
                onClick={handleDelete}
                style={{ background: "rgba(255, 40, 40, 0.25)", borderColor: "rgba(255, 40, 40, 0.5)", color: "#ff7a7a" }}
              >
                Yes, delete
              </button>
              <button onClick={() => setDeleteConfirm(false)}>Cancel</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
