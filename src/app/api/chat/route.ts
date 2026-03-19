import { NextRequest, NextResponse } from "next/server";
import { getGroqClient, MODELS } from "@/lib/groq";
import { generateEmbedding, chunkText } from "@/lib/embeddings";
import { getIndex } from "@/lib/pinecone";
import { detectFileType, extractTextFromFile } from "@/lib/file-parser";
import { initTracer, Tracer } from "@/lib/judgeval";

export const maxDuration = 60;

interface FileData {
  name: string;
  mimeType: string;
  base64: string;
  extractedText?: string;
  type: string;
}

// Wrap RAG context retrieval with tracing
const getRelevantContext = Tracer.observe(
  async function getRelevantContext(query: string, namespace: string): Promise<string[]> {
    try {
      const queryEmbedding = await generateEmbedding(query);
      const index = getIndex();
      const results = await index.namespace(namespace).query({
        vector: queryEmbedding,
        topK: 5,
        includeMetadata: true,
      } as Parameters<ReturnType<ReturnType<typeof getIndex>["namespace"]>["query"]>[0]);

      return (
        results.matches
          ?.filter((m) => (m.score || 0) > 0.3)
          .map((m) => (m.metadata?.text as string) || "") || []
      );
    } catch (error) {
      console.error("Error querying Pinecone:", error);
      return [];
    }
  },
  "tool"
);

// Wrap document storage with tracing
const storeDocumentInPinecone = Tracer.observe(
  async function storeDocumentInPinecone(
    text: string,
    filename: string,
    namespace: string
  ): Promise<void> {
    try {
      const chunks = chunkText(text, 500, 100);
      const index = getIndex();

      const vectors = await Promise.all(
        chunks.map(async (chunk, i) => {
          const embedding = await generateEmbedding(chunk);
          return {
            id: `${filename}-chunk-${i}-${Date.now()}`,
            values: embedding,
            metadata: {
              text: chunk,
              filename,
              chunkIndex: i,
            },
          };
        })
      );

      // Upsert in batches of 100
      for (let i = 0; i < vectors.length; i += 100) {
        const batch = vectors.slice(i, i + 100);
        await index.namespace(namespace).upsert({ records: batch });
      }
    } catch (error) {
      console.error("Error storing in Pinecone:", error);
    }
  },
  "tool"
);

// Wrap the LLM call with tracing
const callGroqLLM = Tracer.observe(
  async function callGroqLLM(
    messages: Parameters<ReturnType<typeof getGroqClient>["chat"]["completions"]["create"]>[0]["messages"],
    modelToUse: string
  ): Promise<string> {
    const groq = getGroqClient();
    const completion = await groq.chat.completions.create({
      model: modelToUse,
      messages,
      temperature: 0.7,
      max_tokens: 4096,
    });

    const responseContent =
      completion.choices[0]?.message?.content || "I could not generate a response.";

    Tracer.recordLLMMetadata({
      model: modelToUse,
      provider: "groq",
      output_tokens: completion.usage?.completion_tokens ?? null,
      non_cached_input_tokens: completion.usage?.prompt_tokens ?? null,
    });

    return responseContent;
  },
  "llm"
);

