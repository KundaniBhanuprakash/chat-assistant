import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Plus,
  Save,
  Trash2,
  Terminal,
  Eraser,
  Code2,
  FileCode,
  Braces,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  buildSandboxDocument,
  isSandboxMessage,
  SANDBOX_IFRAME_ATTRS,
  type ConsoleEntry,
  type ConsoleMethod,
} from "@/lib/codeSandbox";
import type { CodeSnippet } from "@/hooks/useCodeSnippets";

type EditorTab = "html" | "css" | "js";

interface CodeWorkspaceProps {
  snippets: CodeSnippet[];
  current: CodeSnippet | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onSave: (id: string, patch: { title?: string; html?: string; css?: string; js?: string }) => void;
  onDelete: (id: string) => void;
}

const CONSOLE_STYLE: Record<ConsoleMethod, string> = {
  log: "text-foreground",
  info: "text-foreground",
  warn: "text-muted-foreground",
  error: "text-destructive",
};

let entrySeq = 0;
const nextEntryId = () => `c${Date.now()}-${entrySeq++}`;

const CodeWorkspace = ({
  snippets,
  current,
  loading,
  onSelect,
  onCreate,
  onSave,
  onDelete,
}: CodeWorkspaceProps) => {
  const [title, setTitle] = useState(current?.title ?? "");
  const [tab, setTab] = useState<EditorTab>("html");
  const [draft, setDraft] = useState({
    html: current?.html ?? "",
    css: current?.css ?? "",
    js: current?.js ?? "",
  });
  const [dirty, setDirty] = useState(false);
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const consoleEndRef = useRef<HTMLDivElement>(null);
  const lastRunRef = useRef({ html: "", css: "", js: "" });

  // Load the selected snippet into the editor.
  useEffect(() => {
    setTitle(current?.title ?? "");
    setDraft({ html: current?.html ?? "", css: current?.css ?? "", js: current?.js ?? "" });
    setDirty(false);
    setConsoleEntries([]);
    setRunning(false);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collect console output from the sandboxed iframe.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isSandboxMessage(event.data)) return;
      setConsoleEntries((prev) => [
        ...prev.slice(-199),
        { id: nextEntryId(), method: event.data.method as ConsoleMethod, text: event.data.text, at: Date.now() },
      ]);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ block: "end" });
  }, [consoleEntries]);

  const handleEdit = useCallback(
    (field: EditorTab, value: string) => {
      setDraft((prev) => ({ ...prev, [field]: value }));
      setDirty(true);
    },
    []
  );

  const run = useCallback(() => {
    lastRunRef.current = draft;
    setConsoleEntries([]);
    setRunning(true);
    setRunKey((k) => k + 1);
  }, [draft]);

  const handleSave = useCallback(async () => {
    if (!current) return;
    await onSave(current.id, { title, ...draft });
    setDirty(false);
  }, [current, onSave, title, draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (current) void handleSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, handleSave]);

  // Run the snippet automatically when it is opened fresh.
  useEffect(() => {
    if (current && !running && lastRunRef.current.html === "" && draft.html) {
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const doc = useMemo(
    () => buildSandboxDocument(lastRunRef.current.html, lastRunRef.current.css, lastRunRef.current.js),
    [runKey] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const showEmpty = !loading && !current;

  return (
    <div className="flex-1 min-w-0 min-h-0 h-full flex flex-col max-w-6xl mx-auto w-full">
      {/* Toolbar */}
      <div className="flex-shrink-0 border-b border-border/50 px-3 sm:px-4 py-2.5 flex items-center gap-2">
        <Code2 className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
        <Input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setDirty(true);
          }}
          onBlur={() => current && void onSave(current.id, { title })}
          placeholder="Snippet name"
          aria-label="Snippet name"
          className="h-9 max-w-64"
          maxLength={120}
        />
        {dirty && <span className="text-xs text-muted-foreground">unsaved</span>}
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          className="min-h-9 gap-1.5"
          onClick={() => void onCreate()}
          aria-label="New snippet"
        >
          <Plus className="h-4 w-4" /> New
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="min-h-9 gap-1.5"
          disabled={!current || !dirty}
          onClick={() => void handleSave()}
          aria-label="Save snippet"
        >
          <Save className="h-4 w-4" /> Save
        </Button>
        <Button
          size="sm"
          className="min-h-9 gap-1.5"
          disabled={showEmpty}
          onClick={run}
          aria-label="Run code"
        >
          <Play className="h-4 w-4" /> Run
        </Button>
        {current && (
          <Button
            variant="ghost"
            size="icon"
            className="min-h-9 min-w-9 text-muted-foreground hover:text-destructive"
            onClick={() => onDelete(current.id)}
            aria-label={`Delete snippet: ${current.title}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Snippet list */}
        <aside className="lg:w-56 flex-shrink-0 border-b lg:border-b-0 lg:border-r border-border/50 flex lg:flex-col overflow-x-auto lg:overflow-y-auto min-h-0">
          <p className="hidden lg:block px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground">
            Snippets ({snippets.length})
          </p>
          {loading ? (
            <p className="p-3 text-sm text-muted-foreground">Loading…</p>
          ) : snippets.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No snippets yet — create one.</p>
          ) : (
            snippets.map((snippet) => (
              <button
                key={snippet.id}
                type="button"
                onClick={() => onSelect(snippet.id)}
                aria-current={snippet.id === current?.id}
                className={`text-left px-3 py-2 text-sm whitespace-nowrap lg:whitespace-normal w-max lg:w-full border-b lg:border-b-0 border-border/40 ${
                  snippet.id === current?.id
                    ? "bg-muted/60 text-foreground font-medium"
                    : "text-muted-foreground hover:bg-muted/40"
                }`}
              >
                {snippet.title}
              </button>
            ))
          )}
        </aside>

        {/* Editors + output */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          {showEmpty ? (
            <div className="flex-1 grid place-items-center p-8">
              <div className="text-center space-y-3">
                <p className="text-muted-foreground">
                  Write HTML, CSS and JavaScript, press Run, and see the page and its console output here.
                </p>
                <Button className="min-h-11 gap-2" onClick={() => void onCreate()}>
                  <Plus className="h-4 w-4" /> New snippet
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Editor */}
              <div className="lg:w-1/2 min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r border-border/50">
                <Tabs
                  value={tab}
                  onValueChange={(v) => setTab(v as EditorTab)}
                  className="flex-1 min-h-0 flex flex-col"
                >
                  <TabsList className="mx-3 mt-3 grid w-max grid-cols-3">
                    <TabsTrigger value="html" className="gap-1.5 text-xs">
                      <FileCode className="h-3.5 w-3.5" /> HTML
                    </TabsTrigger>
                    <TabsTrigger value="css" className="gap-1.5 text-xs">
                      <Braces className="h-3.5 w-3.5" /> CSS
                    </TabsTrigger>
                    <TabsTrigger value="js" className="gap-1.5 text-xs">
                      <Code2 className="h-3.5 w-3.5" /> JS
                    </TabsTrigger>
                  </TabsList>
                  {(["html", "css", "js"] as EditorTab[]).map((field) => (
                    <TabsContent key={field} value={field} className="flex-1 min-h-0 mt-2 px-3 pb-3 flex data-[state=inactive]:hidden">
                      <textarea
                        value={draft[field]}
                        onChange={(e) => handleEdit(field, e.target.value)}
                        spellCheck={false}
                        aria-label={`${field.toUpperCase()} editor`}
                        placeholder={
                          field === "html"
                            ? "<div>Your page content…</div>"
                            : field === "css"
                            ? "body { … }"
                            : "console.log('hello');"
                        }
                        className="w-full flex-1 min-h-[220px] lg:min-h-0 resize-none rounded-lg border border-border/60 bg-card/50 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              </div>

              {/* Preview + console */}
              <div className="lg:w-1/2 min-h-0 flex flex-col">
                <div className="flex items-center justify-between px-3 py-2 border-b border-border/40">
                  <span className="text-xs font-medium text-muted-foreground">
                    Preview {running && "· running"}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-8 h-8 gap-1 text-xs"
                      onClick={() => setConsoleEntries([])}
                      aria-label="Clear console output"
                    >
                      <Eraser className="h-3.5 w-3.5" /> Clear
                    </Button>
                  </div>
                </div>
                <iframe
                  key={runKey}
                  {...SANDBOX_IFRAME_ATTRS}
                  srcDoc={doc}
                  className="w-full flex-1 min-h-[240px] lg:min-h-0 bg-white"
                />
                <div className="border-t border-border/40 flex flex-col min-h-[140px] max-h-64">
                  <div className="flex items-center gap-2 px-3 py-1.5">
                    <Terminal className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="text-xs font-medium text-muted-foreground">Console</span>
                  </div>
                  <ScrollArea className="flex-1 min-h-0 px-3 pb-2">
                    {consoleEntries.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Console output appears here when the code runs.</p>
                    ) : (
                      <ul className="space-y-0.5 font-mono text-xs">
                        {consoleEntries.map((entry) => (
                          <li key={entry.id} className={CONSOLE_STYLE[entry.method] ?? "text-foreground"}>
                            <span className="text-muted-foreground mr-1.5">
                              {entry.method === "error" ? "✕" : entry.method === "warn" ? "!" : "›"}
                            </span>
                            {entry.text}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div ref={consoleEndRef} />
                  </ScrollArea>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CodeWorkspace;
