"use client";

import { useEffect, useState } from "react";

interface DocumentItem {
  id: number;
  title: string;
  status: "pending" | "processing" | "ready" | "failed";
  created_at: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
}

const CORE_API = process.env.NEXT_PUBLIC_CORE_API_URL || "http://127.0.0.1:3001";
const AI_API = process.env.NEXT_PUBLIC_AI_SERVICE_URL || "http://127.0.0.1:3002";

export default function PulseDocsHome() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [uploading, setUploading] = useState(false);

  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);

  const fetchDocuments = async () => {
    try {
      const res = await fetch(`${CORE_API}/api/v1/documents`);
      if (res.ok) setDocuments(await res.json());
    } catch (err) {
      console.error("Error cargando documentos:", err);
    }
  };

  useEffect(() => {
    fetchDocuments();
    const interval = setInterval(fetchDocuments, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setUploading(true);

    try {
      const res = await fetch(`${CORE_API}/api/v1/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document: { title, content } }),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        await fetchDocuments();
      }
    } finally {
      setUploading(false);
    }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || streaming) return;

    const userQuestion = question.trim();
    setQuestion("");
    setStreaming(true);

    setMessages((prev) => [
      ...prev,
      { role: "user", content: userQuestion },
      { role: "assistant", content: "" },
    ]);

    try {
      const res = await fetch(`${AI_API}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: userQuestion, organization_id: 1 }),
      });

      if (!res.body) throw new Error("Sin stream de respuesta");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const event of events) {
          if (!event.startsWith("data: ")) continue;
          const payload = JSON.parse(event.replace("data: ", ""));

          if (payload.token) {
            setMessages((prev) => {
              const updated = [...prev];
              updated[updated.length - 1] = {
                ...updated[updated.length - 1],
                content: updated[updated.length - 1].content + payload.token,
              };
              return updated;
            });
          }

          if (payload.done && payload.sources) {
            setMessages((prev) => {
              const updated = [...prev];
              updated[updated.length - 1] = {
                ...updated[updated.length - 1],
                sources: Array.from(new Set(payload.sources as string[])),
              };
              return updated;
            });
          }
        }
      }
    } catch (err) {
      console.error("Error en chat:", err);
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: "assistant",
          content: "Error conectando con el servicio de IA.",
        };
        return updated;
      });
    } finally {
      setStreaming(false);
    }
  };

  const statusColor = (status: DocumentItem["status"]) => {
    switch (status) {
      case "ready":
        return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
      case "processing":
        return "bg-amber-500/15 text-amber-400 border-amber-500/30";
      case "failed":
        return "bg-rose-500/15 text-rose-400 border-rose-500/30";
      default:
        return "bg-zinc-500/15 text-zinc-300 border-zinc-500/30";
    }
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="border-b border-zinc-800 pb-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">PulseDocs</h1>
            <p className="text-sm text-zinc-400">
              Búsqueda semántica RAG con Rails, Fastify y pgvector
            </p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Panel izquierdo: Documentos */}
          <section className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleUpload}
              className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-5 space-y-4"
            >
              <h2 className="text-sm font-medium text-zinc-200">
                Subir nuevo documento
              </h2>
              <input
                type="text"
                placeholder="Título (ej. Manual de Arquitectura)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:outline-none focus:border-zinc-500"
              />
              <textarea
                placeholder="Pega aquí el contenido del documento..."
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:outline-none focus:border-zinc-500 resize-none"
              />
              <button
                type="submit"
                disabled={uploading}
                className="w-full rounded-lg bg-zinc-100 text-zinc-950 font-medium text-sm py-2 hover:bg-zinc-200 disabled:opacity-50 transition"
              >
                {uploading ? "Enviando..." : "Indexar documento"}
              </button>
            </form>

            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-medium text-zinc-200">
                Documentos ({documents.length})
              </h2>
              {documents.length === 0 ? (
                <p className="text-sm text-zinc-500">Aún no hay documentos indexados.</p>
              ) : (
                <ul className="space-y-2">
                  {documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between bg-zinc-950 border border-zinc-800/80 rounded-lg px-3 py-2.5"
                    >
                      <span className="text-sm truncate pr-3">{doc.title}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border shrink-0 ${statusColor(
                          doc.status
                        )}`}
                      >
                        {doc.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Panel derecho: Chat RAG */}
          <section className="lg:col-span-7 bg-zinc-900/70 border border-zinc-800 rounded-xl p-5 flex flex-col h-[600px]">
            <h2 className="text-sm font-medium text-zinc-200 mb-4">
              Asistente de documentación
            </h2>

            <div className="flex-1 overflow-y-auto space-y-4 pr-1 mb-4">
              {messages.length === 0 && (
                <p className="text-sm text-zinc-500">
                  Haz una pregunta sobre tus documentos indexados para probar la búsqueda semántica.
                </p>
              )}

              {messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                      msg.role === "user"
                        ? "bg-zinc-100 text-zinc-950"
                        : "bg-zinc-950 border border-zinc-800 text-zinc-200"
                    }`}
                  >
                    {msg.content || (streaming && idx === messages.length - 1 ? "..." : "")}
                  </div>
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {msg.sources.map((src, i) => (
                        <span
                          key={i}
                          className="text-[11px] text-zinc-400 bg-zinc-950 border border-zinc-800 px-2 py-0.5 rounded"
                        >
                          Fuente: {src}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleChat} className="flex gap-2">
              <input
                type="text"
                placeholder="Pregunta algo sobre tus documentos..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={streaming}
                className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:outline-none focus:border-zinc-500"
              />
              <button
                type="submit"
                disabled={streaming}
                className="rounded-lg bg-emerald-500 text-zinc-950 font-medium text-sm px-4 py-2 hover:bg-emerald-400 disabled:opacity-50 transition"
              >
                Enviar
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}