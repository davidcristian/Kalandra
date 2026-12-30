/** A page sent a request that a route of the account does not take. The route answers it with a 400. */
export class BadRequest extends Error {
  override name = "BadRequest";
}
