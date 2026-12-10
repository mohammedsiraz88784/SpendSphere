import { auth } from '../firebase/config';
import type {
  AiExplanationPayload,
  AiExplanationResponse,
} from '../types/finance';

/**
 * Calls the server-side Gemini explanation route with the current user's
 * Firebase ID token and strictly aggregated, privacy-minimized financial totals.
 * Never fabricates responses on error.
 */
export async function requestAiInsightExplanation(
  payload: AiExplanationPayload
): Promise<AiExplanationResponse> {
  const currentUser = auth?.currentUser ?? null;
  if (!currentUser) {
    throw new Error('Please sign in before requesting an AI explanation.');
  }

  const idToken = await currentUser.getIdToken();

  const response = await fetch('/api/insights/explain', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  let parsedBody: Record<string, unknown> | null = null;
  try {
    parsedBody = (await response.json()) as Record<string, unknown>;
  } catch {
    parsedBody = null;
  }

  if (!response.ok) {
    const errorMessage =
      parsedBody && typeof parsedBody.error === 'string'
        ? parsedBody.error
        : `Explanation request failed (${response.status}).`;
    throw new Error(errorMessage);
  }

  if (
    !parsedBody ||
    typeof parsedBody.summary !== 'string' ||
    !Array.isArray(parsedBody.keyTakeaways) ||
    !Array.isArray(parsedBody.practicalFocusAreas) ||
    typeof parsedBody.disclaimer !== 'string'
  ) {
    throw new Error('Received an unexpected response format from the explanation service.');
  }

  return {
    summary: parsedBody.summary,
    keyTakeaways: parsedBody.keyTakeaways.filter(
      (item): item is string => typeof item === 'string'
    ),
    practicalFocusAreas: parsedBody.practicalFocusAreas.filter(
      (item): item is string => typeof item === 'string'
    ),
    disclaimer: parsedBody.disclaimer,
    model:
      typeof parsedBody.model === 'string' ? parsedBody.model : 'gemini-4-hydrogen',
    generatedAt:
      typeof parsedBody.generatedAt === 'string'
        ? parsedBody.generatedAt
        : new Date().toISOString(),
  };
}
