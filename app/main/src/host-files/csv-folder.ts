import path from "path";
import { app } from "electron";

/** Returns the folder that `FileWriter` writes to when the user sets none. */
export function defaultCsvFolder(): string {
  // The folder holds more than CSV files, but keeps its name so existing output stays in it
  return path.join(app.getPath("userData"), "apt-data", "csv-data");
}
