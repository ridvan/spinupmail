import { fromPartial } from "@total-typescript/shoehorn";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { FakeKvNamespace } from "../fixtures/fake-kv";

const buildResponse = (body: string, init?: ResponseInit) =>
  new Response(body, {
    status: 200,
    headers: {
      "content-length": String(new TextEncoder().encode(body).byteLength),
      etag: '"domains-v1"',
    },
    ...init,
  });

describe("disposable email domains", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("fetches, shards, and caches the upstream list on first lookup", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        buildResponse("remote-temp.test\nmailinator.com\n")
      );
    vi.stubGlobal("fetch", fetchMock);

    const {
      isDisposableEmailDomain,
      resetDisposableEmailDomainCachesForTests,
    } = await import("@/platform/auth/disposable-email-domains");
    resetDisposableEmailDomainCachesForTests();

    const env = fromPartial<CloudflareBindings>({
      SUM_KV: new FakeKvNamespace(),
    });

    await expect(
      isDisposableEmailDomain("remote-temp.test", env)
    ).resolves.toBe(true);
    await expect(
      isDisposableEmailDomain("remote-temp.test", env)
    ).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const manifest = await env.SUM_KV.get(
      "auth:disposable-email-domains:manifest"
    );
    expect(manifest).toContain('"domainCount":2');
  });

  it("uses cached shards while scheduling a background refresh after soft expiry", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => buildResponse("remote-temp.test\n"));
    vi.stubGlobal("fetch", fetchMock);

    const {
      isDisposableEmailDomain,
      refreshDisposableEmailDomains,
      resetDisposableEmailDomainCachesForTests,
    } = await import("@/platform/auth/disposable-email-domains");

    const env = fromPartial<CloudflareBindings>({
      SUM_KV: new FakeKvNamespace(),
    });

    resetDisposableEmailDomainCachesForTests();
    const manifest = await refreshDisposableEmailDomains(env, { force: true });
    expect(manifest).not.toBeNull();

    const staleManifest = {
      ...manifest!,
      refreshAfter: new Date(Date.now() - 1000).toISOString(),
      hardExpireAt: new Date(Date.now() + 60_000).toISOString(),
    };
    await env.SUM_KV.put(
      "auth:disposable-email-domains:manifest",
      JSON.stringify(staleManifest)
    );
    resetDisposableEmailDomainCachesForTests();

    const runInBackground = vi.fn<(promise: Promise<unknown>) => void>();

    await expect(
      isDisposableEmailDomain("remote-temp.test", env, { runInBackground })
    ).resolves.toBe(true);

    expect(runInBackground).toHaveBeenCalledTimes(1);
  });

  it("falls back to an alternate upstream source when the preferred source redirects", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        async () =>
          new Response(null, {
            status: 302,
            headers: {
              location:
                "https://raw.githubusercontent.com/disposable/disposable-email-domains/master/domains.txt",
            },
          })
      )
      .mockImplementationOnce(async () => buildResponse("remote-temp.test\n"));
    vi.stubGlobal("fetch", fetchMock);

    const {
      isDisposableEmailDomain,
      resetDisposableEmailDomainCachesForTests,
    } = await import("@/platform/auth/disposable-email-domains");
    resetDisposableEmailDomainCachesForTests();

    const env = fromPartial<CloudflareBindings>({
      SUM_KV: new FakeKvNamespace(),
    });

    await expect(
      isDisposableEmailDomain("remote-temp.test", env)
    ).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://disposable.github.io/disposable-email-domains/domains.txt"
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://raw.githubusercontent.com/disposable/disposable-email-domains/master/domains.txt"
    );

    const manifest = await env.SUM_KV.get(
      "auth:disposable-email-domains:manifest"
    );
    expect(JSON.parse(manifest ?? "{}")).toMatchObject({
      sourceUrl:
        "https://raw.githubusercontent.com/disposable/disposable-email-domains/master/domains.txt",
    });
  });

  it("clears refreshInFlight after a failed lock acquisition", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => buildResponse("remote-temp.test\n"));
    vi.stubGlobal("fetch", fetchMock);

    const {
      refreshDisposableEmailDomains,
      resetDisposableEmailDomainCachesForTests,
    } = await import("@/platform/auth/disposable-email-domains");

    const env = fromPartial<CloudflareBindings>({
      SUM_KV: new FakeKvNamespace(),
    });

    resetDisposableEmailDomainCachesForTests();
    await env.SUM_KV.put(
      "auth:disposable-email-domains:refresh-lock",
      "held-by-another-isolate"
    );

    await expect(refreshDisposableEmailDomains(env)).resolves.toBeNull();

    await env.SUM_KV.delete("auth:disposable-email-domains:refresh-lock");

    await expect(refreshDisposableEmailDomains(env)).resolves.toMatchObject({
      domainCount: 1,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails open instead of throwing when a cold-cache refresh cannot reach any upstream source", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("upstream unavailable"));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    vi.stubGlobal("fetch", fetchMock);

    const {
      isDisposableEmailDomain,
      resetDisposableEmailDomainCachesForTests,
    } = await import("@/platform/auth/disposable-email-domains");
    resetDisposableEmailDomainCachesForTests();

    const env = fromPartial<CloudflareBindings>({
      SUM_KV: new FakeKvNamespace(),
    });

    await expect(
      isDisposableEmailDomain("remote-temp.test", env)
    ).resolves.toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it("never blocks configured service domains from EMAIL_DOMAINS", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        buildResponse("spinupmail.com\nremote-temp.test\n")
      );
    vi.stubGlobal("fetch", fetchMock);

    const {
      isDisposableEmailDomain,
      resetDisposableEmailDomainCachesForTests,
    } = await import("@/platform/auth/disposable-email-domains");
    resetDisposableEmailDomainCachesForTests();

    const env = fromPartial<CloudflareBindings>({
      SUM_KV: new FakeKvNamespace(),
      EMAIL_DOMAINS: "spinupmail.com,spinuptest.com",
    });

    await expect(isDisposableEmailDomain("spinupmail.com", env)).resolves.toBe(
      false
    );
    await expect(
      isDisposableEmailDomain("remote-temp.test", env)
    ).resolves.toBe(true);
  });
});
