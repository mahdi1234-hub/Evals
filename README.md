# Multimodal AI Chat with Agent Tracing

A Next.js multimodal AI chat application powered by **Groq AI** (Llama 4 Scout) with **RAG** (Retrieval-Augmented Generation) via **Pinecone**, and full **AI agent tracing and observability** via [JudgmentLabs.ai](https://judgmentlabs.ai).

## Features

- **Multimodal Chat**: Supports PDF, Word documents, images, and video uploads
- **RAG Pipeline**: Documents are chunked, embedded, and stored in Pinecone for context-aware responses
- **Vision Support**: Image and video analysis using Llama 4 Scout vision model via Groq
- **AI Agent Tracing & Observability**: Every conversation input/output, LLM call, RAG retrieval, and tool invocation is traced via [JudgmentLabs](https://docs.judgmentlabs.ai/documentation) using the `judgeval` SDK
  - View all conversation history on the Judgment platform
  - Track LLM metadata (model, provider, token usage)
  - Session-based trace grouping
  - Nested span tracing for RAG retrieval, document storage, and LLM calls

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **LLM**: Groq AI (OpenAI-compatible, Llama 4 Scout)
- **Vector DB**: Pinecone
- **Observability**: JudgmentLabs / `judgeval` (OpenTelemetry-based)
- **UI**: Tailwind CSS, Radix UI, shadcn/ui

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Set up environment variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Required variables:

```env
GROQ_API_KEY=your_groq_api_key
PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=rag-knowledge-base
JUDGMENT_API_KEY=your_judgment_api_key
JUDGMENT_ORG_ID=your_judgment_org_id
```

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser.

## AI Agent Tracing

This project integrates [JudgmentLabs](https://judgmentlabs.ai) for full observability of the AI agent. Every chat request traces:

1. **`handleChatRequest`** (function span) - The top-level conversation handler with input/output recording
2. **`getRelevantContext`** (tool span) - RAG context retrieval from Pinecone
3. **`storeDocumentInPinecone`** (tool span) - Document embedding and storage
4. **`callGroqLLM`** (LLM span) - The Groq AI LLM call with model metadata

All traces are viewable in the [Judgment Platform](https://app.judgmentlabs.ai) with session grouping, conversation history, and LLM performance metrics.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
