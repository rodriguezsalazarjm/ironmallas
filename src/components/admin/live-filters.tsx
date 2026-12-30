"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type MouseEvent, type ReactNode } from "react";
import { LoaderCircle, X } from "lucide-react";
import { secondaryClass } from "@/features/crm/ui";

function fill(form: HTMLFormElement | null, applied: URLSearchParams) {
  for (const field of form?.elements ?? []) {
    if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = applied.has(field.name);
    else if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = applied.get(field.name) ?? "";
  }
}

/** Filters that apply while typing (300 ms) without reloading. `query` is the applied state, so the URL stays shareable. */
export function LiveFilters({ path, query, page, className, children }: { path: string; query: string; page: number; className: string; children: ReactNode }) {
  const router = useRouter(), form = useRef<HTMLFormElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), own = useRef(false);
  const [pending, start] = useTransition();
  useEffect(() => () => { clearTimeout(timer.current); timer.current = undefined; }, []);
  useEffect(() => {
    // Remembered per tab so BackLink returns to the same results.
    const params = new URLSearchParams(query); if (page > 1) params.set("page", String(page));
    sessionStorage.setItem(`list:${path}`, params.size ? `${path}?${params}` : path);
  }, [path, query, page]);
  useEffect(() => {
    // Our own search: the server may normalise the text, but what the person is typing stays untouched.
    if (own.current) { if (!pending) own.current = false; return; }
    // The URL changed from outside (menu, browser history): show what is really applied.
    if (!pending && !timer.current) fill(form.current, new URLSearchParams(query));
  }, [query, pending]);
  function apply(delay: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      const next = new URLSearchParams([...new FormData(form.current!)].filter((e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== "")).toString();
      own.current = true; start(() => router.replace(next ? `${path}?${next}` : path, { scroll: false }));
    }, delay);
  }
  function clear() {
    fill(form.current, new URLSearchParams());
    apply(0); form.current?.querySelector<HTMLInputElement>("input[type=search]")?.focus();
  }
  return <form ref={form} role="search" action={path} className={className} aria-busy={pending} onSubmit={e => { e.preventDefault(); apply(0); }} onChange={e => apply(e.target instanceof HTMLInputElement && e.target.type !== "checkbox" ? 300 : 0)}>
    {children}
    <div className="flex items-center gap-3 self-end"><button type="button" onClick={clear} className={`${secondaryClass} gap-2`}><X className="size-4" aria-hidden="true" />Limpiar</button>
      <span role="status" className="text-sm text-ink-soft">{pending && <span className="inline-flex items-center gap-2"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Buscando…</span>}</span></div>
  </form>;
}

/** Returns to the list with the filters and page the person left. */
export function BackLink({ path, className, children }: { path: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  const back = (e: MouseEvent) => { const saved = sessionStorage.getItem(`list:${path}`); if (!saved || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); router.push(saved); };
  return <a href={path} className={className} onClick={back}>{children}</a>;
}
