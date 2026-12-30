/**
 * What a page of another site gets without a question, such as the trade site in the built-in browser: copying text, and
 * its own cookies inside a frame, which the sign-in pages use. Electron grants every permission that no handler denies.
 */
const OTHER_SITE_PERMISSIONS = new Set([
  "clipboard-sanitized-write",
  "storage-access",
  "top-level-storage-access",
]);

/** The part of Electron's `WebContents` that the check reads. */
interface Page {
  getType: () => string;
}

type RequestHandler = (
  page: Page | null,
  permission: string,
  answer: (isGranted: boolean) => void,
  details: { requestingUrl?: string },
) => void;

type CheckHandler = (
  page: Page | null,
  permission: string,
  requestingOrigin: string,
) => boolean;

/** The part of Electron's `Session` that takes the two handlers. */
export interface PermissionSession {
  setPermissionRequestHandler: (handler: RequestHandler) => void;
  setPermissionCheckHandler: (handler: CheckHandler) => void;
}

function originOf(address: string | undefined): string | null {
  return (address && URL.parse(address)?.origin) || null;
}

/**
 * Returns whether a page gets a permission. Kalandra's own page in one of its windows gets each one, which it needs to
 * capture the game window. Every other page, also one in a `<webview>`, gets only those of `OTHER_SITE_PERMISSIONS`.
 */
export function isPermitted(
  ownOrigins: ReadonlySet<string>,
  page: Page | null,
  address: string | undefined,
  permission: string,
): boolean {
  const origin = originOf(address);
  const isOwnPage =
    page !== null &&
    page.getType() !== "webview" &&
    origin !== null &&
    ownOrigins.has(origin);
  return isOwnPage || OTHER_SITE_PERMISSIONS.has(permission);
}

/** Handles every permission request and check of the session. `ownPages` are the addresses of Kalandra's own page. */
export function limitPermissions(
  session: PermissionSession,
  ownPages: string[],
): void {
  const ownOrigins = new Set(
    ownPages.map(originOf).filter((origin) => origin !== null),
  );
  session.setPermissionRequestHandler((page, permission, answer, details) => {
    answer(isPermitted(ownOrigins, page, details.requestingUrl, permission));
  });
  session.setPermissionCheckHandler((page, permission, requestingOrigin) =>
    isPermitted(ownOrigins, page, requestingOrigin, permission),
  );
}
