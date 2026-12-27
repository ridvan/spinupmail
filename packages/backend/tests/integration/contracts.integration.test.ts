import { fromPartial } from "@total-typescript/shoehorn";
import { domainConfigSchema } from "@spinupmail/contracts";
import { getDomainsResponse } from "@/modules/domains/service";

describe("backend contracts", () => {
  it("emits a domain config response that matches shared schema", () => {
    const result = getDomainsResponse(
      fromPartial<CloudflareBindings>({
        EMAIL_DOMAINS: "spinupmail.com,spinuptest.com",
        MAX_RECEIVED_EMAILS_PER_ORGANIZATION: "1200",
        MAX_RECEIVED_EMAILS_PER_ADDRESS: "150",
      })
    );

    expect(result.status).toBe(200);
    const parsed = domainConfigSchema.safeParse(result.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw parsed.error;
    }
    expect(parsed.data.maxReceivedEmailsPerOrganization).toBe(1200);
    expect(parsed.data.maxReceivedEmailsPerAddress).toBe(150);
  });
});
