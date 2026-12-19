import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { api } from "../services/api";
import { useAuth } from "../app/AuthContext";

const loginSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  async function submit(values: LoginValues) {
    setSubmitting(true);
    try {
      await api.post("/auth/login", values);
      await refresh();
      navigate("/");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Sign in failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit(submit)}>
        <div className="brand brand--auth">
          <div className="brand__mark">ICC</div>
          <span>IoT Control Center</span>
        </div>
        <h1>Welcome back</h1>
        <p>Sign in to your IoT workspace.</p>
        <label>
          Email
          <input type="email" autoComplete="email" {...register("email")} />
          {errors.email && (
            <small className="field-error">{errors.email.message}</small>
          )}
        </label>
        <label>
          Password
          <div className="password-field">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              {...register("password")}
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {errors.password && (
            <small className="field-error">{errors.password.message}</small>
          )}
        </label>
        {submitError && (
          <small className="field-error" role="alert">
            {submitError}
          </small>
        )}
        <button
          className="button button--primary button--full"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Signing in..." : "Sign in"}
        </button>
        <small className="auth-link">
          New here? <Link to="/register">Create account</Link>
        </small>
      </form>
    </main>
  );
}

const registerSchema = z
  .object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    email: z.email("Enter a valid email"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({ resolver: zodResolver(registerSchema) });
  async function submit(values: RegisterValues) {
    setSubmitting(true);
    try {
      await api.post("/auth/register", {
        name: values.name,
        email: values.email,
        password: values.password,
      });
      await refresh();
      navigate("/");
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Registration failed",
      );
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit(submit)}>
        <div className="brand brand--auth">
          <div className="brand__mark">ICC</div>
          <span>IoT Control Center</span>
        </div>
        <h1>Create account</h1>
        <p>Create an account to connect your devices.</p>
        <label>
          Name
          <input {...register("name")} />
          {errors.name && (
            <small className="field-error">{errors.name.message}</small>
          )}
        </label>
        <label>
          Email
          <input type="email" {...register("email")} />
          {errors.email && (
            <small className="field-error">{errors.email.message}</small>
          )}
        </label>
        <label>
          Password
          <input type="password" {...register("password")} />
          {errors.password && (
            <small className="field-error">{errors.password.message}</small>
          )}
        </label>
        <label>
          Confirm password
          <input type="password" {...register("confirmPassword")} />
          {errors.confirmPassword && (
            <small className="field-error">
              {errors.confirmPassword.message}
            </small>
          )}
        </label>
        {submitError && (
          <small className="field-error" role="alert">
            {submitError}
          </small>
        )}
        <button
          className="button button--primary button--full"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Creating account..." : "Create account"}
        </button>
        <small className="auth-link">
          Already registered? <Link to="/login">Sign in</Link>
        </small>
      </form>
    </main>
  );
}
