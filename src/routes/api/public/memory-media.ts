import { createFileRoute } from "@tanstack/react-router";

// Serves a single approved media file through our own server so that no
// Google credentials, tokens or folder ids ever reach the browser.
// The database decides what is allowed: only files whose event is published,
// whose own "published" switch is on, and — for downloads — whose "allow
// download" switch is on, can be served.
export const Route = createFileRoute("/api/public/memory-media")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        const wantsDownload = url.searchParams.get("dl") === "1";
        // Grid previews ask for a small version so the gallery loads fast.
        const wantsThumb = url.searchParams.get("thumb") === "1" && !wantsDownload;
        if (!id) return new Response("Not found", { status: 404 });

        // Looked up on the server so the public database key never needs to read Drive file ids.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: media } = await db
          .from("media_items")
          .select("id, name, drive_file_id, full_url, mime_type, source, download_enabled, event_id")
          .eq("id", id)
          .eq("published", true)
          .neq("source", "sample")
          .maybeSingle();

        if (!media) return new Response("Not found", { status: 404 });
        const { data: event } = await db
          .from("events")
          .select("published")
          .eq("id", media.event_id)
          .maybeSingle();
        if (!event?.published) return new Response("Not found", { status: 404 });
        if (wantsDownload && !media.download_enabled) {
          return new Response("Not found", { status: 404 });
        }

        // Placeholder sample media lives on a public URL already.
        if (media.source !== "drive" && media.full_url) {
          // Files uploaded in the admin: ask storage to send them as a download when wanted.
          if (wantsDownload && media.source === "upload") {
            const sep = media.full_url.includes("?") ? "&" : "?";
            return Response.redirect(`${media.full_url}${sep}download=${encodeURIComponent(media.name ?? "receipt")}`, 302);
          }
          return Response.redirect(media.full_url, 302);
        }

        const { isDriveConfigured, fetchDriveFile, fetchDriveThumbnail } = await import("@/lib/gallery/drive.server");
        if (!isDriveConfigured()) return new Response("Unavailable", { status: 503 });

        if (wantsThumb && !String(media.mime_type ?? "").startsWith("video/")) {
          const thumb = await fetchDriveThumbnail(media.drive_file_id, 800);
          if (thumb) {
            return new Response(thumb.body, {
              status: 200,
              headers: {
                "content-type": thumb.headers.get("content-type") ?? "image/jpeg",
                "cache-control": "public, max-age=300, stale-while-revalidate=3600",
              },
            });
          }
          // No preview from Google: fall through and send the original.
        }

        const upstream = await fetchDriveFile(media.drive_file_id, request.headers.get("range"));
        if (!upstream.ok || !upstream.body) {
          console.error(`Media proxy failed [${upstream.status}]`);
          return new Response("Unavailable", { status: 502 });
        }

        const headers = new Headers({
          "content-type":
            upstream.headers.get("content-type") ?? media.mime_type ?? "image/jpeg",
          // Short cache: photos you unpublish stop being served within a few minutes.
          "cache-control": wantsDownload ? "private, no-store" : "public, max-age=300",
          "accept-ranges": upstream.headers.get("accept-ranges") ?? "bytes",
        });
        for (const name of ["content-length", "content-range"]) {
          const value = upstream.headers.get(name);
          if (value) headers.set(name, value);
        }
        if (wantsDownload) {
          const safeName = media.name.replace(/["\\]/g, "");
          headers.set("content-disposition", `attachment; filename="${safeName}"`);
        }

        return new Response(upstream.body, { status: upstream.status, headers });
      },
    },
  },
});
