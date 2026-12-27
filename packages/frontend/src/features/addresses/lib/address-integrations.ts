import { useMemo } from "react";
import { TelegramIcon } from "@/lib/hugeicons";
import type {
  IntegrationProvider,
  OrganizationIntegrationSummary,
} from "@/lib/api";

export const INTEGRATION_PROVIDER_LABELS: Record<IntegrationProvider, string> =
  {
    telegram: "Telegram",
  };

export const getIntegrationProviderIcon = (provider: IntegrationProvider) => {
  switch (provider) {
    case "telegram":
      return TelegramIcon;
  }
};

export const getIntegrationConnectionSummary = (
  integration: OrganizationIntegrationSummary
) => {
  switch (integration.provider) {
    case "telegram":
      return (
        integration.publicConfig.chatLabel ?? integration.publicConfig.chatId
      );
  }
};

/** The integrations an address can subscribe to, grouped for the forms. */
export const useAvailableIntegrations = (
  integrations: Array<OrganizationIntegrationSummary>
) => {
  const availableIntegrations = useMemo(
    () =>
      integrations.filter(
        integration =>
          integration.status === "active" &&
          integration.supportedEventTypes.includes("email.received")
      ),
    [integrations]
  );
  const availableIntegrationsByProvider = useMemo(() => {
    const grouped = {} as Record<
      IntegrationProvider,
      Array<OrganizationIntegrationSummary>
    >;

    for (const integration of availableIntegrations) {
      const currentIntegrations = grouped[integration.provider] ?? [];
      grouped[integration.provider] = [...currentIntegrations, integration];
    }

    return grouped;
  }, [availableIntegrations]);
  const availableIntegrationProviders = useMemo(
    () =>
      Object.keys(
        availableIntegrationsByProvider
      ) as Array<IntegrationProvider>,
    [availableIntegrationsByProvider]
  );
  const availableIntegrationIds = useMemo(
    () => new Set(availableIntegrations.map(integration => integration.id)),
    [availableIntegrations]
  );

  return {
    availableIntegrations,
    availableIntegrationsByProvider,
    availableIntegrationProviders,
    availableIntegrationIds,
  };
};
