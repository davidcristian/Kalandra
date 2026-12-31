/** Why main returned no saved config at `GET /config` although config.json exists. */
export type ConfigProblem =
  | { reason: "unreadable"; file: string; message: string }
  | { reason: "no-config"; file: string; backup: string };

/** The settings that a page saves. */
export interface SavedConfig {
  contents: string;
  /** Set by a page that got no config.json, since main could not read it. Its settings are not the user's. */
  isFileUnread?: true;
}
