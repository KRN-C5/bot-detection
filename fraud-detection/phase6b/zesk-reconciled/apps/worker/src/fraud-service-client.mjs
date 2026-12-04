import { lstatSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const EVENT_FIELDS = ["schema_version", "event_id", "event_type", "fixture_id", "occurred_at", "correlation_id"];
const EVENT_TYPES = new Set(["submission.verification_required", "provider.observation_corrected"]);
const FIXTURES = new Set(["clip_a_review", "clip_b_missing", "clip_a_correction"]);
const ADVISORY = new Set(["Potential bot risk", "No unusual activity detected", "Insufficient data", "Review required"]);

export class FraudDeliveryError extends Error {
  constructor(code, message) { super(message); this.name = "FraudDeliveryError"; this.code = code; }
}

export function validateSyntheticEvent(event) {
  if (!event || typeof event !== "object" || Array.isArray(event) ||
      Object.keys(event).sort().join(",") !== [...EVENT_FIELDS].sort().join(",")) {
    throw new FraudDeliveryError("INVALID_EVENT", "Invalid synthetic event envelope");
  }
  if (event.schema_version !== 2 || typeof event.event_id !== "string" ||
      !/^synthetic_[a-zA-Z0-9_-]{8,72}$/.test(event.event_id) ||
      !EVENT_TYPES.has(event.event_type) || !FIXTURES.has(event.fixture_id) ||
      typeof event.occurred_at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(event.occurred_at) ||
      !Number.isFinite(Date.parse(event.occurred_at)) || typeof event.correlation_id !== "string" ||
      !/^synthetic_[a-zA-Z0-9_-]{8,72}$/.test(event.correlation_id)) {
    throw new FraudDeliveryError("INVALID_EVENT", "Invalid synthetic event envelope");
  }
  if ((event.fixture_id === "clip_a_correction") !== (event.event_type === "provider.observation_corrected")) {
    throw new FraudDeliveryError("INVALID_EVENT", "Fixture and event type mismatch");
  }
  return event;
}

function serviceUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new FraudDeliveryError("INVALID_CONFIG", "Invalid fraud service URL"); }
  const allowedEndpoint = (url.hostname === "127.0.0.1" && Boolean(url.port)) ||
    (url.hostname === "fraud-service" && url.port === "4400");
  if (url.protocol !== "http:" || !allowedEndpoint || url.username || url.password ||
      url.search || url.hash || url.pathname !== "/integration/v2") {
    throw new FraudDeliveryError("INVALID_CONFIG", "Synthetic service must use loopback HTTP and v2 path");
  }
  return url;
}

function privateTokenFile(filename) {
  let info;
  try { info = lstatSync(filename); } catch { throw new FraudDeliveryError("INVALID_CREDENTIAL", "Synthetic service credential unavailable"); }
  if (!info.isFile() || (info.mode & 0o077) !== 0 || (typeof process.getuid === "function" && info.uid !== process.getuid())) {
    throw new FraudDeliveryError("INVALID_CREDENTIAL", "Synthetic service credential must be private");
  }
  const token = readFileSync(filename, "utf8").trim();
  if (!/^[\x21-\x7e]{32,512}$/.test(token)) throw new FraudDeliveryError("INVALID_CREDENTIAL", "Synthetic service credential invalid");
  return token;
}

function parseReceipt(response, event) {
  const required = ["schema_version", "event_id", "receipt_id", "correlation_id", "status", "advisory_status", "synthetic"];
  if (!response || typeof response !== "object" || Array.isArray(response) ||
      Object.keys(response).sort().join(",") !== [...required].sort().join(",") || response.schema_version !== 2 ||
      response.event_id !== event.event_id || response.correlation_id !== event.correlation_id ||
      typeof response.receipt_id !== "string" || !response.receipt_id.startsWith("synthetic_") ||
      !["accepted", "duplicate"].includes(response.status) || !ADVISORY.has(response.advisory_status) || response.synthetic !== true) {
    throw new FraudDeliveryError("INVALID_RESPONSE", "Fraud service returned an invalid receipt");
  }
  return response;
}

