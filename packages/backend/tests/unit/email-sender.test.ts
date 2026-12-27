import { fromPartial } from "@total-typescript/shoehorn";
import {
  createResetPasswordEmailSender,
  createVerificationEmailSender,
} from "@/platform/auth/email-sender";
import { FakeKvNamespace } from "../fixtures/fake-kv";
import { withFixedNow } from "../fixtures/time";

const sendEmailMock = vi.fn();

const createVerificationToken = (requestType: string) => {
  const payload = btoa(JSON.stringify({ requestType }))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return `header.${payload}.signature`;
};

const buildEnv = () =>
  fromPartial<CloudflareBindings>({
    EMAIL: { send: sendEmailMock },
    EMAIL_FROM: "Spinupmail <verify@example.com>",
    SUM_KV: new FakeKvNamespace(),
  });

const buildRequest = (ip: string) => ({
  headers: new Headers({
    "cf-connecting-ip": ip,
  }),
});

describe("createVerificationEmailSender", () => {
  beforeEach(() => {
    sendEmailMock.mockReset();
    sendEmailMock.mockResolvedValue({ messageId: "mail_123" });
  });

  it("limits signup verification emails to 4 per hour and skips overflow", async () => {
    await withFixedNow("2026-02-19T16:00:00.000Z", async () => {
      const sender = createVerificationEmailSender(buildEnv());
      const request = buildRequest("203.0.113.9");

      await sender(
        {
          user: { email: "signup@example.com" },
          url: "https://app.example.com/verify",
          token: createVerificationToken("email-verification"),
        },
        request
      );
      await sender(
        {
          user: { email: "signup@example.com" },
          url: "https://app.example.com/verify",
          token: createVerificationToken("email-verification"),
        },
        request
      );
      await sender(
        {
          user: { email: "signup@example.com" },
          url: "https://app.example.com/verify",
          token: createVerificationToken("email-verification"),
        },
        request
      );
      await sender(
        {
          user: { email: "signup@example.com" },
          url: "https://app.example.com/verify",
          token: createVerificationToken("email-verification"),
        },
        request
      );

      await expect(
        sender(
          {
            user: { email: "signup@example.com" },
            url: "https://app.example.com/verify",
            token: createVerificationToken("email-verification"),
          },
          request
        )
      ).resolves.toBeUndefined();

      expect(sendEmailMock).toHaveBeenCalledTimes(4);
    });
  });

  it("does not apply signup send limits to change-email verification", async () => {
    await withFixedNow("2026-02-19T16:05:00.000Z", async () => {
      const sender = createVerificationEmailSender(buildEnv());
      const request = buildRequest("203.0.113.10");

      await sender(
        {
          user: { email: "change@example.com" },
          url: "https://app.example.com/settings",
          token: createVerificationToken("change-email-verification"),
        },
        request
      );
      await sender(
        {
          user: { email: "change@example.com" },
          url: "https://app.example.com/settings",
          token: createVerificationToken("change-email-verification"),
        },
        request
      );
      await sender(
        {
          user: { email: "change@example.com" },
          url: "https://app.example.com/settings",
          token: createVerificationToken("change-email-verification"),
        },
        request
      );

      expect(sendEmailMock).toHaveBeenCalledTimes(3);
    });
  });

  it("does not fail signup flow when provider send fails", async () => {
    sendEmailMock.mockRejectedValueOnce(new Error("email service unavailable"));
    const sender = createVerificationEmailSender(buildEnv());

    await expect(
      sender(
        {
          user: { email: "signup@example.com" },
          url: "https://app.example.com/verify",
          token: createVerificationToken("email-verification"),
        },
        buildRequest("198.51.100.44")
      )
    ).resolves.toBeUndefined();
  });

  it("rewrites verification links to the frontend app origin", async () => {
    const sender = createVerificationEmailSender({
      ...buildEnv(),
      BETTER_AUTH_BASE_URL: "http://localhost:8787/api/auth",
      CORS_ORIGIN: "http://localhost:5173,http://127.0.0.1:5173",
    });

    await sender(
      {
        user: { email: "signup@example.com" },
        url: "http://localhost:8787/api/auth/verify-email?token=token-123&callbackURL=http%3A%2F%2Flocalhost%3A5173%2Finbox",
        token: createVerificationToken("email-verification"),
      },
      buildRequest("198.51.100.46")
    );

    expect(sendEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          "http://localhost:5173/verify-email?token=token-123&flow=signup&callbackURL=http%3A%2F%2Flocalhost%3A5173%2Finbox"
        ),
        html: expect.stringContaining(
          'href="http://localhost:5173/verify-email?token=token-123&amp;flow=signup&amp;callbackURL=http%3A%2F%2Flocalhost%3A5173%2Finbox"'
        ),
      })
    );
  });

  it("adds a change-email flow hint when rewriting verification links", async () => {
    const sender = createVerificationEmailSender({
      ...buildEnv(),
      BETTER_AUTH_BASE_URL: "http://localhost:8787/api/auth",
      CORS_ORIGIN: "http://localhost:5173,http://127.0.0.1:5173",
    });

    await sender(
      {
        user: { email: "change@example.com" },
        url: "http://localhost:8787/api/auth/verify-email?token=token-456&callbackURL=http%3A%2F%2Flocalhost%3A5173%2Fsettings",
        token: createVerificationToken("change-email-verification"),
      },
      buildRequest("198.51.100.47")
    );

    expect(sendEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          "http://localhost:5173/verify-email?token=token-456&flow=change-email&callbackURL=http%3A%2F%2Flocalhost%3A5173%2Fsettings"
        ),
        html: expect.stringContaining(
          'href="http://localhost:5173/verify-email?token=token-456&amp;flow=change-email&amp;callbackURL=http%3A%2F%2Flocalhost%3A5173%2Fsettings"'
        ),
      })
    );
  });

  it("does not fail change-email flow when provider send fails", async () => {
    sendEmailMock.mockRejectedValueOnce(new Error("email service unavailable"));
    const sender = createVerificationEmailSender(buildEnv());

    await expect(
      sender(
        {
          user: { email: "change@example.com" },
          url: "https://app.example.com/settings",
          token: createVerificationToken("change-email-verification"),
        },
        buildRequest("198.51.100.45")
      )
    ).resolves.toBeUndefined();
  });

  it.each([
    [
      "Spinupmail <verify@example.com>",
      { email: "verify@example.com", name: "Spinupmail" },
    ],
    [
      '"Spinupmail, Inc." <verify@example.com>',
      { email: "verify@example.com", name: "Spinupmail, Inc." },
    ],
    [
      String.raw`"Spinupmail \"Team\"" <verify@example.com>`,
      { email: "verify@example.com", name: 'Spinupmail "Team"' },
    ],
    ["<verify@example.com>", "verify@example.com"],
    ["verify@example.com", "verify@example.com"],
  ])("sends from %s", async (emailFrom, expectedFrom) => {
    const sender = createVerificationEmailSender({
      ...buildEnv(),
      EMAIL_FROM: emailFrom,
    });

    await sender(
      {
        user: { email: "signup@example.com" },
        url: "https://app.example.com/verify",
        token: createVerificationToken("email-verification"),
      },
      buildRequest("198.51.100.48")
    );

    expect(sendEmailMock).toHaveBeenCalledWith({
      from: expectedFrom,
      to: "signup@example.com",
      subject: "Verify your Spinupmail email",
      text: expect.any(String),
      html: expect.any(String),
    });
  });

  it("does not send without the EMAIL binding or EMAIL_FROM", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { EMAIL: _binding, ...envWithoutBinding } = buildEnv();
    const data = {
      user: { email: "user@example.com" },
      url: "https://app.example.com/verify",
      token: createVerificationToken("email-verification"),
    };

    for (const env of [
      fromPartial<CloudflareBindings>(envWithoutBinding),
      { ...buildEnv(), EMAIL_FROM: "" },
    ]) {
      await createVerificationEmailSender(env)(data);
      await createResetPasswordEmailSender(env)(data);
    }

    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(4);
    errorSpy.mockRestore();
  });

  it("logs the error code and rethrows when a reset email fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("daily limit"), {
      code: "E_DAILY_LIMIT_EXCEEDED",
    });
    sendEmailMock.mockRejectedValueOnce(error);

    await expect(
      createResetPasswordEmailSender(buildEnv())(
        {
          user: { email: "reset@example.com" },
          url: "https://app.example.com/reset-password",
          token: "reset-token",
        },
        buildRequest("198.51.100.49")
      )
    ).rejects.toBe(error);

    expect(errorSpy).toHaveBeenCalledWith(
      "[auth] Failed to send reset password email",
      {
        recipient: "r***t@example.com",
        code: "E_DAILY_LIMIT_EXCEEDED",
        error,
      }
    );
    errorSpy.mockRestore();
  });

  it("limits reset-password emails to 4 per hour and logs overflow", async () => {
    await withFixedNow("2026-02-19T16:10:00.000Z", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const sender = createResetPasswordEmailSender(buildEnv());
      const request = buildRequest("203.0.113.12");

      await sender(
        {
          user: { email: "reset@example.com" },
          url: "https://app.example.com/reset-password",
          token: "reset-token-1",
        },
        request
      );
      await sender(
        {
          user: { email: "reset@example.com" },
          url: "https://app.example.com/reset-password",
          token: "reset-token-2",
        },
        request
      );
      await sender(
        {
          user: { email: "reset@example.com" },
          url: "https://app.example.com/reset-password",
          token: "reset-token-3",
        },
        request
      );
      await sender(
        {
          user: { email: "reset@example.com" },
          url: "https://app.example.com/reset-password",
          token: "reset-token-4",
        },
        request
      );

      await expect(
        sender(
          {
            user: { email: "reset@example.com" },
            url: "https://app.example.com/reset-password",
            token: "reset-token-5",
          },
          request
        )
      ).resolves.toBeUndefined();

      expect(sendEmailMock).toHaveBeenCalledTimes(4);
      expect(warnSpy).toHaveBeenCalledWith(
        "[auth] Reset password email skipped due to hourly limit",
        expect.objectContaining({
          reason: "recipient-hourly-limit",
        })
      );
      warnSpy.mockRestore();
    });
  });
});
