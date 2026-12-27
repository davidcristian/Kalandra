import { promises as fs } from "fs";
import path from "path";
import { app } from "electron";

/** Returns the file in which Steam, in its default folder, lists its library folders on a platform. */
export function steamLibraryFile(platform: NodeJS.Platform): string | null {
  if (platform === "win32") {
    return "C:\\Program Files (x86)\\Steam\\steamapps\\libraryfolders.vdf";
  }
  if (platform === "linux") {
    return path.join(
      app.getPath("home"),
      ".local/share/Steam/steamapps/libraryfolders.vdf",
    );
  }
  return null;
}

/** Returns the path of the game's Client.txt in each of Steam's library folders, and none when Steam lists none. */
export async function steamLogFiles(
  libraryFile: string | null,
): Promise<string[]> {
  if (libraryFile === null) return [];
  let text: string;
  try {
    text = await fs.readFile(libraryFile, "utf8");
  } catch {
    return []; // Without Steam there is no file, and the watcher logs that it found no log
  }
  // Each library has a line such as "path" "E:\\Games\\Steam", with its backslashes doubled
  return [...text.matchAll(/^\s*"path"\s+"([^"\r\n]+)"/gm)].map(([, library]) =>
    path.join(
      library.replaceAll("\\\\", "\\"),
      "steamapps/common/Path of Exile 2/logs/Client.txt",
    ),
  );
}