function deliveryConfig(options = {}) {
  const enabled = options.enabled ?? process.env.ZESK_FRAUD_INTEGRATION_ENABLED === "1";
  const emergencyDisabled = options.emergencyDisabled ?? process.env.ZESK_FRAUD_EMERGENCY_DISABLED === "1";
  const mode = options.mode ?? process.env.ZESK_MODE;
  if (!enabled || emergencyDisabled || mode !== "synthetic-integration") {
    throw new FraudDeliveryError("DISABLED", "Synthetic fraud delivery is disabled");
  }
  const url = serviceUrl(options.url ?? process.env.ZESK_FRAUD_SERVICE_URL ?? "");
  const token = options.token ?? privateTokenFile(options.tokenFile ?? process.env.ZESK_FRAUD_SERVICE_TOKEN_FILE ?? "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 2000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 5000) {
    throw new FraudDeliveryError("INVALID_CONFIG", "Timeout must be between 100 and 5000 ms");
  }
  return { url, token, fetchImpl, timeoutMs };
}

export async function checkSyntheticServiceReady(options = {}) {
  const {url, token, fetchImpl, timeoutMs} = deliveryConfig(options);
  let response;
  try {
    response = await fetchImpl(new URL("ready", `${url.href}/`), {
      method: "GET", headers: {authorization: `Bearer ${token}`}, signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new FraudDeliveryError("SERVICE_UNAVAILABLE", "Fraud service readiness check failed");
  }
  if (!response.ok) throw new FraudDeliveryError("SERVICE_UNAVAILABLE", `Fraud service readiness unavailable (${response.status})`);
  let body;
  try { body = await response.json(); } catch { throw new FraudDeliveryError("INVALID_RESPONSE", "Fraud service returned invalid readiness data"); }
  if (!body || body.ok !== true || Object.keys(body).length !== 1) {
    throw new FraudDeliveryError("INVALID_RESPONSE", "Fraud service returned invalid readiness data");
  }
  return {ok:true};
}

export async function deliverSyntheticEvent(event, options = {}) {
  validateSyntheticEvent(event);
  const {url, token, fetchImpl, timeoutMs} = deliveryConfig(options);
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if ((options.emergencyDisabled ?? process.env.ZESK_FRAUD_EMERGENCY_DISABLED === "1")) {
      throw new FraudDeliveryError("DISABLED", "Synthetic fraud delivery is disabled");
    }
    try {
      const response = await fetchImpl(new URL("events", `${url.href}/`), {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "idempotency-key": event.event_id,
          "x-correlation-id": event.correlation_id,
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new FraudDeliveryError("RETRYABLE", `Fraud service unavailable (${response.status})`);
      } else if (!response.ok) {
        throw new FraudDeliveryError("REJECTED", `Fraud service rejected event (${response.status})`);
      } else {
        let body;
        try { body = await response.json(); } catch { throw new FraudDeliveryError("INVALID_RESPONSE", "Fraud service returned invalid JSON"); }
        return parseReceipt(body, event);
      }
    } catch (error) {
      if (error instanceof FraudDeliveryError && error.code !== "RETRYABLE") throw error;
      lastError = error instanceof FraudDeliveryError ? error : new FraudDeliveryError("DELIVERY_UNAVAILABLE", "Fraud service request failed");
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
  }
  throw lastError ?? new FraudDeliveryError("DELIVERY_UNAVAILABLE", "Fraud service request failed");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(0, "utf8"));
    const result = await deliverSyntheticEvent(input);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    const code = error instanceof FraudDeliveryError ? error.code : "DELIVERY_FAILED";
    process.stderr.write(`${JSON.stringify({error:code})}\n`);
    process.exitCode = 1;
  }
}
