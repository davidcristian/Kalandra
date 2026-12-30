/** Main refused the page's first request, because this browser does not have the key of the run. */
export class NoAccessError extends Error {
  override name = "NoAccessError";

  constructor() {
    super("main answered 403");
  }
}
