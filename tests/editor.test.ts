import { afterEach, describe, expect, it, vi } from "vitest";
import { editorAvailable, editorModeFor } from "@/lib/editor";
import { editorKindOf, isEditorKind } from "@/lib/editors";
import { validateScDesign } from "@/lib/solidcraft";

describe("editorModeFor", () => {
  it("author opens in edit mode by default", () => {
    expect(editorModeFor({ canEdit: true, canRemix: true })).toBe("edit");
  });

  it("readonly=1 wins even for the author", () => {
    expect(editorModeFor({ canEdit: true, canRemix: true, readonly: "1" })).toBe("readonly");
  });

  it("remix only when explicitly requested and allowed", () => {
    expect(editorModeFor({ canEdit: false, canRemix: true, mode: "remix" })).toBe("remix");
    expect(editorModeFor({ canEdit: true, canRemix: true, mode: "remix" })).toBe("remix");
    expect(editorModeFor({ canEdit: false, canRemix: false, mode: "remix" })).toBe("readonly");
  });

  it("non-editors default to readonly instead of remix", () => {
    expect(editorModeFor({ canEdit: false, canRemix: true })).toBe("readonly");
    expect(editorModeFor({ canEdit: false, canRemix: false })).toBe("readonly");
  });
});

describe("editorAvailable (dev)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("SolidCraft is available in dev only with SOLIDCRAFT_DEV_URL or a non-default base", () => {
    vi.stubEnv("SOLIDCRAFT_DEV_URL", "");
    vi.stubEnv("SOLIDCRAFT_BASE_URL", "");
    vi.stubEnv("EDITOR_DEV_URL", "http://localhost:3020");
    expect(editorAvailable("layerling")).toBe(true);
    expect(editorAvailable("solidcraft")).toBe(false);
    vi.stubEnv("SOLIDCRAFT_DEV_URL", "http://localhost:3021");
    expect(editorAvailable("solidcraft")).toBe(true);
  });

  it("is always available in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SOLIDCRAFT_DEV_URL", "");
    expect(editorAvailable("solidcraft")).toBe(true);
  });
});

describe("editor kinds", () => {
  it("unknown DB values fall back to layerling", () => {
    expect(isEditorKind("solidcraft")).toBe(true);
    expect(isEditorKind("fusion")).toBe(false);
    expect(editorKindOf("solidcraft")).toBe("solidcraft");
    expect(editorKindOf("???")).toBe("layerling");
    expect(editorKindOf(null)).toBe("layerling");
  });
});

describe("validateScDesign", () => {
  const enc = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

  it("reads the name of a SolidCraft design", () => {
    expect(validateScDesign(enc({ format: "solidcraft/76", name: " ブラケット " }))).toEqual({ projectName: "ブラケット", format: "solidcraft/76" });
    expect(validateScDesign(enc({ format: "solidcraft/1" })).projectName).toBe("SolidCraft design");
  });

  it("rejects non-JSON, non-objects, other formats and invalid UTF-8", () => {
    expect(() => validateScDesign(new Uint8Array())).toThrow();
    expect(() => validateScDesign(enc("{not json"))).toThrow();
    expect(() => validateScDesign(enc([1, 2]))).toThrow();
    expect(() => validateScDesign(enc({ format: "layerling", name: "x" }))).toThrow();
    expect(() => validateScDesign(enc({ name: "x" }))).toThrow();
    expect(() => validateScDesign(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]))).toThrow();
  });
});

describe("meshFileName", () => {
  it("keeps the design name and adds the extension", async () => {
    const { meshFileName } = await import("@/components/MeshExportButtons");
    expect(meshFileName("ロボット アーム", "stl")).toBe("ロボット アーム.stl");
    expect(meshFileName("a/b\\c:d*?\"<>|", "3mf")).toBe("a_b_c_d_.3mf");
    expect(meshFileName("  ..  ", "stl")).toBe("design.stl");
    expect(meshFileName("x".repeat(300), "3mf")).toBe(`${"x".repeat(100)}.3mf`);
  });
});
