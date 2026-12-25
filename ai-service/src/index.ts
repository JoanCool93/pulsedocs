import Fastify from "fastify";
import cors from "@fastify/cors";
import OpenAI from "openai";
import { z } from "zod";
import dotenv from "dotenv";
import { pool } from "./db.js";
import { chunkText } from "./chunker.js";

dotenv.config();

const fastify = Fastify({ logger: true });
const openai = new OpenAI({ apiKey: process.env.OPEN_AI_KEY, baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"});

await fastify.register(cors, {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
});

const embedSchema = z.object({
  document_id: z.number(),
  title: z.string(),
  content: z.string().min(1),
});

// 1. Endpoint interno llamado por Rails (ProcessDocumentJob)
fastify.post("/internal/embed", async (request, reply) => {
    const secret = request.headers["x-internal-secret"];
    if (secret !== process.env.INTERNAL_API_SECRET) {
        return reply.status(401).send({ error: "Unauthorized internal request" });
    }

    const parsed = embedSchema.safeParse(request.body);
    if (!parsed.success){
        return  reply.status(400).send({ error: parsed.error.flatten() });
    }

    const { document_id, title, content } = parsed.data;
    const chunks = chunkText(`${title}\n\n${content}`);

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("DELETE FROM document_chunks WHERE document_id = $1", [document_id]);

        for (let i = 0; i< chunks.length; i++) {
            const chunk = chunks[i];
            if (!chunk) continue;

            const embeddingRes = await openai.embeddings.create({
                // model: "text-embeddings-3-small", //This is for OpenAI
                model: "gemini-embedding-001",
                input: chunk,
                dimensions: 1536, //Esto solo se ocupa para Gemini
            });

            const embedding = embeddingRes.data[0]?.embedding;
            if (!embedding) {
                throw new Error(`No embedding returned for chunk ${i}`);
            }
            const vectorStr = `[${embedding.join(",")}]`;

            await client.query(
                `INSERT INTO document_chunks (document_id, chunk_index, content, embedding, created_at, updated_at)
                VALUES ($1, $2, $3, $4::vector, NOW(), NOW())`,
                [document_id, i, chunks[i], vectorStr]
            );
        }

        await client.query("COMMIT");
        return reply.send({ status: "indexed", chunk_count: chunks.length });
    } catch (err) {await client.query("ROLLBACK");
        request.log.error(err);
        return reply.status(500).send({ error: "Failed to generate embeddings" });
    } finally {
        client.release();
    }
});

const chatSchema = z.object({
    question: z.string().min(1),
    organization_id: z.number().default(1),
});

// 2. Endpoint RAG con Streaming (SSE) para el Frontend
fastify.post("/api/chat", async (request, reply) => {
    const parsed = chatSchema.safeParse(request.body);
    if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.flatten() })
    }

    const { question, organization_id } = parsed.data;

    // Se vectoriza la pregunta del usuario
    const qEmbedding = await openai.embeddings.create({
        // model: "text-embeddings-3-small", //This is for OpenIA
        model: "gemini-embedding-001",
        input: question,
        dimensions: 1536, //Esto solo se ocupa para Gemini
    });

    const questionVector = qEmbedding.data[0]?.embedding;
    if (!questionVector) {
        return reply.status(500).send({ error: "Failed to generate question embedding" });
    }
    const queryVector = `[${questionVector.join(",")}]`;

    //Busqueda semantica en pgvector filtrando por organizacion (multi-tenant)
    const { rows } = await pool.query(
        `SELECT dc.content, d.title, 1 - (dc.embedding <=> $1::vector) AS similarity
        FROM document_chunks dc
        JOIN documents d ON d.id = dc.document_id
        WHERE d.organization_id = $2 AND d.status = 'ready'
        ORDER BY dc.embedding <=> $1::vector
        LIMIT 4`,
        [queryVector, organization_id]
    );

    const context = rows
        .map((r, idx) => `[Fuente ${idx + 1}:${r.title}]\n${r.content}`)
        .join("\n\n---\n\n");
    
    //Configurar headers para Server-Sent Events (SSE)
    reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": process.env.FRONTEND_URL || "http://localhost:3000",
    });

    const stream = await openai.chat.completions.create({
        // model: 'gpt-4o-mini', //This is for OpenAI
        model: "gemini-3.5-flash-lite",
        stream: true,
        messages: [
            {
                role: "system",
                content: "Eres el asistente técnico de PulseDocs. Responde usando únicamente el contexto proporcionado y cita el título de la fuente entre corchetes. Si la respuesta no está en el contexto, dilo claramente.",
            },
            {
                role: "user",
                content: `Contexto:\n${context || "Sin documentos indexados."}\n\nPregunta: ${question}`,
            }
        ]
    });

    for await (const chunk of stream) {
        const token = chunk.choices[0]?.delta?.content;
        if (token) {
            reply.raw.write(`data: ${JSON.stringify({ token })}\n\n`)
        }
    }

    reply.raw.write(`data: ${JSON.stringify({ done: true, sources: rows.map((r) => r.title) })}\n\n`)
    reply.raw.end();
});

const start = async () => {
  try {
    const port = Number(process.env.PORT) || 3002;
    await fastify.listen({ port, host: "0.0.0.0" });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();