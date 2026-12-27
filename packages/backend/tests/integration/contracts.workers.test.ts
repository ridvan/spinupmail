import {
  adminActivityResponseSchema,
  adminApiKeysResponseSchema,
  adminOperationalEventsResponseSchema,
  adminOrganizationDetailResponseSchema,
  adminOrganizationsResponseSchema,
  adminOverviewResponseSchema,
  adminUserDetailResponseSchema,
  createEmailAddressResponseSchema,
  deleteEmailAddressResponseSchema,
  deleteEmailResponseSchema,
  deleteIntegrationResponseSchema,
  domainConfigSchema,
  emailActivityResponseSchema,
  emailAddressListResponseSchema,
  emailAddressSchema,
  emailDetailSchema,
  emailListResponseSchema,
  emailSummaryResponseSchema,
  listIntegrationDispatchesResponseSchema,
  listIntegrationsResponseSchema,
  organizationIntegrationSchema,
  organizationStatsResponseSchema,
  recentAddressActivityResponseSchema,
  replayIntegrationDispatchResponseSchema,
  validateIntegrationConnectionResponseSchema,
} from "@spinupmail/contracts";
import { fromPartial } from "@total-typescript/shoehorn";
import type { AuthSession } from "@/app/types";
import {
  getAdminActivity,
  getAdminApiKeys,
  getAdminOperationalEvents,
  getAdminOrganizationDetail,
  getAdminOrganizations,
  getAdminOverview,
  getAdminUserDetail,
  recordAdminAuditEvent,
} from "@/modules/admin/service";
import { getDomainsResponse } from "@/modules/domains/service";
import {
  createEmailAddress,
  deleteEmailAddress,
  getEmailAddress,
  listEmailAddresses,
  listRecentAddressActivity,
  updateEmailAddress,
} from "@/modules/email-addresses/service";
import {
  deleteEmail,
  getEmailDetail,
  listEmails,
} from "@/modules/emails/service";
import {
  createIntegration,
  deleteIntegration,
  listIntegrationDispatches,
  listIntegrations,
  replayIntegrationDispatch,
  validateIntegrationConnection,
} from "@/modules/integrations/service";
import {
  getEmailActivityStats,
  getEmailSummaryStats,
  getOrganizationStats,
} from "@/modules/organizations/service";
import {
  buildMessage,
  buildRawWithAttachments,
  deliver,
  ORGANIZATION_ID,
  query,
  resetDatabase,
  testEnv,
  USER_ID,
} from "../fixtures/workers-db";

const session: AuthSession = {
  session: { id: "session-1", activeOrganizationId: ORGANIZATION_ID },
  user: { id: USER_ID, email: "user@example.com", emailVerified: true },
};

const env = fromPartial<CloudflareBindings>({
  ...testEnv,
  EMAIL_DOMAINS: "example.com",
  INTEGRATION_SECRET_ENCRYPTION_KEY: btoa("k".repeat(32)),
  INTEGRATION_DISPATCH_QUEUE: { send: async () => {} },
});

const scope = { env, organizationId: ORGANIZATION_ID };
const adminScope = { ...scope, session };

const telegram = {
  provider: "telegram" as const,
  name: "Ops",
  config: { botToken: `123456:${"A".repeat(35)}`, chatId: "-1001234567890" },
};

const mockTelegram = () =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
    Response.json({
      ok: true,
      result: String(input).endsWith("/getMe")
        ? { id: 1, is_bot: true, username: "ops_bot" }
        : { id: 1, title: "Ops", chat: { id: 1, title: "Ops" } },
    })
  );

/** An address that has received one message with an attachment. */
const seedInbox = async (integrationId?: string) => {
  const created = await createEmailAddress({
    ...adminScope,
    payload: {
      localPart: "inbox",
      acceptedRiskNotice: true,
      integrationSubscriptions: integrationId
        ? [{ integrationId, eventType: "email.received" }]
        : undefined,
    },
  });
  const address = createEmailAddressResponseSchema.parse(created.body);
  await deliver(
    buildMessage({ to: address.address, raw: buildRawWithAttachments([100]) }),
    env
  );
  return address;
};

