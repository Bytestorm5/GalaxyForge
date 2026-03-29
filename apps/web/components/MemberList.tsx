"use client";

import { useState } from "react";
import type { Member } from "../lib/types";

type Props = {
  members: Member[];
  ownerId: string;
  currentUserId: string;
  isOwner: boolean;
  onAdd: (username: string, role: string) => Promise<void>;
  onRemove: (userId: string) => Promise<void>;
};

const ROLE_LABELS: Record<string, string> = { owner: "Owner", write: "Editor", view: "Viewer" };

export function MemberList({ members, ownerId, currentUserId, isOwner, onAdd, onRemove }: Props) {
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("write");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);

  const inputStyle: React.CSSProperties = {
    padding: "8px 10px",
    borderRadius: "8px",
    border: "1px solid rgba(158, 252, 255, 0.2)",
    background: "rgba(0, 0, 0, 0.35)",
    color: "var(--text)",
    fontSize: "13px",
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setAdding(true);
    setAddError("");
    try {
      await onAdd(username.trim(), role);
      setUsername("");
    } catch (err: any) {
      setAddError(err.message ?? "Failed to add member");
    } finally {
      setAdding(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {members.map((m) => (
        <div key={m.user_id} className="card" style={{ padding: "12px 14px" }}>
          <div>
            <span style={{ fontWeight: 600 }}>{m.username}</span>
            <span style={{ marginLeft: "8px", fontSize: "12px", color: "var(--muted)" }}>{m.email}</span>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <span className="badge">{ROLE_LABELS[m.role] ?? m.role}</span>
            {isOwner && m.user_id !== ownerId && (
              <button
                onClick={() => onRemove(m.user_id)}
                style={{
                  fontSize: "12px",
                  padding: "4px 10px",
                  background: "rgba(255, 80, 80, 0.12)",
                  borderColor: "rgba(255, 80, 80, 0.3)",
                }}
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ))}

      {isOwner && (
        <form onSubmit={handleAdd} style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
          <input
            type="text"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={{ ...inputStyle, flex: 1 }}
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            style={inputStyle}
          >
            <option value="write">Editor</option>
            <option value="view">Viewer</option>
          </select>
          <button type="submit" disabled={adding || !username.trim()} style={{ fontSize: "13px" }}>
            {adding ? "..." : "Add"}
          </button>
        </form>
      )}
      {addError && <div style={{ color: "#ff7a7a", fontSize: "13px" }}>{addError}</div>}
    </div>
  );
}
