export interface FaqItem {
  q: string;
  a: string[];
}

export const FAQ: FaqItem[] = [
  {
    q: "What is image metadata?",
    a: [
      "Metadata is information stored inside an image file alongside the picture itself. It can include the camera or phone model, the date and time a photo was taken, GPS coordinates, the software used to edit it, the author's name, copyright notes, keywords, color profiles and more.",
      "You usually can't see it when viewing the image, but anyone who receives the file can read it with free tools.",
    ],
  },
  {
    q: "Why should metadata be removed?",
    a: [
      "Photos taken on phones often contain the exact GPS location where they were taken — which can reveal a home address, workplace or daily routine. Metadata can also expose device serial numbers, names, editing history, and embedded thumbnails that sometimes show the un-cropped original.",
      "Removing it before sharing images publicly reduces what you unintentionally reveal.",
    ],
  },
  {
    q: "What is EXIF?",
    a: [
      "EXIF (Exchangeable Image File Format) is the most common metadata standard for photos. Cameras and phones write it automatically: make and model, lens, exposure settings, date and time, orientation, GPS position and sometimes a small preview thumbnail.",
    ],
  },
  {
    q: "What is XMP?",
    a: [
      "XMP (Extensible Metadata Platform) is an XML-based metadata format created by Adobe. Editing apps use it to store creator names, titles, descriptions, keywords, editing history, ratings and — increasingly — statements about how an image was created, including whether it was AI-generated. It often duplicates information that is also in EXIF or IPTC.",
    ],
  },
  {
    q: "What are C2PA Content Credentials?",
    a: [
      "C2PA Content Credentials are cryptographically signed provenance records embedded in a file. They describe who or what created an image and how it was edited, and some AI image generators add them to mark their output.",
      "AI Data Cleaner can detect C2PA manifests stored in common locations (JPEG APP11, PNG caBX chunks, WebP chunks, HEIF/AVIF boxes) and remove them in Standard Clean. It does not validate signatures.",
    ],
  },
  {
    q: "Does removing metadata guarantee an image will not be labeled AI-generated?",
    a: [
      "No. Metadata removal only removes information stored in the file's metadata. Many AI images also carry invisible watermarks embedded in the pixels themselves (for example SynthID), and AI-detection tools analyse the pixels directly. Neither is affected by removing metadata.",
      "AI Data Cleaner does not claim to remove watermarks or to change how any detector classifies an image. When it finds explicit AI-generation statements in metadata it shows them to you, clearly labelled as metadata.",
    ],
  },
  {
    q: "Are images uploaded to AI Data Cleaner?",
    a: [
      "No. Your images are processed directly in your browser using JavaScript, Web Workers and the Canvas API. AI Data Cleaner does not upload your images to its servers — there is no upload endpoint at all.",
      "The site's Content-Security-Policy also prevents the page from sending data to any other website. You can verify this yourself in your browser's developer tools (Network tab), or load the page, wait a few seconds and then disconnect from the internet: cleaning still works. (HEIC and TIFF files need their decoder loaded once first, so open one before disconnecting.)",
    ],
  },
  {
    q: "Does AI Data Cleaner work on mobile?",
    a: [
      "Yes. It works in modern browsers on Android (Chrome, Firefox, Samsung Internet) and iPhone/iPad (Safari, Chrome). You can pick photos from your gallery or files. On iOS, use the Share button and choose “Save Image” to put cleaned photos back into your library, or Download to save them to Files.",
      "Very large images (over roughly 16 megapixels) may exceed the canvas limits of some iPhones when converting formats; lossless cleaning of JPEG, PNG, WebP and GIF does not use the canvas and is unaffected.",
    ],
  },
  {
    q: "Which formats are supported?",
    a: [
      "Input: JPEG, PNG (including APNG), WebP (including animated), GIF (including animated), BMP, TIFF, AVIF, HEIC/HEIF and SVG. AVIF decoding depends on your browser.",
      "JPEG, PNG, WebP and GIF are cleaned losslessly — only metadata is removed, the image data is untouched. HEIC is converted to PNG or JPEG (browsers cannot write HEIC). TIFF and AVIF are re-encoded into a fresh file. SVG is cleaned as text.",
      "Export: original format, PNG, JPEG, WebP (where the browser supports it), AVIF (where supported), TIFF, BMP and PDF.",
    ],
  },
  {
    q: "Can I remove metadata from videos?",
    a: [
      "Yes. The Video Cleaner page supports MP4, MOV, M4V, 3GP, WebM and MKV files up to 4 GB. It removes GPS location, dates, camera and software details, titles, XMP and Content Credentials without re-encoding, so there is no quality loss. Videos are processed on your device, just like images.",
      "It does not inspect data hidden inside the compressed picture or sound, and subtitles or data tracks in WebM, MKV and fragmented MP4 files are kept. The page tells you when a video has them.",
    ],
  },
  {
    q: "Can I clean multiple images?",
    a: ["Yes. Add as many images as you like (up to 200 per session). They are processed in parallel with a limit suited to your device, and one failing file never stops the rest. You can download everything in a single ZIP file that also contains a processing report."],
  },
  {
    q: "Can I convert images to PDF?",
    a: ["Yes. Choose PDF in the export panel to place cleaned images on A4, A3 or Letter pages (or pages that fit each image), with portrait/landscape orientation, fit/fill/original placement and optional margins. All images can go into one PDF. The PDF is generated locally and contains no author, producer or date metadata."],
  },
  {
    q: "Does image quality decrease?",
    a: [
      "Not when cleaning JPEG, PNG, WebP or GIF in their original format: AI Data Cleaner removes metadata segments and copies the compressed image data byte for byte, so there is zero quality loss.",
      "Quality can change when you convert formats, resize, or clean formats that must be re-encoded (HEIC, AVIF, TIFF). Lossy formats use the quality you choose, and the browser converts colors to sRGB. AI Data Cleaner tells you whenever re-encoding happens.",
    ],
  },
];
