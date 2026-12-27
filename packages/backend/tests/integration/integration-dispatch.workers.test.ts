import {
  dispatchEmailReceivedEvent,
  handleIntegrationDispatchQueueBatch,
} from "@/modules/integrations/dispatch";
import { replayIntegrationDispatch } from "@/modules/integrations/service";
import { runScheduledMaintenance } from "@/modules/maintenance/service";
import { encryptSecret } from "@/shared/utils/encryption";
import {
  insertAddress,
  ORGANIZATION_ID,
  query,
  queryAll,
  resetDatabase,
  testEnv,
  USER_ID,
} from "../fixtures/workers-db";

const ENCRYPTION_KEY = btoa("k".repeat(32));
const HOUR_MS = 60 * 60 * 1000;

type Sent = { body: { dispatchId: string }; delaySeconds?: number };
let sent: Array<Sent> = [];

const buildEnv = (overrides: Record<string, unknown> = {}) =>
  ({
    ...testEnv,
    INTEGRATION_SECRET_ENCRYPTION_KEY: ENCRYPTION_KEY,
    INTEGRATION_QUEUE_BASE_DELAY_SECONDS: "30",
    INTEGRATION_QUEUE_MAX_DELAY_SECONDS: "1800",
    INTEGRATION_QUEUE_JITTER_SECONDS: "0",
    INTEGRATION_DISPATCH_QUEUE: {
      send: async (body: Sent["body"], options: { delaySeconds?: number }) => {
        sent.push({ body, delaySeconds: options.delaySeconds });
      },
    },
    ...overrides,
  }) as unknown as CloudflareBindings;

const mockTelegram = (status = 200, parameters?: { retry_after: number }) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(
      status === 200
        ? { ok: true, result: { chat: {} } }
        : {
            ok: false,
            error_code: status,
            description: `Telegram ${status}`,
            parameters,
          },
      { status }
    )
  );

const seedIntegration = async () => {
  const now = Date.now();
  const chatId = "-1001234567890";
  await insertAddress({ id: "inbox" });
  await testEnv.SUM_DB.batch([
    query(
      `INSERT INTO emails (id, address_id, "from", "to", body_text)
       VALUES ('email-1', 'inbox', 'sender@sender.test', 'inbox@example.com', 'Hi')`
    ),
    query(
      `INSERT INTO organization_integrations
         (id, organization_id, provider, name, status, created_by_user_id,
          public_config_json, active_secret_version, created_at, updated_at)
       VALUES ('integration-1', ?, 'telegram', 'Ops', 'active', ?, ?, 1, ?, ?)`,
      ORGANIZATION_ID,
      USER_ID,
      JSON.stringify({
        telegramBotId: "1",
        botUsername: "bot",
        chatId,
        chatLabel: "Ops",
      }),
      now,
      now
    ),
    query(
      `INSERT INTO organization_integration_secrets
         (integration_id, version, encrypted_config_json, created_at)
       VALUES ('integration-1', 1, ?, ?)`,
      await encryptSecret({
        plaintext: JSON.stringify({
          botToken: `123456:${"A".repeat(35)}`,
          chatId,
        }),
        encodedKey: ENCRYPTION_KEY,
      }),
      now
    ),
    query(
      `INSERT INTO address_integration_subscriptions
         (id, organization_id, address_id, integration_id, event_type, enabled,
          created_at, updated_at)
       VALUES ('subscription-1', ?, 'inbox', 'integration-1', 'email.received', 1, ?, ?)`,
      ORGANIZATION_ID,
      now,
      now
    ),
  ]);
};

/** Creates the dispatch as receiving an email does, and returns its message. */
const dispatch = async (env = buildEnv()) => {
  await dispatchEmailReceivedEvent({
    env,
    organizationId: ORGANIZATION_ID,
    addressId: "inbox",
    emailId: "email-1",
  });
  return sent.shift()!;
};

const consume = async (body: unknown, env = buildEnv()) => {
  const message = { id: "message-1", body, ack: vi.fn(), retry: vi.fn() };
  await handleIntegrationDispatchQueueBatch({
    batch: { messages: [message] } as unknown as MessageBatch,
    env,
  });
  return message;
};

const getDispatch = async () =>
  (await queryAll(`SELECT * FROM integration_dispatches`))[0];

