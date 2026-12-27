/** The route that finds (GET) and imports (POST) the settings of Exiled Exchange 2. */
export const IMPORT_ROUTE = "/config/import";

/** The body of `GET /config/import`: whether Exiled Exchange 2 has a settings file on this computer. */
export interface ImportSource {
  found: boolean;
}

/** The body of `POST /config/import`: the text of that settings file, a JSON object. */
export interface ImportedSettings {
  contents: string;
}
