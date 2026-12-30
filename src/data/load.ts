// Fetches what the site was built with: game data, one file per item class, and the price snapshot.
// Each file is asked for once. Nothing here talks to any other site.

import { poolFileName, type DataIndex, type OtherModsFile, type PoolFile } from "../engine/types.ts";
import type { PriceSnapshot } from "../prices/types.ts";

export const LEAGUE = "Covens";
export const PATCH = "3.30";

const cache = new Map<string, Promise<unknown>>();

async function read(path: string): Promise<unknown> {
  const reply = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!reply.ok) throw new Error(`${path} did not load (${reply.status}). Reload the page to try again.`);
  const bytes = new Uint8Array(await reply.arrayBuffer());
  // Some servers unpack .gz on the way out, and some hand it over as it is.
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const body = packed ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")) : bytes;
  return new Response(body).json();
}

function once<T>(path: string): Promise<T> {
  let file = cache.get(path);
  if (!file) {
    file = read(path);
    // A failed load is not kept, so the next try asks again.
    file.catch(() => cache.delete(path));
    cache.set(path, file);
  }
  return file as Promise<T>;
}

export const loadIndex = (): Promise<DataIndex> => once("data/index.json");
export const loadPoolFile = (itemClass: string): Promise<PoolFile> => once(`data/${poolFileName(itemClass)}`);
export const loadOtherMods = async (): Promise<OtherModsFile> => once(`data/${(await loadIndex()).other_mods.file}`);
export const loadPrices = (): Promise<PriceSnapshot> => once(`prices/${LEAGUE}.json`);

/** DD/MM/YYYY, on this computer's clock. */
export const dateOf = (iso: string): string => new Date(iso).toLocaleDateString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric" });
