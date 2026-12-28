import { Camera, CircleSlash, Clock, Cpu, FileQuestion, Fingerprint, HelpCircle, MapPin, Settings2, User } from "lucide-react";
import type { BlockStatus, FieldCategory, MetadataBlockKind, VerificationStatus } from "@/types/metadata";
import { Badge } from "../ui/Card";

export const CATEGORY_META: Record<FieldCategory, { label: string; icon: typeof MapPin; sensitive: boolean; description: string }> = {
  location: { label: "Location Information", icon: MapPin, sensitive: true, description: "GPS coordinates and place names — can reveal where a photo was taken." },
  personal: { label: "Personal Information", icon: User, sensitive: true, description: "Names, copyright, descriptions, comments and embedded thumbnails." },
  camera: { label: "Camera Information", icon: Camera, sensitive: true, description: "Device make, model, serial numbers, lens and exposure settings." },
  software: { label: "Software Information", icon: Cpu, sensitive: false, description: "Applications and tools that created or edited the file." },
  creation: { label: "Creation Information", icon: Clock, sensitive: true, description: "Dates and times the image was captured or modified." },
  provenance: { label: "Provenance Information", icon: Fingerprint, sensitive: false, description: "Content Credentials, document IDs and generation data." },
  technical: { label: "Technical Information", icon: Settings2, sensitive: false, description: "Orientation, resolution, color profile and similar details." },
};

export const CATEGORY_ORDER: FieldCategory[] = ["location", "personal", "camera", "creation", "software", "provenance", "technical"];

export const BLOCK_LABELS: Record<MetadataBlockKind, string> = {
  exif: "EXIF Information",
  gps: "GPS Information",
  xmp: "XMP Information",
  iptc: "IPTC Information",
  c2pa: "C2PA Credentials",
  icc: "ICC Color Profile",
  comment: "Comments",
  text: "Text Chunks",
  thumbnail: "Embedded Thumbnail",
  makernote: "Maker Notes",
  other: "Other Embedded Data",
};

export const BLOCK_ORDER: MetadataBlockKind[] = ["exif", "gps", "xmp", "iptc", "c2pa", "icc", "comment", "text", "thumbnail", "makernote", "other"];

export function BlockStatusBadge({ status, kind }: { status: BlockStatus; kind?: MetadataBlockKind }) {
  if (status === "detected") {
    const tone = kind === "icc" ? "info" : kind === "gps" ? "danger" : "warning";
    return <Badge tone={tone}>{kind === "c2pa" ? "Detected" : "Found"}</Badge>;
  }
  if (status === "not-found") return <Badge tone="neutral">Not found</Badge>;
  if (status === "not-supported")
    return (
      <Badge tone="neutral" className="opacity-70">
        <CircleSlash className="h-3 w-3" aria-hidden />
        Not supported
      </Badge>
    );
  return (
    <Badge tone="neutral">
      <HelpCircle className="h-3 w-3" aria-hidden />
      Not inspected
    </Badge>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  switch (status) {
    case "removed":
      return <Badge tone="success">Removed</Badge>;
    case "preserved":
      return <Badge tone="info">Preserved</Badge>;
    case "remaining":
      return <Badge tone="danger">Still present</Badge>;
    case "not-present":
      return <Badge tone="neutral">Not present</Badge>;
    default:
      return (
        <Badge tone="neutral">
          <FileQuestion className="h-3 w-3" aria-hidden />
          Not inspected
        </Badge>
      );
  }
}
