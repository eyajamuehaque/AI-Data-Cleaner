import type { FieldCategory } from "@/types/metadata";

/**
 * EXIF/TIFF tag dictionary used for labels and category assignment.
 * Category decides which "Advanced clean" toggle a tag belongs to.
 */
export type ExifTagCategory = Exclude<FieldCategory, "provenance" | "location"> | "gps";

interface TagDef {
  label: string;
  category: ExifTagCategory;
}

export const TAG_EXIF_IFD = 0x8769;
export const TAG_GPS_IFD = 0x8825;
export const TAG_INTEROP_IFD = 0xa005;
export const TAG_ORIENTATION = 0x0112;
export const TAG_MAKERNOTE = 0x927c;
export const TAG_XMP = 0x02bc;
export const TAG_IPTC = 0x83bb;
export const TAG_PHOTOSHOP = 0x8649;
export const TAG_ICC = 0x8773;

/** Tags that describe the raw image structure of a TIFF file (never metadata). */
export const TIFF_STRUCTURE_TAGS = new Set<number>([
  0x00fe, 0x00ff, 0x0100, 0x0101, 0x0102, 0x0103, 0x0106, 0x0107, 0x0108, 0x0109, 0x010a, 0x0111, 0x0115,
  0x0116, 0x0117, 0x0118, 0x0119, 0x011c, 0x0122, 0x0123, 0x0124, 0x0125, 0x0140, 0x0142, 0x0143, 0x0144,
  0x0145, 0x0152, 0x0153, 0x0154, 0x0155, 0x0156, 0x0157, 0x0158, 0x015b, 0x0200, 0x0201, 0x0202, 0x0211,
  0x0212, 0x0214, 0x013d, 0x013e, 0x013f, 0x0150, 0x0151,
]);

