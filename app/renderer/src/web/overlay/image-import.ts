import { ref } from "vue";
import { MAX_UPLOAD_BYTES } from "@ipc/uploads";
import type { ImageStripWidget } from "./widgets";

/**
 * Adds a picked file to an image strip once main stores it, and keeps whether the last file failed. `config` returns the
 * strip of the current settings, which each save of another page replaces.
 */
export function useImageImport(
  config: () => Pick<ImageStripWidget, "images">,
  importFile: (file: File) => Promise<string>,
) {
  const failed = ref(false);

  async function addImage(file: File) {
    failed.value = false;
    try {
      if (file.size > MAX_UPLOAD_BYTES) {
        throw new Error(`${file.name} is larger than 16 MB`);
      }
      const name = await importFile(file);
      const { images } = config();
      images.push({
        id: Math.max(0, ...images.map((_) => _.id)) + 1,
        url: name,
      });
    } catch (error) {
      failed.value = true;
      console.error("[image strip] Could not add the file:", error);
    }
  }

  return { failed, addImage };
}
