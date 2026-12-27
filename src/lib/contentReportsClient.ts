import { auth } from "@/lib/firebase";

export async function requestContentReports(options?: RequestInit, query = "") {
  const user = auth.currentUser;
  const token = await user?.getIdToken();
  if (!token || auth.currentUser !== user) throw new Error("Sign in to continue.");
  return fetch(`/api/content-reports${query}`, {
    ...options,
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
}
