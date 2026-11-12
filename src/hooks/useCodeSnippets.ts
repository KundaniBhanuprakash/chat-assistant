import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MAX_SNIPPET_CHARS } from "@/lib/codeSandbox";

export interface CodeSnippet {
  id: string;
  title: string;
  html: string;
  css: string;
  js: string;
  created_at: string;
  updated_at: string;
}

export const useCodeSnippets = (userId: string | undefined) => {
  const [snippets, setSnippets] = useState<CodeSnippet[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!userId) {
      setSnippets([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from("code_snippets")
      .select("id, title, html, css, js, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(100);
    setLoading(false);
    if (error) {
      console.error("Could not load snippets:", error.message);
      return;
    }
    const rows = (data ?? []) as CodeSnippet[];
    setSnippets(rows);
    setCurrentId((prev) => (prev && rows.some((s) => s.id === prev) ? prev : (rows[0]?.id ?? null)));
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const current = snippets.find((s) => s.id === currentId) ?? null;

  const createSnippet = useCallback(async () => {
    if (!userId) return null;
    const { data, error } = await supabase
      .from("code_snippets")
      .insert({ user_id: userId, title: "Untitled snippet" })
      .select()
      .single();
    if (error || !data) {
      toast.error("Could not create that snippet");
      return null;
    }
    const row = data as CodeSnippet;
    setSnippets((prev) => [row, ...prev]);
    setCurrentId(row.id);
    return row;
  }, [userId]);

  const saveSnippet = useCallback(
    async (
      id: string,
      patch: { title?: string; html?: string; css?: string; js?: string }
    ) => {
      const payload: { title?: string; html?: string; css?: string; js?: string } = {};
      for (const key of ["title", "html", "css", "js"] as const) {
        const value = patch[key];
        if (value === undefined) continue;
        payload[key] = key === "title" ? value.trim().slice(0, 120) || "Untitled snippet" : value.slice(0, MAX_SNIPPET_CHARS);
      }
      if (Object.keys(payload).length === 0) return;
      const { data, error } = await supabase
        .from("code_snippets")
        .update(payload)
        .eq("id", id)
        .select()
        .single();
      if (error || !data) {
        toast.error("Could not save the snippet");
        return;
      }
      const row = data as CodeSnippet;
      setSnippets((prev) => prev.map((s) => (s.id === id ? row : s)));
    },
    []
  );

  const deleteSnippet = useCallback(
    async (id: string) => {
      const { error } = await supabase.from("code_snippets").delete().eq("id", id);
      if (error) {
        toast.error("Could not delete that snippet");
        return;
      }
      setSnippets((prev) => {
        const next = prev.filter((s) => s.id !== id);
        setCurrentId((cur) => (cur === id ? (next[0]?.id ?? null) : cur));
        return next;
      });
      toast.success("Snippet deleted");
    },
    []
  );

  return {
    snippets,
    current,
    currentId,
    setCurrentId,
    loading,
    createSnippet,
    saveSnippet,
    deleteSnippet,
    refreshSnippets: refresh,
  };
};
