import { describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";

describe("cli", () => {
  it("refuses keys as arguments", async () => {
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    for (const a of ["--proxy-key=x", "--mcp-key", "--api-key=1", "--key", "--manage-key=y"]) {
      expect(await main(["setup", a])).toBe(2);
    }
    expect(String(err.mock.calls[0][0])).toMatch(/never taken as arguments/);
    err.mockRestore();
  });

  it("version, help, unknown", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    expect(await main(["version"])).toBe(0);
    expect(String(out.mock.calls[0][0])).toMatch(/^\S+ \d+\.\d+\.\d+ by OmniZen Apps \(https:\/\/apps\.omnizn\.com\)\n$/);
    expect(await main(["help"])).toBe(0);
    expect(String(out.mock.calls[1][0])).toMatch(/OZ_BASE_URL/);
    expect(await main(["bogus"])).toBe(2);
    out.mockRestore();
    err.mockRestore();
  });
});
