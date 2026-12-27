import { describe, expect, it } from "vite-plus/test";
import { decryptSecret } from "@/shared/utils/encryption";

describe("encryption utils", () => {
  it("rejects parsed payloads that are not objects", async () => {
    await expect(
      decryptSecret({
        encrypted: "null",
        encodedKey: btoa("\0".repeat(32)),
      })
    ).rejects.toThrow("Encrypted payload is invalid");

    await expect(
      decryptSecret({
        encrypted: JSON.stringify("not-an-object"),
        encodedKey: btoa("\0".repeat(32)),
      })
    ).rejects.toThrow("Encrypted payload is invalid");
  });
});
