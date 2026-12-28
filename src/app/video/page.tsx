import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PageHeader, Prose } from "@/components/layout/PageHeader";
import { VideoWorkspace } from "@/components/video/VideoWorkspace";

export const metadata: Metadata = pageMetadata({
  title: "Free Video Metadata Remover: MP4, MOV & WebM | AI Data Cleaner",
  description: "Remove GPS location, dates, camera details and AI metadata from MP4, MOV, WebM and MKV videos in your browser. No upload, no quality loss.",
  path: "/video",
});

export default function VideoPage() {
  return (
    <>
      <PageHeader eyebrow="Video cleaner" title="Remove hidden data from your videos">
        Strip GPS location, recording dates, camera details and editing software from your videos, directly on your device and with no quality loss.
      </PageHeader>
      <ErrorBoundary>
        <VideoWorkspace />
      </ErrorBoundary>
      <Prose>
        <h2>What gets removed</h2>
        <ul>
          <li>GPS location, recording dates, camera or phone make and model, and software names</li>
          <li>Titles, artists, comments, cover pictures, attachments and embedded thumbnails</li>
          <li>XMP metadata and C2PA Content Credentials</li>
          <li>Data tracks recorded next to the video in MP4 and MOV files, such as GPS and sensor data from action cameras</li>
        </ul>
        <h2>Why the file size stays the same</h2>
        <p>
          The video is not re-encoded. Each metadata block is overwritten with empty padding of the same size, so the picture and sound stay exactly as they
          were. The cleaned file is then read again from scratch to check that the metadata is gone.
        </p>
        <h2>What it does not do</h2>
        <ul>
          <li>It does not inspect data hidden inside the compressed picture or sound. Encoders often leave their name there, and some camcorders store dates or GPS there.</li>
          <li>It does not remove invisible watermarks or change AI-detection results.</li>
          <li>Subtitles and data tracks can’t be removed from WebM, MKV or fragmented MP4 files. You are told when a video has them.</li>
          <li>It does not change what can be seen or heard in the video.</li>
        </ul>
      </Prose>
    </>
  );
}
