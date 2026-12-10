import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function requireGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return apiKey;
}

export function getStandardGeminiClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getDecisionsGeminiClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractCleanGeminiMessage(rawMsg: string): string {
  const trimmed = rawMsg.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string }; message?: string };
      if (parsed?.error?.message) return String(parsed.error.message).trim();
      if (parsed?.message) return String(parsed.message).trim();
    } catch {
      // Fall through to raw string
    }
  }
  return trimmed;
}

export function isHardPlanQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('check your plan and billing details') ||
    lower.includes('limit: 0') ||
    lower.includes('"quotavalue":"0"') ||
    lower.includes('quota_limit_value":"0"')
  );
}

export function mapGeminiError(err: unknown, modelHint = 'gemini-4-hydrogen'): { status: number; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const cleanMsg = extractCleanGeminiMessage(rawMsg);
  console.error(`[Gemini Error][${modelHint}]`, cleanMsg);

  if (
    rawMsg === 'GEMINI_API_KEY_MISSING' ||
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 503,
      message: 'AI service key is not configured or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
    if (isHardPlanQuotaError(rawMsg)) {
      return {
        status: 429,
        message:
          'This live web/map grounding tool is outside the free-tier API quota. Attach a billing-enabled Gemini API key in Settings > Secrets to use live Search & Maps grounding.',
      };
    }
    return {
      status: 429,
      message: 'AI service quota is temporarily busy. Please wait a few seconds and try again.',
    };
  }
  if (rawMsg.includes('NOT_FOUND') || rawMsg.includes('404')) {
    return {
      status: 400,
      message: `Requested AI model (${modelHint}) is currently unavailable.`,
    };
  }
  if (
    rawMsg.includes('400') ||
    rawMsg.includes('INVALID_ARGUMENT') ||
    rawMsg.includes('safety') ||
    rawMsg.includes('blocked')
  ) {
    return {
      status: 400,
      message: cleanMsg.slice(0, 220) || 'The uploaded content or prompt could not be processed.',
    };
  }
  return {
    status: 502,
    message: cleanMsg.slice(0, 220) || 'Unable to reach AI service right now. Please try again.',
  };
}

export type DecisionQuestionSpec =
  | {
      type: 'noul';
      instructions: string;
      criteria?: { true_description: string; false_description: string };
    }
  | {
      type: 'choice';
      instructions: string;
      criteria: Record<string, string>;
    }
  | {
      type: 'score';
      instructions: string;
      criteria: string[];
    };

export interface EvaluatedDecisionAnswer {
  key: string;
  type: 'noul' | 'choice' | 'score';
  confidence: number;
  noul?: number;
  choice?: string;
  score?: number;
  normalizedScore?: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

export async function runDecisionEvaluation(params: {
  input: string | Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mime_type: string; resolution?: 'low' | 'medium' | 'high' } | { type: 'document'; data: string; mime_type: 'application/pdf' }>;
  questions: Record<string, DecisionQuestionSpec>;
}): Promise<{
  model: string;
  totalOutputTokens: number;
  answers: Record<string, EvaluatedDecisionAnswer>;
}> {
  const decisionsAi = getDecisionsGeminiClient();

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: params.input as never,
    questions: params.questions as never,
  });

  if (!result.answers) {
    const fb = (result as { prompt_feedback?: unknown }).prompt_feedback;
    throw new Error(`Decisions evaluation returned no answers${fb ? ` (${JSON.stringify(fb)})` : ''}.`);
  }

  const formatted: Record<string, EvaluatedDecisionAnswer> = {};
  for (const [key, ans] of Object.entries(result.answers)) {
    if (!ans) continue;
    if (ans.type === 'noul') {
      formatted[key] = {
        key,
        type: 'noul',
        noul: Number(ans.noul ?? 0),
        confidence: Number(ans.confidence ?? 0),
      };
    } else if (ans.type === 'choice') {
      formatted[key] = {
        key,
        type: 'choice',
        choice: String(ans.choice ?? ''),
        probabilities: ans.probabilities as Record<string, number> | undefined,
        confidence: Number(ans.confidence ?? 0),
      };
    } else if (ans.type === 'score') {
      const spec = params.questions[key];
      const maxIdx = spec && spec.type === 'score' && spec.criteria.length > 1 ? spec.criteria.length - 1 : 1;
      const rawScore = Number(ans.score ?? 0);
      formatted[key] = {
        key,
        type: 'score',
        score: rawScore,
        normalizedScore: Math.round((rawScore / maxIdx) * 1000) / 10,
        legend: ans.legend as Record<string, string> | undefined,
        probabilities: ans.probabilities as Record<string, number> | undefined,
        confidence: Number(ans.confidence ?? 0),
      };
    }
  }

  const totalOutputTokens =
    Number((result as { usage?: { total_output_tokens?: number } }).usage?.total_output_tokens ?? 0);

  return {
    model: 'gemini-decision-1',
    totalOutputTokens,
    answers: formatted,
  };
}

