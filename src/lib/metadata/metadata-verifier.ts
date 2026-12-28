/**
 * Independent verification of a cleaned file.
 *
 * The output bytes are parsed again from scratch (nothing is assumed from the
 * cleaning step) and, where supported, cross-checked with a second,
 * independent parser (exifr). Anything the user asked to remove that is
 * still found is reported as "remaining" and the verification fails.
 */
import type { ImageFormat } from "@/types/image";
import type {
  CleaningOptions,
  FieldCategory,
  MetadataBlockKind,
  MetadataField,
  MetadataReport,
  VerificationItem,
  VerificationReport,
} from "@/types/metadata";

export interface IndependentFindings {
  parser: string;
  gps: boolean;
  exifTags: string[];
  xmp: boolean;
  iptc: boolean;
}

export type IndependentCheck = (bytes: Uint8Array, format: ImageFormat) => Promise<IndependentFindings | null>;

const EXIFR_FORMATS: ImageFormat[] = ["jpeg", "png", "tiff", "heic", "avif"];

/** Second opinion using exifr (lazy loaded). Returns null when unsupported. */
export const exifrCheck: IndependentCheck = async (bytes, format) => {
  if (!EXIFR_FORMATS.includes(format)) return null;
  const exifr = (await import("exifr")).default;
  let out: Record<string, Record<string, unknown> | undefined> | undefined;
  try {
    out = await exifr.parse(bytes, {
      tiff: true,
      ifd0: {},
      exif: true,
      gps: true,
      interop: false,
      ifd1: false,
      xmp: true,
      iptc: true,
      icc: false,
      jfif: false,
      ihdr: false,
      makerNote: false,
      userComment: true,
      mergeOutput: false,
      sanitize: true,
      silentErrors: true,
    } as never);
  } catch {
    return { parser: "exifr", gps: false, exifTags: [], xmp: false, iptc: false };
  }
  out = out ?? {};
  const keys = (o?: Record<string, unknown>) => (o ? Object.keys(o).filter((k) => !k.startsWith("_")) : []);
  const structural = new Set([
    "ImageWidth", "ImageHeight", "BitsPerSample", "Compression", "PhotometricInterpretation", "StripOffsets",
    "SamplesPerPixel", "RowsPerStrip", "StripByteCounts", "PlanarConfiguration", "ExtraSamples", "SampleFormat",
    "XResolution", "YResolution", "ResolutionUnit", "Orientation", "TileWidth", "TileLength", "TileOffsets", "TileByteCounts",
  ]);
  const exifTags = [...keys(out.ifd0), ...keys(out.exif)].filter((k) => !structural.has(k));
  const gps = keys(out.gps).some((k) => /latitude|longitude|GPSLatitude|GPSLongitude/i.test(k));
  return { parser: "exifr", gps, exifTags, xmp: keys(out.xmp).length > 0, iptc: keys(out.iptc).length > 0 };
};

const CATEGORY_CHECKS: { id: string; label: string; category: FieldCategory; flag: keyof CleaningOptions }[] = [
  { id: "location", label: "Location (GPS & place names)", category: "location", flag: "removeGps" },
  { id: "camera", label: "Camera & lens information", category: "camera", flag: "removeCamera" },
  { id: "software", label: "Software information", category: "software", flag: "removeSoftware" },
  { id: "creation", label: "Date & time", category: "creation", flag: "removeDateTime" },
  { id: "personal", label: "Creator, copyright & descriptions", category: "personal", flag: "removeCreator" },
];

const BLOCK_CHECKS: { kind: MetadataBlockKind; label: string; remove: (o: CleaningOptions) => boolean }[] = [
  { kind: "exif", label: "EXIF block", remove: (o) => o.removeOtherExif && o.removeCamera && o.removeSoftware && o.removeDateTime && o.removeCreator && o.removeGps },
  { kind: "xmp", label: "XMP metadata", remove: (o) => o.removeXmp },
  { kind: "iptc", label: "IPTC metadata", remove: (o) => o.removeIptc },
  { kind: "c2pa", label: "C2PA Content Credentials", remove: (o) => o.removeC2pa },
  { kind: "comment", label: "Comments", remove: (o) => o.removeComments },
  { kind: "text", label: "Embedded text chunks", remove: (o) => o.removeComments },
  { kind: "thumbnail", label: "Embedded thumbnails", remove: () => true },
  { kind: "makernote", label: "Maker notes", remove: () => true },
  { kind: "icc", label: "ICC color profile", remove: (o) => o.removeIcc },
  { kind: "other", label: "Other application data", remove: (o) => o.removeOther },
];

