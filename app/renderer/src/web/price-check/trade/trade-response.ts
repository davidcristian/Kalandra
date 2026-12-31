import type { NotSentReason } from "@ipc/request-sender";
import type { TradeResponse } from "./common";

/** A trade site response that holds no data, with the HTTP status the site answered. */
export class TradeResponseError extends Error {
  constructor(
    message: string,
    readonly status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "TradeResponseError";
  }
}

/** What the site answers with its own text "Unauthorized", which does not say what to do. */
const SIGN_IN_NEEDED = 401;
/** How the site's error starts for a search with more filters than it allows, which are fewer without a sign-in. */
export const TOO_COMPLEX = "Query is too complex.";

function notData(status: number, options?: ErrorOptions) {
  return new TradeResponseError(
    `The trade site sent a web page instead of data (status ${status}). It can be down, under maintenance or showing a bot check.`,
    status,
    options,
  );
}

const failedText = (status: number) =>
  `The trade site request failed (status ${status}).`;

/** Returns the error for a request that failed without a message of the site. */
export function requestFailed(status: number): TradeResponseError {
  return new TradeResponseError(failedText(status), status);
}

/** An answer of another form, or one whose listings all have another form. */
export class UnreadableAnswerError extends TradeResponseError {
  constructor(status: number) {
    super(failedText(status), status);
    this.name = "UnreadableAnswerError";
  }
}

/** Main did not send the request, so no trade site answered it. The text is that of any failed request. */
export class NotSentError extends Error {
  constructor(
    readonly reason: NotSentReason,
    status: number,
  ) {
    super(failedText(status));
    this.name = "NotSentError";
  }
}

/** Returns the text of an error that the site sent, or an empty text when it has none. */
function errorText(error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  return "message" in error && typeof error.message === "string"
    ? error.message
    : "";
}

/** Returns the JSON data of a trade site response, or throws a TradeResponseError with the site's error or the status. */
export async function readTradeData<T>(
  response: Pick<Response, "ok" | "status" | "text">,
): Promise<T> {
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch (error) {
    throw notData(response.status, { cause: error });
  }
  if (typeof body !== "object" || body === null) {
    throw notData(response.status);
  }

  if (response.status === SIGN_IN_NEEDED) {
    throw new TradeResponseError(
      `The trade site answers this search only with a sign-in (status ${response.status}). Sign in to pathofexile.com in your browser with Kalandra's extension, or in the built-in browser.`,
      response.status,
    );
  }
  const data = body as TradeResponse<T>;
  if (data.error != null) {
    const message = errorText(data.error);
    throw message
      ? new TradeResponseError(message, response.status)
      : requestFailed(response.status);
  }
  if (!response.ok) throw requestFailed(response.status);
  return data;
}

/** Returns whether an error is the trade site's refusal of a request that it can answer with a sign-in. */
export function needsSignIn(error: unknown): boolean {
  return (
    error instanceof TradeResponseError &&
    (error.status === SIGN_IN_NEEDED || error.message.startsWith(TOO_COMPLEX))
  );
}

/** Returns whether a response is such a refusal. The caller can still read it. */
export async function isSignInRefusal(response: Response): Promise<boolean> {
  try {
    await readTradeData(response.clone());
    return false;
  } catch (error) {
    return needsSignIn(error);
  }
}
