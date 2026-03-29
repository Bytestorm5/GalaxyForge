"use client";

import { useState } from "react";

type Props = {
  mode: "login" | "register";
  onSubmit: (values: { username: string; email?: string; password: string }) => Promise<void>;
  error?: string;
};

export function AuthForm({ mode, onSubmit, error }: Props) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSubmit({ username, email: mode === "register" ? email : undefined, password });
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    display: "block",
    width: "100%",
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid rgba(158, 252, 255, 0.2)",
    background: "rgba(0, 0, 0, 0.35)",
    color: "var(--text)",
    fontSize: "14px",
    marginTop: "6px",
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div>
        <label style={{ fontSize: "13px", color: "var(--muted)" }}>Username</label>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoComplete="username"
          style={inputStyle}
        />
      </div>
      {mode === "register" && (
        <div>
          <label style={{ fontSize: "13px", color: "var(--muted)" }}>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            style={inputStyle}
          />
        </div>
      )}
      <div>
        <label style={{ fontSize: "13px", color: "var(--muted)" }}>Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          style={inputStyle}
        />
      </div>
      {error && (
        <div style={{ color: "#ff7a7a", fontSize: "13px", padding: "8px 12px", background: "rgba(255, 0, 0, 0.08)", borderRadius: "8px" }}>
          {error}
        </div>
      )}
      <button type="submit" disabled={loading} style={{ marginTop: "4px" }}>
        {loading ? "..." : mode === "login" ? "Sign in" : "Create account"}
      </button>
    </form>
  );
}
