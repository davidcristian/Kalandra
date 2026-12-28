import type { TextReading } from "@ipc/text-reading";
import { CLIENT_STRINGS } from "@/assets/data";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { wideWindowBar } from "@/web/stash-prices/black-bar";
import { frameMapping, type Viewport } from "@/web/stash-prices/stash-grid";
import { findPanelRows, PANEL_AREA, type PanelRow } from "./panel-rows";
import { type RewardText, parseReward } from "./reward-names";
import {
  rewardTextBox,
  type TextBox,
  type TextImage,
  textOnlyImage,
} from "./reward-text-image";

// The window height, in pixels, that the frame is scaled to for finding the panel
const SEARCH_HEIGHT = 720;

/** A row of the open panel, in CSS pixels of the overlay, and the reward it names. */
export interface PanelReward {
  left: number;
  top: number;
  width: number;
  height: number;
  reward: RewardText;
}

/** Returns the part of a frame that can show the panel, with the window `height` pixels high or less. */
function readArea(frame: GameFrame, viewport: Viewport, height: number) {
  const { size } = frame;
  const mapping = frameMapping(size, viewport);
  const windowHeight = viewport.height * mapping.scale;
  const scale = Math.min(1, height / windowHeight);
  const pictureLeft = mapping.left + wideWindowBar(viewport) * mapping.scale;
  const pixels = frame.read({
    width: Math.min(
      size.width,
      Math.round(pictureLeft + PANEL_AREA.width * windowHeight),
    ),
    height: Math.min(
      size.height,
      Math.round(mapping.top + PANEL_AREA.height * windowHeight),
    ),
    scale,
  });
  // The title bar of a windowed game can be brighter than the panel's paper, by which the rows are found
  const titleLines = Math.round(mapping.top * scale);
  const image: PixelImage = {
    width: pixels.width,
    height: pixels.height - titleLines,
    data: pixels.data.subarray(titleLines * pixels.width * 4),
  };
  return {
    image,
    mapping: { ...mapping, top: mapping.top - titleLines / scale },
    windowHeight: windowHeight * scale,
    pictureLeft: Math.floor(pictureLeft * scale),
  };
}

function lineText(
  lines: ReadonlyArray<{ text: string; top: number; bottom: number }>,
  box: TextBox,
  offset: number,
): string {
  return lines
    .filter(({ top, bottom }) => {
      const middle = (top + bottom) / 2 + offset;
      return middle >= box.top && middle <= box.top + box.height;
    })
    .map((line) => line.text)
    .join(" ");
}

/** Returns the rewards of the Runeshape Combinations panel in a frame, from the top, and none when it does not show the panel. */
export async function readRewards(
  frame: GameFrame,
  viewport: Viewport,
  readText: (image: TextImage) => Promise<TextReading>,
): Promise<PanelReward[]> {
  const small = readArea(frame, viewport, SEARCH_HEIGHT);
  const rows = findPanelRows(
    small.image,
    small.windowHeight,
    small.pictureLeft,
  );
  if (rows.length === 0) return [];
  const { image, mapping, windowHeight } = readArea(frame, viewport, Infinity);
  const grow = windowHeight / small.windowHeight;
  const texts = rows.flatMap((found) => {
    const row: PanelRow = {
      ...found,
      left: Math.round(found.left * grow),
      top: Math.round(found.top * grow),
      width: Math.round(found.width * grow),
      height: Math.round(found.height * grow),
    };
    const box = rewardTextBox(image, row, windowHeight);
    return box ? [{ row, box }] : [];
  });
  if (texts.length === 0) return [];
  const { image: textImage, top } = textOnlyImage(
    image,
    texts.map(({ box }) => box),
  );
  const result = await readText(textImage);
  if ("error" in result) throw new Error(result.error);
  return texts.map(({ row, box }) => ({
    left: (row.left - mapping.left) / mapping.scale,
    top: (row.top - mapping.top) / mapping.scale,
    width: row.width / mapping.scale,
    height: row.height / mapping.scale,
    reward: parseReward(
      lineText(result.lines, box, top),
      CLIENT_STRINGS.EXPEDITION_REWARD,
    ),
  }));
}
