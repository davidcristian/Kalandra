/** A file of the page's data folder that the server did not return. */
export class DataLoadError extends Error {
  constructor(
    readonly file: string,
    readonly status: number,
  ) {
    super(`Cannot load data/${file} (status ${status})`);
    this.name = "DataLoadError";
  }
}

/** Fetches a file of the page's data folder, and throws a DataLoadError when the server does not return it. */
export async function fetchData(
  file: string,
  init?: RequestInit,
): Promise<Response> {
  const url = `${import.meta.env.BASE_URL}data/${file}`;
  // eslint-disable-next-line no-restricted-globals -- main sends the files of the page without the key of the run
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new DataLoadError(file, response.status);
  }
  return response;
}