const replay = (dispatchId: string) =>
  replayIntegrationDispatch({
    env: buildEnv(),
    organizationId: ORGANIZATION_ID,
    session: { user: { id: USER_ID }, session: { id: "session-1" } },
    integrationId: "integration-1",
    dispatchId,
  });

describe("integration dispatches (D1)", () => {
  beforeEach(async () => {
    sent = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    await resetDatabase();
    await seedIntegration();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("delivers a dispatch and logs the attempt", async () => {
    const telegram = mockTelegram();
    const { body } = await dispatch();

    const message = await consume(body);

    expect(telegram).toHaveBeenCalledTimes(1);
    expect(message.ack).toHaveBeenCalledTimes(1);
    expect(await getDispatch()).toMatchObject({
      status: "sent",
      attempt_count: 1,
      queue_message_id: "message-1",
      last_error: null,
    });
    expect(
      await queryAll(
        `SELECT attempt_number, outcome FROM integration_delivery_attempts`
      )
    ).toEqual([{ attempt_number: 1, outcome: "sent" }]);
  });

  it("acknowledges messages it cannot act on", async () => {
    const telegram = mockTelegram();

    expect((await consume({ bad: true })).ack).toHaveBeenCalledTimes(1);
    expect(
      (await consume({ dispatchId: "missing" })).ack
    ).toHaveBeenCalledTimes(1);
    expect(telegram).not.toHaveBeenCalled();
  });

  it("delivers once when a message is delivered twice", async () => {
    const telegram = mockTelegram();
    const { body } = await dispatch();

    await Promise.all([consume(body), consume(body)]);
    await consume(body);

    expect(telegram).toHaveBeenCalledTimes(1);
    expect((await getDispatch()).status).toBe("sent");
  });

  it("does not deliver again when the success could not be recorded", async () => {
    const telegram = mockTelegram();
    const { body } = await dispatch();
    let batches = 0;
    const flakyDb = new Proxy(testEnv.SUM_DB, {
      get: (target, key) => {
        if (key === "batch" && (batches += 1) === 2) {
          return () => Promise.reject(new Error("D1_ERROR: transient"));
        }
        const value: unknown = Reflect.get(target, key);
        return typeof value === "function"
          ? (value.bind(target) as unknown)
          : value;
      },
    });

    const message = await consume(body, buildEnv({ SUM_DB: flakyDb }));
    expect(message.retry).toHaveBeenCalledTimes(1);
    await consume(body);

    expect(telegram).toHaveBeenCalledTimes(1);
  });

  describe("retries", () => {
    it("backs off with new messages, so max_retries does not end them", async () => {
      mockTelegram(500);
      const { body } = await dispatch();
      const delays: Array<number | undefined> = [];

      for (let attempt = 0; attempt < 8; attempt += 1) {
        const message = await consume(body);
        expect(message.ack).toHaveBeenCalledTimes(1);
        expect(message.retry).not.toHaveBeenCalled();
        delays.push(sent.shift()?.delaySeconds);
      }

      expect(delays).toEqual([30, 60, 120, 240, 480, 960, 1800, 1800]);
      expect(await getDispatch()).toMatchObject({
        status: "retry_scheduled",
        attempt_count: 8,
      });
    });

    it("waits as long as the provider asks", async () => {
      mockTelegram(429, { retry_after: 900 });
      const { body } = await dispatch();
      const before = Date.now();

      await consume(body);

      expect(sent).toEqual([{ body, delaySeconds: 900 }]);
      expect(
        Number((await getDispatch()).next_attempt_at)
      ).toBeGreaterThanOrEqual(before + 900_000);
    });

    it("fails when the next attempt would be past the retry window", async () => {
      mockTelegram(500);
      const { body } = await dispatch();
      await query(
        `UPDATE integration_dispatches SET created_at = ?`,
        Date.now() - 6 * HOUR_MS + 10_000
      ).run();

      await consume(body);

      expect(sent).toEqual([]);
      expect(await getDispatch()).toMatchObject({
        status: "failed_permanent",
        last_error: "Telegram 500",
      });
    });

    it("fails at once when retrying cannot help", async () => {
      mockTelegram(400);
      const { body } = await dispatch();

      await consume(body);

      expect(sent).toEqual([]);
      expect(await getDispatch()).toMatchObject({
        status: "failed_permanent",
        last_error_status: 400,
      });
    });

    it.each([
      [
        "integration_public_config_invalid",
        `UPDATE organization_integrations SET public_config_json = '{bad'`,
      ],
      [
        "integration_secret_config_invalid",
        `UPDATE organization_integration_secrets SET encrypted_config_json = 'bad'`,
      ],
      [
        "integration_dispatch_payload_invalid",
        `UPDATE integration_dispatches SET payload_json = '{bad'`,
      ],
    ])("fails with %s when stored data is broken", async (code, sql) => {
      const telegram = mockTelegram();
      const { body } = await dispatch();
      await query(sql).run();

      await consume(body);

      expect(telegram).not.toHaveBeenCalled();
      expect(await getDispatch()).toMatchObject({
        status: "failed_permanent",
        last_error_code: code,
      });
    });

    it("lets the queue retry when the database is unavailable", async () => {
      mockTelegram();
      const { body } = await dispatch();

      const message = await consume(
        body,
        buildEnv({
          SUM_DB: {
            prepare: () => {
              throw new Error("D1_ERROR: transient");
            },
          },
        })
      );

      expect(message.ack).not.toHaveBeenCalled();
      expect(message.retry).toHaveBeenCalledWith({ delaySeconds: 60 });
    });
  });

  describe("daily quota", () => {
    it("waits for quota without using up the retry window", async () => {
      const telegram = mockTelegram();
      const { body } = await dispatch();
      const oldestAttemptAt = Date.now() - 2 * HOUR_MS;
      await query(
        `INSERT INTO integration_delivery_attempts
           (id, dispatch_id, organization_id, integration_id, attempt_number, outcome, started_at)
         VALUES ('other', 'other', ?, 'integration-1', 1, 'sent', ?)`,
        ORGANIZATION_ID,
        oldestAttemptAt
      ).run();
      const env = buildEnv({
        MAX_INTEGRATION_DISPATCHES_PER_ORGANIZATION_PER_DAY: "1",
      });

      await consume(body, env);

      const delaySeconds = sent.shift()?.delaySeconds ?? 0;
      expect(delaySeconds).toBeGreaterThan(21 * 3600);
      expect(delaySeconds).toBeLessThanOrEqual(22 * 3600 + 1);
      expect(await getDispatch()).toMatchObject({
        status: "retry_scheduled",
        attempt_count: 0,
        last_error_code: "organization_daily_dispatch_limit_reached",
      });

      // 22 hours later the 6 hour window counted from creation is long over.
      await query(
        `UPDATE integration_dispatches
         SET created_at = created_at - ?1, window_started_at = window_started_at - ?1`,
        22 * HOUR_MS
      ).run();
      await query(`DELETE FROM integration_delivery_attempts`).run();
      await consume(body, env);

      expect(telegram).toHaveBeenCalledTimes(1);
      expect((await getDispatch()).status).toBe("sent");
    });
  });

  describe("replay", () => {
    it("gives an old failed dispatch a new retry window", async () => {
      mockTelegram(400);
      const { body } = await dispatch();
      await consume(body);
      await query(
        `UPDATE integration_dispatches SET created_at = ?`,
        Date.now() - 48 * HOUR_MS
      ).run();

      const result = await replay(body.dispatchId);
      expect(result.status).toBe(200);
      expect(sent).toHaveLength(1);
      vi.restoreAllMocks();
      mockTelegram();
      await consume(body);

      expect(await getDispatch()).toMatchObject({
        status: "sent",
        attempt_count: 2,
      });
    });

    it.each([
      ["a crashed delivery", "processing", "processing_started_at"],
      ["a lost retry message", "retry_scheduled", "next_attempt_at"],
      ["a lost first message", "pending", "next_attempt_at"],
    ])("is possible after %s", async (_label, status, column) => {
      const { body } = await dispatch();
      await query(
        `UPDATE integration_dispatches SET status = ?, ${column} = ?`,
        status,
        Date.now() - 2 * HOUR_MS
      ).run();
      expect((await replay(body.dispatchId)).status).toBe(409);

      await runScheduledMaintenance(buildEnv());

      expect(await getDispatch()).toMatchObject({
        status: "failed_dlq",
        last_error_code: "delivery_stalled",
      });
      expect((await replay(body.dispatchId)).status).toBe(200);
    });

    it("leaves dispatches that are still on schedule alone", async () => {
      await dispatch();

      await runScheduledMaintenance(buildEnv());

      expect((await getDispatch()).status).toBe("pending");
    });
  });
});
