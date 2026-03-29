"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthForm } from "../../components/AuthForm";
import { useAuth } from "../../lib/auth";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");

  const handleSubmit = async ({ username, password }: { username: string; password: string }) => {
    setError("");
    try {
      await login(username, password);
      router.push("/projects");
    } catch (err: any) {
      setError(err.message ?? "Login failed");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
      }}
    >
      <div className="panel" style={{ width: "100%", maxWidth: "400px" }}>
        <h2 style={{ marginBottom: "6px" }}>Sign in</h2>
        <p style={{ marginBottom: "24px", fontSize: "14px" }}>
          Welcome back to GalaxyForge
        </p>
        <AuthForm mode="login" onSubmit={handleSubmit} error={error} />
        <p style={{ marginTop: "20px", fontSize: "13px", textAlign: "center", color: "var(--muted)" }}>
          No account?{" "}
          <Link href="/register" style={{ color: "var(--accent)" }}>
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
