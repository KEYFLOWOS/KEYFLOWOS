import { redirect } from "next/navigation";

export default async function KeyChatPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = searchParams ? await searchParams : undefined;
  const qs = new URLSearchParams();
  if (resolved) {
    for (const [key, value] of Object.entries(resolved)) {
      if (typeof value === "string") qs.append(key, value);
      else if (Array.isArray(value)) value.forEach((v) => qs.append(key, v));
    }
  }
  const suffix = qs.toString();
  redirect(suffix ? `/app/key/void?${suffix}` : "/app/key/void");
}