export const ANALYZABLE_DOCUMENT_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export interface DocumentAnalysisResult {
  model: string;
  fileName: string;
  mimeType: string;
  documentType: string;
  summary: string;
  keyPoints: string[];
  extractedFields: Array<{ label: string; value: string }>;
  answer: string;
}

export async function analyzeSchoolDocument(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  question?: string;
  schoolName: string;
}): Promise<DocumentAnalysisResult> {
  const ai = getStandardGeminiClient();
  const cleanData = params.base64Data.includes(',')
    ? params.base64Data.slice(params.base64Data.indexOf(',') + 1)
    : params.base64Data;
  const buffer = Buffer.from(cleanData, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file appears to be empty.');
  }

  const userQuestion = (params.question || '').trim() ||
    'Summarize the key points, extract important dates, figures, tables, or action items, and explain its relevance to school administration.';

  let docPart: Record<string, unknown>;
  if (buffer.length > 14 * 1024 * 1024) {
    const blob = new Blob([buffer], { type: params.mimeType });
    const uploaded = await ai.files.upload({
      file: blob,
      config: { mimeType: params.mimeType, displayName: params.fileName },
    });
    docPart = {
      fileData: {
        fileUri: uploaded.uri,
        mimeType: uploaded.mimeType || params.mimeType,
      },
    };
  } else {
    docPart = {
      inlineData: {
        mimeType: params.mimeType,
        data: cleanData,
      },
    };
  }

  const promptText = `You are analyzing an uploaded document ("${params.fileName}", MIME: ${params.mimeType}) for ${params.schoolName}.
Strictly ground every fact, number, date, and name in the uploaded file only. Do not output markdown asterisks or hashes.
User request/question: ${userQuestion}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [docPart, { text: promptText }],
    } as never,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          documentType: { type: Type.STRING, description: 'Concise document classification e.g. Tuition Invoice, Timetable, Circular, Syllabus, Spreadsheet.' },
          summary: { type: Type.STRING, description: 'Clear executive summary grounded directly in the file.' },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 8 concrete key points or takeaways from the document.',
          },
          extractedFields: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
              },
            },
            description: 'Structured key-value facts extracted (dates, totals, names, classes, deadlines).',
          },
          answer: { type: Type.STRING, description: 'Direct answer to the user question grounded in the file.' },
        },
      },
    },
  });

  const rawText = (response.text || '{}').trim();
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  let parsed: Partial<DocumentAnalysisResult> = {};
  try {
    parsed = JSON.parse(stripped) as Partial<DocumentAnalysisResult>;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as Partial<DocumentAnalysisResult>;
      } catch {
        parsed = { summary: stripped.slice(0, 1200) };
      }
    } else if (stripped) {
      parsed = { summary: stripped.slice(0, 1200) };
    }
  }
  return {
    model: 'gemini-4-hydrogen',
    fileName: params.fileName,
    mimeType: params.mimeType,
    documentType: String(parsed.documentType || 'School Document'),
    summary: String(parsed.summary || 'No summary extracted.'),
    keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.map(String) : [],
    extractedFields: Array.isArray(parsed.extractedFields)
      ? parsed.extractedFields.map((f) => ({ label: String(f.label || ''), value: String(f.value || '') }))
      : [],
    answer: String(parsed.answer || parsed.summary || ''),
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function hashContentForEmbedding(text: string): string {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

export async function embedSingleMultimodal(params: {
  text?: string;
  mediaBase64?: string;
  mediaMimeType?: string;
}): Promise<number[]> {
  const ai = getStandardGeminiClient();
  const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
  if (params.text && params.text.trim()) {
    contents.push(params.text.trim());
  }
  if (params.mediaBase64 && params.mediaMimeType) {
    const clean = params.mediaBase64.includes(',')
      ? params.mediaBase64.slice(params.mediaBase64.indexOf(',') + 1)
      : params.mediaBase64;
    contents.push({
      inlineData: {
        data: clean,
        mimeType: params.mediaMimeType,
      },
    });
  }
  if (contents.length === 0) {
    throw new Error('Provide a text query or media file to search.');
  }

  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: contents.length === 1 && typeof contents[0] === 'string' ? contents[0] : (contents as never),
  });

  const vec = result.embeddings?.[0]?.values;
  if (!Array.isArray(vec) || vec.length === 0) {
    throw new Error('Embedding service returned no vector.');
  }
  return vec;
}

export async function embedTextBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getStandardGeminiClient();
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: texts as never,
  });
  return (result.embeddings || []).map((e) => e.values || []);
}

export interface SearchGroundingLink {
  title: string;
  uri: string;
}

export async function runGoogleSearchGroundedQuery(params: {
  query: string;
  schoolName: string;
  district?: string;
}): Promise<{
  model: string;
  answer: string;
  sources: SearchGroundingLink[];
}> {
  const ai = getStandardGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `School Context: ${params.schoolName}${params.district ? ` (${params.district})` : ''}.\nQuestion: ${params.query}\nProvide a clear, accurate, factual answer without markdown asterisks or hashes.`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const answer = (response.text || '').trim();
  const rawChunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as Array<{
    web?: { uri?: string; title?: string };
  }>;
  const seen = new Set<string>();
  const sources: SearchGroundingLink[] = [];
  for (const c of rawChunks) {
    const uri = c.web?.uri;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        uri,
        title: c.web?.title || uri,
      });
    }
  }

  return {
    model: 'gemini-4-hydrogen',
    answer: answer || 'No search-grounded response was generated.',
    sources,
  };
}

export interface MapsGroundingPlace {
  title: string;
  uri: string;
  reviewSnippets: string[];
}

export async function runGoogleMapsGroundedQuery(params: {
  query: string;
  schoolName: string;
  address?: string;
  latLng?: { latitude: number; longitude: number } | null;
}): Promise<{
  model: string;
  answer: string;
  places: MapsGroundingPlace[];
}> {
  const ai = getStandardGeminiClient();
  const locationPrompt = params.address ? `Campus address: ${params.address}. ` : '';
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `${locationPrompt}School: ${params.schoolName}. Question: ${params.query}`,
    config: {
      tools: [{ googleMaps: {} }],
      ...(params.latLng &&
      Number.isFinite(params.latLng.latitude) &&
      Number.isFinite(params.latLng.longitude)
        ? {
            toolConfig: {
              retrievalConfig: {
                latLng: {
                  latitude: params.latLng.latitude,
                  longitude: params.latLng.longitude,
                },
              },
            },
          }
        : {}),
    } as never,
  });

  const answer = (response.text || '').trim();
  const rawChunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as Array<{
    maps?: {
      uri?: string;
      title?: string;
      placeAnswerSources?: {
        reviewSnippets?: Array<{ content?: string; text?: string } | string>;
      };
    };
  }>;

  const seen = new Set<string>();
  const places: MapsGroundingPlace[] = [];
  for (const c of rawChunks) {
    const uri = c.maps?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const snippetsRaw = c.maps?.placeAnswerSources?.reviewSnippets || [];
    const reviewSnippets = snippetsRaw
      .map((s) => (typeof s === 'string' ? s : s.content || s.text || ''))
      .filter(Boolean);
    places.push({
      uri,
      title: c.maps?.title || 'View Place on Google Maps',
      reviewSnippets,
    });
  }

  return {
    model: 'gemini-4-hydrogen',
    answer: answer || 'No location-grounded results were returned.',
    places,
  };
}
