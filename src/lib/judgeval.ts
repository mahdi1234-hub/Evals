import { Tracer } from "judgeval";

let tracerInitialized = false;

export async function initTracer() {
  if (tracerInitialized) return;
  try {
    await Tracer.init({
      projectName: "multimodal-ai-chat",
      apiKey: process.env.JUDGMENT_API_KEY,
      organizationId: process.env.JUDGMENT_ORG_ID,
    });
    tracerInitialized = true;
    console.log("[Judgeval] Tracer initialized successfully");
  } catch (error) {
    console.error("[Judgeval] Failed to initialize tracer:", error);
  }
}

export { Tracer };
