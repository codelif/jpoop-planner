import { gunzipSync } from "node:zlib";
import { decodeCbor } from "@/app/lib/cbor";
import { isTimetable } from "@/app/lib/timetable";

const SOURCE =
  process.env.TIMETABLE_URL ||
  "https://raw.githubusercontent.com/codelif/jiit-planner-cdn/main/planner.cbor.gz";

export const dynamic = "force-static";
export const revalidate = 300;

// throwing makes next keep serving the last good copy
export async function GET() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`timetable source answered ${res.status}`);
  const data = decodeCbor(gunzipSync(Buffer.from(await res.arrayBuffer())));
  if (!isTimetable(data)) throw new Error("timetable source sent bad data");
  return Response.json(data);
}
