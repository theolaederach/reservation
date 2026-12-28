import type { Metadata } from "next";
import { AdminLoginForm } from "@/components/admin/admin-login-form";

export const metadata: Metadata = { title: "Administration", robots: { index: false } };

/**
 * Login page of the panel.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function AdminLoginPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-4xl font-semibold text-bark-dark">Administration</h1>
      <div className="mt-6 rounded-lg bg-white p-6 shadow-xl">
        <AdminLoginForm />
      </div>
    </div>
  );
}