export const EXIF_TAGS: Record<number, TagDef> = {
  // --- Personal / creator ---
  0x010d: { label: "Document Name", category: "personal" },
  0x010e: { label: "Image Description", category: "personal" },
  0x013b: { label: "Artist", category: "personal" },
  0x8298: { label: "Copyright", category: "personal" },
  0x9286: { label: "User Comment", category: "personal" },
  0x9c9b: { label: "Windows Title", category: "personal" },
  0x9c9c: { label: "Windows Comment", category: "personal" },
  0x9c9d: { label: "Windows Author", category: "personal" },
  0x9c9e: { label: "Windows Keywords", category: "personal" },
  0x9c9f: { label: "Windows Subject", category: "personal" },
  0xa420: { label: "Image Unique ID", category: "personal" },
  0xa430: { label: "Camera Owner Name", category: "personal" },
  0x4746: { label: "Rating", category: "personal" },
  0x4749: { label: "Rating Percent", category: "personal" },

  // --- Camera & capture settings ---
  0x010f: { label: "Camera Make", category: "camera" },
  0x0110: { label: "Camera Model", category: "camera" },
  0xa431: { label: "Body Serial Number", category: "camera" },
  0xa432: { label: "Lens Specification", category: "camera" },
  0xa433: { label: "Lens Make", category: "camera" },
  0xa434: { label: "Lens Model", category: "camera" },
  0xa435: { label: "Lens Serial Number", category: "camera" },
  0x829a: { label: "Exposure Time", category: "camera" },
  0x829d: { label: "F-Number", category: "camera" },
  0x8822: { label: "Exposure Program", category: "camera" },
  0x8824: { label: "Spectral Sensitivity", category: "camera" },
  0x8827: { label: "ISO", category: "camera" },
  0x8830: { label: "Sensitivity Type", category: "camera" },
  0x8832: { label: "Recommended Exposure Index", category: "camera" },
  0x9201: { label: "Shutter Speed Value", category: "camera" },
  0x9202: { label: "Aperture Value", category: "camera" },
  0x9203: { label: "Brightness Value", category: "camera" },
  0x9204: { label: "Exposure Bias", category: "camera" },
  0x9205: { label: "Max Aperture", category: "camera" },
  0x9206: { label: "Subject Distance", category: "camera" },
  0x9207: { label: "Metering Mode", category: "camera" },
  0x9208: { label: "Light Source", category: "camera" },
  0x9209: { label: "Flash", category: "camera" },
  0x920a: { label: "Focal Length", category: "camera" },
  0x9214: { label: "Subject Area", category: "camera" },
  0x927c: { label: "Maker Note (proprietary)", category: "camera" },
  0xa20e: { label: "Focal Plane X Resolution", category: "camera" },
  0xa20f: { label: "Focal Plane Y Resolution", category: "camera" },
  0xa210: { label: "Focal Plane Resolution Unit", category: "camera" },
  0xa214: { label: "Subject Location", category: "camera" },
  0xa215: { label: "Exposure Index", category: "camera" },
  0xa217: { label: "Sensing Method", category: "camera" },
  0xa300: { label: "File Source", category: "camera" },
  0xa301: { label: "Scene Type", category: "camera" },
  0xa302: { label: "CFA Pattern", category: "camera" },
  0xa401: { label: "Custom Rendered", category: "camera" },
  0xa402: { label: "Exposure Mode", category: "camera" },
  0xa403: { label: "White Balance", category: "camera" },
  0xa404: { label: "Digital Zoom Ratio", category: "camera" },
  0xa405: { label: "Focal Length (35mm)", category: "camera" },
  0xa406: { label: "Scene Capture Type", category: "camera" },
  0xa407: { label: "Gain Control", category: "camera" },
  0xa408: { label: "Contrast", category: "camera" },
  0xa409: { label: "Saturation", category: "camera" },
  0xa40a: { label: "Sharpness", category: "camera" },
  0xa40b: { label: "Device Setting Description", category: "camera" },
  0xa40c: { label: "Subject Distance Range", category: "camera" },
  0xa460: { label: "Composite Image", category: "camera" },
  0x8831: { label: "Standard Output Sensitivity", category: "camera" },

  // --- Software ---
  0x000b: { label: "Processing Software", category: "software" },
  0x0131: { label: "Software", category: "software" },
  0x013c: { label: "Host Computer", category: "software" },

  // --- Date & time ---
  0x0132: { label: "Modify Date", category: "creation" },
  0x9003: { label: "Date Taken", category: "creation" },
  0x9004: { label: "Date Digitized", category: "creation" },
  0x9010: { label: "Time Zone Offset", category: "creation" },
  0x9011: { label: "Time Zone Offset (Original)", category: "creation" },
  0x9012: { label: "Time Zone Offset (Digitized)", category: "creation" },
  0x9290: { label: "Sub-second Time", category: "creation" },
  0x9291: { label: "Sub-second Time (Original)", category: "creation" },
  0x9292: { label: "Sub-second Time (Digitized)", category: "creation" },

  // --- Technical (kept unless "other EXIF" removal is enabled) ---
  0x0112: { label: "Orientation", category: "technical" },
  0x011a: { label: "X Resolution", category: "technical" },
  0x011b: { label: "Y Resolution", category: "technical" },
  0x0128: { label: "Resolution Unit", category: "technical" },
  0x0213: { label: "YCbCr Positioning", category: "technical" },
  0x9000: { label: "EXIF Version", category: "technical" },
  0x9101: { label: "Components Configuration", category: "technical" },
  0x9102: { label: "Compressed Bits Per Pixel", category: "technical" },
  0xa000: { label: "FlashPix Version", category: "technical" },
  0xa001: { label: "Color Space", category: "technical" },
  0xa002: { label: "Pixel Width", category: "technical" },
  0xa003: { label: "Pixel Height", category: "technical" },
  0xa500: { label: "Gamma", category: "technical" },
  0x0001: { label: "Interoperability Index", category: "technical" },
  0x0002: { label: "Interoperability Version", category: "technical" },
};

export const GPS_TAGS: Record<number, string> = {
  0x0000: "GPS Version",
  0x0001: "Latitude Ref",
  0x0002: "Latitude",
  0x0003: "Longitude Ref",
  0x0004: "Longitude",
  0x0005: "Altitude Ref",
  0x0006: "Altitude",
  0x0007: "GPS Time (UTC)",
  0x0008: "Satellites",
  0x0009: "GPS Status",
  0x000a: "Measure Mode",
  0x000b: "Dilution of Precision",
  0x000c: "Speed Ref",
  0x000d: "Speed",
  0x000e: "Track Ref",
  0x000f: "Track",
  0x0010: "Image Direction Ref",
  0x0011: "Image Direction",
  0x0012: "Map Datum",
  0x0013: "Destination Latitude Ref",
  0x0014: "Destination Latitude",
  0x0015: "Destination Longitude Ref",
  0x0016: "Destination Longitude",
  0x0017: "Destination Bearing Ref",
  0x0018: "Destination Bearing",
  0x0019: "Destination Distance Ref",
  0x001a: "Destination Distance",
  0x001b: "Processing Method",
  0x001c: "Area Information",
  0x001d: "GPS Date",
  0x001e: "Differential",
  0x001f: "Horizontal Positioning Error",
};

export function exifTagInfo(tag: number): TagDef {
  return EXIF_TAGS[tag] ?? { label: `Tag 0x${tag.toString(16).padStart(4, "0").toUpperCase()}`, category: "technical" };
}