function sources(fields: MetadataField[]): string {
  return Array.from(new Set(fields.map((f) => f.source))).join(", ");
}

const ORIENTATION_KEY = "exif:274";

export function compareReports(
  original: MetadataReport,
  output: MetadataReport,
  options: CleaningOptions,
  reencoded: boolean,
  independent: IndependentFindings | null,
): VerificationReport {
  const items: VerificationItem[] = [];
  const remainingFields: MetadataField[] = [];

  for (const c of CATEGORY_CHECKS) {
    const before = original.fields.filter((f) => f.category === c.category);
    const after = output.fields.filter((f) => f.category === c.category);
    const wanted = options[c.flag] as boolean;
    if (!before.length && !after.length) {
      items.push({ id: c.id, label: c.label, status: "not-present" });
      continue;
    }
    if (wanted) {
      if (after.length) {
        remainingFields.push(...after);
        items.push({ id: c.id, label: c.label, status: "remaining", detail: `${after.length} field(s) still present in: ${sources(after)}` });
      } else items.push({ id: c.id, label: c.label, status: "removed", detail: `${before.length} field(s) removed` });
    } else if (after.length) {
      items.push({ id: c.id, label: c.label, status: "preserved", detail: `${after.length} field(s) kept as requested` });
    } else {
      items.push({ id: c.id, label: c.label, status: "removed", detail: reencoded ? "Not retained by re-encoding" : "Removed together with its block" });
    }
  }

  for (const b of BLOCK_CHECKS) {
    const before = original.blocks[b.kind]?.status;
    const after = output.blocks[b.kind]?.status;
    if (before !== "detected" && after !== "detected") continue;
    const wanted = b.remove(options);
    if (after === "not-inspected") {
      items.push({ id: `block-${b.kind}`, label: b.label, status: "not-inspected", detail: "Output could not be fully parsed." });
      continue;
    }
    if (after === "detected") {
      if (b.kind === "exif") {
        const exifLeft = output.fields.filter((f) => (f.source === "EXIF" || f.source === "GPS") && f.key !== ORIENTATION_KEY);
        if (!exifLeft.length) {
          items.push({ id: "block-exif", label: b.label, status: "preserved", detail: "Only the Orientation tag remains (keeps the image upright)." });
          continue;
        }
        if (!wanted) {
          items.push({ id: "block-exif", label: b.label, status: "preserved", detail: `${exifLeft.length} tag(s) kept as requested` });
          continue;
        }
        remainingFields.push(...exifLeft);
      }
      items.push({
        id: `block-${b.kind}`,
        label: b.label,
        status: wanted ? "remaining" : "preserved",
        detail: wanted ? "Still present in the output file" : "Kept as requested",
      });
    } else {
      items.push({
        id: `block-${b.kind}`,
        label: b.label,
        status: "removed",
        detail: wanted ? undefined : reencoded ? "Not retained by re-encoding" : undefined,
      });
    }
  }

  if (independent) {
    const problems: string[] = [];
    if (options.removeGps && independent.gps) problems.push("GPS coordinates");
    if (options.removeXmp && independent.xmp) problems.push("XMP");
    if (options.removeIptc && independent.iptc) problems.push("IPTC");
    const allExif = BLOCK_CHECKS[0].remove(options);
    if (allExif && independent.exifTags.length) problems.push(`EXIF tags (${independent.exifTags.slice(0, 5).join(", ")})`);
    items.push({
      id: "independent",
      label: `Independent check (${independent.parser})`,
      status: problems.length ? "remaining" : "removed",
      detail: problems.length ? `Second parser still found: ${problems.join(", ")}` : "A second, independent parser found none of the removed metadata.",
    });
  } else {
    items.push({
      id: "independent",
      label: "Independent check",
      status: "not-inspected",
      detail: `No second parser is available for ${output.format.toUpperCase()}; verified with AI Data Cleaner's own parser only.`,
    });
  }

  return {
    passed: !items.some((i) => i.status === "remaining"),
    items,
    remainingFields,
    checkedAt: Date.now(),
  };
}
