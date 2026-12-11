import { describe, expect, it } from "vitest";
import AdmZip from "adm-zip";
import { ingestUploadedFiles } from "../server/projectIngest.js";

describe("Project File & ZIP Ingest (Zero Fake Data + Archive Unpacking)", () => {
  it("unpacks a real ZIP archive, skips macOS metadata junk, and builds guided tour steps", async () => {
    const zip = new AdmZip();
    zip.addFile(
      "bom.csv",
      Buffer.from(
        "Part,Origin,Supplier,Notes\nPrecision Espresso Boiler,Italy,Torino Thermal,316L stainless\nPID Thermal Controller,Taiwan,Hsinchu Controls,CE certified\n",
        "utf8"
      )
    );
    zip.addFile(
      "overview.md",
      Buffer.from(
        "# Commercial Coffee Roaster & Espresso System\nAssembled in Germany, selling in Japan and California.\n",
        "utf8"
      )
    );
    zip.addFile("__MACOSX/._bom.csv", Buffer.from("junk", "utf8"));
    zip.addFile(".DS_Store", Buffer.from("junk", "utf8"));

    const result = await ingestUploadedFiles({
      files: [
        {
          originalname: "coffee-project.zip",
          mimetype: "application/zip",
          buffer: zip.toBuffer(),
          size: zip.toBuffer().byteLength,
        },
      ],
      userNote: "Check our sourcing and compliance",
    });

    const readNames = result.filesProcessed
      .filter((f) => f.status === "read")
      .map((f) => f.name);
    expect(readNames).toContain("coffee-project.zip");
    expect(readNames).toContain("bom.csv");
    expect(readNames).toContain("overview.md");
    expect(readNames.some((n) => n.includes("__MACOSX") || n.includes(".DS_Store"))).toBe(
      false
    );
    expect(result.documentContext).toContain("Precision Espresso Boiler");
    expect(result.tourSteps.length).toBeGreaterThanOrEqual(4);
    expect(result.tourSteps.map((s) => s.station)).toEqual([
      "blueprint",
      "globe",
      "multichain",
      "analytics",
    ]);
    // Zero fake E-bike leakage
    expect(result.productSpec?.name ?? "").not.toMatch(/e-?bike/i);
  });

  it("handles plain text uploads honestly with zero fabricated e-bike fallback data", async () => {
    const buf = Buffer.from(
      "Ultrasonic Marine Desalination Membrane Unit built in Singapore for UAE ports.",
      "utf8"
    );
    const result = await ingestUploadedFiles({
      files: [
        {
          originalname: "marine-spec.txt",
          mimetype: "text/plain",
          buffer: buf,
          size: buf.byteLength,
        },
      ],
    });

    expect(result.filesProcessed).toHaveLength(1);
    expect(result.filesProcessed[0].status).toBe("read");
    expect(result.documentContext).toContain("Desalination");
    expect(result.summaryMarkdown).not.toMatch(/e-?bike|ul\s*2849/i);
  });
});
