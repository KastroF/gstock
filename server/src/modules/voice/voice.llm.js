const Anthropic = require("@anthropic-ai/sdk").default;
const env = require("../../config/env");
const { AppError, ERROR_CODES } = require("../../lib/errors");

let client = null;
// Remplaçable dans les tests : (request) => ({ output, usage }).
let override = null;

function setExtractor(fn) {
  override = fn;
}

function getClient() {
  if (!env.anthropicApiKey) throw new AppError(503, ERROR_CODES.VOICE_UNAVAILABLE);
  if (!client) client = new Anthropic({ apiKey: env.anthropicApiKey, timeout: 45_000, maxRetries: 1 });
  return client;
}

/**
 * Transforme une phrase en données structurées selon `schema` (sortie JSON stricte).
 * Renvoie { output, usage: { inputTokens, outputTokens } }.
 */
async function extract({ system, user, schema }) {
  if (override) return override({ system, user, schema });
  const c = getClient();
  let response;
  try {
    response = await c.beta.messages.create({
      model: env.voiceModel,
      max_tokens: 8000,
      // Tâche courte d'extraction : effort bas = réponse rapide et peu coûteuse.
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      // Si le modèle décline par prudence, l'API relance sur un modèle de secours.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: user }],
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new AppError(503, ERROR_CODES.VOICE_UNAVAILABLE, { reason: "rate_limited" });
    if (err instanceof Anthropic.APIError) {
      console.error(`[voice] API ${err.status}: ${err.message}`);
      throw new AppError(503, ERROR_CODES.VOICE_UNAVAILABLE);
    }
    throw err;
  }
  const usage = { inputTokens: response.usage?.input_tokens || 0, outputTokens: response.usage?.output_tokens || 0 };
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    throw Object.assign(new AppError(422, ERROR_CODES.VOICE_NOT_UNDERSTOOD), { usage });
  }
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  try {
    return { output: JSON.parse(text), usage };
  } catch {
    throw Object.assign(new AppError(422, ERROR_CODES.VOICE_NOT_UNDERSTOOD), { usage });
  }
}

module.exports = { extract, setExtractor };