/** Every response the clients validate, checked against what they expect. */
describe("API contracts", () => {
  beforeEach(resetDatabase);
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("holds for domains", () => {
    const { body } = getDomainsResponse(env);
    expect(domainConfigSchema.safeParse(body).error).toBeUndefined();
  });

  it("holds for addresses", async () => {
    const { id: addressId } = await seedInbox();
    const payload = {
      maxReceivedEmailCount: 5,
      blockedSenderDomains: ["a.io"],
    };

    const updated = await updateEmailAddress({
      ...adminScope,
      addressId,
      payload,
    });
    expect(emailAddressSchema.parse(updated.body)).toMatchObject(payload);

    const single = await getEmailAddress({ ...scope, addressId });
    emailAddressSchema.parse(single.body);

    const list = await listEmailAddresses({ ...scope, queryPayload: {} });
    expect(
      emailAddressListResponseSchema.parse("body" in list ? list.body : list)
        .items
    ).toHaveLength(1);

    const recent = await listRecentAddressActivity({
      ...scope,
      queryPayload: {},
    });
    expect(
      recentAddressActivityResponseSchema.parse(
        "body" in recent ? recent.body : recent
      ).items
    ).toHaveLength(1);

    const deleted = await deleteEmailAddress({ ...scope, addressId });
    deleteEmailAddressResponseSchema.parse(deleted.body);
  });

  it("holds for emails", async () => {
    const { id: addressId } = await seedInbox();

    const list = await listEmails({ ...scope, queryPayload: { addressId } });
    const [email] = emailListResponseSchema.parse(list.body).items;
    const emailId = String(email?.id);

    const detail = await getEmailDetail({
      ...scope,
      emailId,
      queryPayload: { raw: "1" },
    });
    expect(emailDetailSchema.parse(detail.body).attachments).toHaveLength(1);

    const deleted = await deleteEmail({ ...scope, emailId });
    deleteEmailResponseSchema.parse(deleted.body);
  });

  it("holds for organization statistics", async () => {
    await seedInbox();

    const stats = await getOrganizationStats(env, USER_ID);
    expect(organizationStatsResponseSchema.parse(stats).items).toHaveLength(1);

    const activity = await getEmailActivityStats({
      ...scope,
      daysRaw: null,
      timezoneRaw: null,
    });
    emailActivityResponseSchema.parse(activity.body);

    const summary = await getEmailSummaryStats(scope);
    expect(emailSummaryResponseSchema.parse(summary)).toMatchObject({
      totalEmailCount: 1,
    });
  });

  it("holds for integrations", async () => {
    mockTelegram();

    const validated = await validateIntegrationConnection({
      ...adminScope,
      payload: telegram,
    });
    validateIntegrationConnectionResponseSchema.parse(validated.body);

    const created = await createIntegration({
      ...adminScope,
      payload: telegram,
    });
    const integration = organizationIntegrationSchema.parse(created.body);
    const integrationId = integration.id;

    const list = await listIntegrations(adminScope);
    expect(listIntegrationsResponseSchema.parse(list.body).items).toHaveLength(
      1
    );

    await seedInbox(integrationId);
    await query(
      `UPDATE integration_dispatches SET status = 'failed_permanent'`
    ).run();

    const dispatches = await listIntegrationDispatches({
      ...adminScope,
      integrationId,
      queryPayload: {},
    });
    const [dispatch] = listIntegrationDispatchesResponseSchema.parse(
      dispatches.body
    ).items;

    const replayed = await replayIntegrationDispatch({
      ...adminScope,
      integrationId,
      dispatchId: String(dispatch?.id),
    });
    replayIntegrationDispatchResponseSchema.parse(replayed.body);

    const deleted = await deleteIntegration({ ...adminScope, integrationId });
    deleteIntegrationResponseSchema.parse(deleted.body);
  });

  it("holds for the admin dashboard", async () => {
    await seedInbox();
    await query(
      `INSERT INTO apikeys (id, name, reference_id, config_id, key, metadata, created_at, updated_at)
       VALUES ('key-1', 'CI', ?1, 'default', 'hash', '{"type":"ci"}', ?2, ?2)`,
      USER_ID,
      Date.now()
    ).run();
    const recorded = await recordAdminAuditEvent({
      env,
      actorUserId: USER_ID,
      actorEmail: "user@example.com",
      input: { action: "test", targetType: "system", message: "Checked" },
    });
    expect(recorded).toEqual({ ok: true });

    adminOverviewResponseSchema.parse(await getAdminOverview(env));

    const activity = await getAdminActivity({ env });
    adminActivityResponseSchema.parse(activity.body);

    const organizations = await getAdminOrganizations({ env });
    expect(
      adminOrganizationsResponseSchema.parse(organizations).items
    ).toHaveLength(1);

    const events = await getAdminOperationalEvents({ env });
    expect(
      adminOperationalEventsResponseSchema.parse(events).items
    ).toHaveLength(1);

    const keys = await getAdminApiKeys({ env });
    expect(adminApiKeysResponseSchema.parse(keys).items).toMatchObject([
      { metadata: { type: "ci" } },
    ]);

    const user = await getAdminUserDetail({ env, userId: USER_ID });
    adminUserDetailResponseSchema.parse(user.body);

    const organization = await getAdminOrganizationDetail({
      env,
      organizationId: ORGANIZATION_ID,
    });
    adminOrganizationDetailResponseSchema.parse(organization.body);
  });
});