// Main chat handler wrapped with tracing
const handleChatRequest = Tracer.observe(
  async function handleChatRequest(
    message: string,
    sessionId: string,
    history: Array<{ role: string; content: string }>,
    files: FileData[]
  ): Promise<{
    content: string;
    model: string;
    filesProcessed: Array<{ name: string; type: string; hasText: boolean }>;
  }> {
    // Set session ID for trace grouping
    Tracer.setSessionId(sessionId);
    Tracer.setInput({ message, sessionId, filesCount: files.length, history });

    // Determine if we need vision model
    const hasImages = files.some((f) => f.type === "image");
    const hasVideos = files.some((f) => f.type === "video");
    const needsVision = hasImages || hasVideos;
    const modelToUse = needsVision ? MODELS.vision : MODELS.text;

    // Build context from RAG
    let ragContext = "";
    const textFiles = files.filter((f) => f.extractedText);
    if (textFiles.length > 0 || message) {
      const contextChunks = await getRelevantContext(message, sessionId);
      if (contextChunks.length > 0) {
        ragContext = `\n\nRelevant context from uploaded documents:\n${contextChunks.join("\n---\n")}`;
      }
    }

    // Build messages for Groq
    type GroqMessage = {
      role: "system" | "user" | "assistant";
      content:
        | string
        | Array<{
            type: string;
            text?: string;
            image_url?: { url: string };
          }>;
    };

    const messages: GroqMessage[] = [
      {
        role: "system" as const,
        content: `You are a powerful multimodal AI assistant that can analyze documents, images, and videos. 
You provide detailed, accurate responses based on the content shared with you.
When documents are uploaded, you have access to their extracted text content.
When images are shared, you can see and analyze them.
Be helpful, thorough, and precise in your responses.
Always reference specific content from the uploaded files when answering questions about them.${ragContext}`,
      },
    ];

    // Add conversation history
    for (const msg of history.slice(-10)) {
      messages.push({
        role: msg.role as "user" | "assistant",
        content: msg.content,
      });
    }

    // Build current user message
    if (needsVision) {
      const content: Array<{
        type: string;
        text?: string;
        image_url?: { url: string };
      }> = [];

      // Add text content
      let textContent = message || "";
      for (const file of textFiles) {
        textContent += `\n\n[Content from ${file.name}]:\n${file.extractedText?.substring(0, 3000)}`;
      }
      if (textContent) {
        content.push({ type: "text", text: textContent });
      }

      // Add images
      for (const file of files) {
        if (file.type === "image") {
          content.push({
            type: "image_url",
            image_url: {
              url: `data:${file.mimeType};base64,${file.base64}`,
            },
          });
        }
        // For video, send a frame description request
        if (file.type === "video") {
          content.push({
            type: "text",
            text: `[Video file uploaded: ${file.name}]. Please analyze this video based on what you can determine from its name and any context provided. Note: Direct video frame analysis requires specialized processing.`,
          });
        }
      }

      messages.push({ role: "user" as const, content });
    } else {
      let textContent = message || "";
      for (const file of textFiles) {
        textContent += `\n\n[Content from ${file.name}]:\n${file.extractedText?.substring(0, 4000)}`;
      }
      // For video files without images
      for (const file of files.filter((f) => f.type === "video")) {
        textContent += `\n\n[Video file uploaded: ${file.name}]. Please provide analysis based on the filename and any additional context.`;
      }
      messages.push({ role: "user" as const, content: textContent });
    }

    const responseContent = await callGroqLLM(
      messages as Parameters<
        ReturnType<typeof getGroqClient>["chat"]["completions"]["create"]
      >[0]["messages"],
      modelToUse
    );

    const result = {
      content: responseContent,
      model: modelToUse,
      filesProcessed: files.map((f) => ({
        name: f.name,
        type: f.type,
        hasText: !!f.extractedText,
      })),
    };

    Tracer.setOutput(result);

    return result;
  },
  "function"
);

export async function POST(request: NextRequest) {
  // Initialize the JudgmentLabs tracer (idempotent)
  await initTracer();

  try {
    const formData = await request.formData();
    const message = formData.get("message") as string;
    const sessionId = (formData.get("sessionId") as string) || "default";
    const historyStr = formData.get("history") as string;
    const history = historyStr ? JSON.parse(historyStr) : [];

    const files: FileData[] = [];
    const fileEntries = formData.getAll("files");

    // Process uploaded files
    for (const entry of fileEntries) {
      if (entry instanceof File) {
        const buffer = Buffer.from(await entry.arrayBuffer());
        const fileType = detectFileType(entry.name, entry.type);

        const fileData: FileData = {
          name: entry.name,
          mimeType: entry.type,
          base64: buffer.toString("base64"),
          type: fileType,
        };

        // Extract text from text-based files
        if (fileType === "pdf" || fileType === "docx") {
          const text = await extractTextFromFile(buffer, fileType);
          if (text) {
            fileData.extractedText = text;
            // Store in Pinecone for RAG (traced)
            await storeDocumentInPinecone(text, entry.name, sessionId);
          }
        }

        files.push(fileData);
      }
    }

    // Run the main chat handler (fully traced)
    const result = await handleChatRequest(message, sessionId, history, files);

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Chat API error:", error);
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to process request", details: errMsg },
      { status: 500 }
    );
  }
}
