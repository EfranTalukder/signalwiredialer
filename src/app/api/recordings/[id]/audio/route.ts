import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { recordings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { spaceHost, basicAuthHeader, lamlGet } from "@/lib/signalwire-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function withExtension(url: string) {
  return /\.(mp3|wav)$/i.test(url) ? url : `${url}.mp3`;
}

async function proxyAudio(url: string) {
  const res = await fetch(url, {
    headers: { Authorization: basicAuthHeader() },
  });
  if (!res.ok || !res.body) return null;
  return new NextResponse(res.body, {
    status: 200,
    headers: {
      "content-type": res.headers.get("content-type") ?? "audio/mpeg",
      "cache-control": "private, max-age=3600",
    },
  });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const [row] = await db
    .select()
    .from(recordings)
    .where(eq(recordings.id, id))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (row.url) {
    const proxied = await proxyAudio(withExtension(row.url));
    if (proxied) return proxied;
  }

  if (row.signalwireRecordingSid) {
    try {
      const res = await lamlGet(`/Recordings/${row.signalwireRecordingSid}.json`);
      if (res.ok) {
        const rec = (await res.json()) as { uri?: string };
        if (rec.uri) {
          const path = rec.uri.replace(/\.json$/, "");
          const proxied = await proxyAudio(`https://${spaceHost()}${path}.mp3`);
          if (proxied) return proxied;
        }
      }
    } catch (err) {
      console.error("recordings fetch failed", id, err);
    }
  }

  return NextResponse.json({ error: "no_url" }, { status: 404 });
}
