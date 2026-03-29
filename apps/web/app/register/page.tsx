"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthForm } from "../../components/AuthForm";
import { useAuth } from "../../lib/auth";

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");

  const handleSubmit = async ({
    username,
    email,
    password,
  }: {
    username: string;
    email?: string;
    password: string;
  }) => {
    setError("");
    try {
      await register(username, email ?? "", password);
      router.push("/projects");
    } catch (err: any) {
      setError(err.message ?? "Registration failed");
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
        <h2 style={{ marginBottom: "6px" }}>Create account</h2>
        <p style={{ marginBottom: "24px", fontSize: "14px" }}>
          Join GalaxyForge to build your worlds
        </p>
        <AuthForm mode="register" onSubmit={handleSubmit} error={error} />
        <p style={{ marginTop: "20px", fontSize: "13px", textAlign: "center", color: "var(--muted)" }}>
          Already have an account?{" "}
          <Link href="/login" style={{ color: "var(--accent)" }}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
