import { ConnectIcon } from "@/lib/hugeicons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import type { IntegrationProvider } from "@/lib/api";
import {
  getIntegrationConnectionSummary,
  getIntegrationProviderIcon,
  INTEGRATION_PROVIDER_LABELS,
} from "@/features/addresses/lib/address-integrations";
import type { useAvailableIntegrations } from "@/features/addresses/lib/address-integrations";

type CreateAddressIntegrationsFieldProps = {
  value: Array<string>;
  onChange: (integrationIds: Array<string>) => void;
  /** Empty while integrations are switched off. */
  provider: IntegrationProvider | "";
  onProviderChange: (provider: IntegrationProvider | "") => void;
  available: ReturnType<typeof useAvailableIntegrations>;
};

export const CreateAddressIntegrationsField = ({
  value,
  onChange,
  provider: selectedProvider,
  onProviderChange,
  available: {
    availableIntegrations,
    availableIntegrationsByProvider,
    availableIntegrationProviders,
  },
}: CreateAddressIntegrationsFieldProps) => {
  const selectedProviderIntegrations = selectedProvider
    ? (availableIntegrationsByProvider[selectedProvider] ?? [])
    : [];

  return (
    <Field className="border-t border-border/70 pt-4">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-2">
          <HugeiconsIcon
            icon={ConnectIcon}
            strokeWidth={1.9}
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <FieldTitle>Integrations</FieldTitle>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="outline">
            {value.length}/{availableIntegrations.length}
          </Badge>
          <Switch
            aria-label="Enable integrations"
            className="cursor-pointer"
            checked={selectedProvider !== ""}
            disabled={availableIntegrationProviders.length === 0}
            onCheckedChange={checked => {
              if (checked) {
                onProviderChange(availableIntegrationProviders[0] ?? "");
                return;
              }

              onProviderChange("");
              onChange([]);
            }}
          />
        </div>
      </div>

      {selectedProvider !== "" ? (
        <FieldGroup className="gap-4 pt-2">
          <FieldSet>
            <FieldLegend variant="label">Providers</FieldLegend>
            <RadioGroup
              value={selectedProvider}
              onValueChange={value =>
                onProviderChange(value as IntegrationProvider)
              }
              className="w-full gap-2 sm:grid-cols-3"
            >
              {availableIntegrationProviders.map(provider => {
                const ProviderIcon = getIntegrationProviderIcon(provider);
                const providerFieldId = `address-integration-provider-${provider}`;

                return (
                  <label
                    key={provider}
                    htmlFor={providerFieldId}
                    className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md border border-border/80 px-3 py-2 text-sm transition-colors hover:bg-muted/45"
                  >
                    <RadioGroupItem id={providerFieldId} value={provider} />
                    <HugeiconsIcon
                      icon={ProviderIcon}
                      strokeWidth={1.9}
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 font-medium">
                      {INTEGRATION_PROVIDER_LABELS[provider]}
                    </span>
                    <Badge
                      className="ml-auto"
                      variant="outline"
                      aria-hidden="true"
                    >
                      {availableIntegrationsByProvider[provider]?.length}
                    </Badge>
                  </label>
                );
              })}
            </RadioGroup>
          </FieldSet>

          {selectedProvider ? (
            <FieldSet>
              <FieldLegend variant="label">Connections</FieldLegend>

              <ScrollArea className="mt-1 max-h-52 border-y border-border/70">
                <FieldGroup className="gap-0">
                  {selectedProviderIntegrations.map(integration => {
                    const checked = value.includes(integration.id);
                    const integrationFieldId = `address-integration-${integration.id}`;

                    return (
                      <Field
                        key={integration.id}
                        orientation="horizontal"
                        className="border-b border-border/70 py-2.5 last:border-b-0"
                      >
                        <Checkbox
                          id={integrationFieldId}
                          checked={checked}
                          className="mt-0.75! cursor-pointer"
                          onCheckedChange={nextChecked =>
                            onChange(
                              nextChecked
                                ? [...value, integration.id]
                                : value.filter(
                                    value => value !== integration.id
                                  )
                            )
                          }
                        />
                        <FieldContent className="min-w-0">
                          <FieldLabel
                            htmlFor={integrationFieldId}
                            className="w-full cursor-pointer"
                          >
                            {integration.name}
                          </FieldLabel>
                          <FieldDescription>
                            {"Send emails to "}
                            {
                              INTEGRATION_PROVIDER_LABELS[integration.provider]
                            }{" "}
                            {"("}
                            {getIntegrationConnectionSummary(integration)}
                            {")"}
                          </FieldDescription>
                        </FieldContent>
                      </Field>
                    );
                  })}
                </FieldGroup>
              </ScrollArea>
            </FieldSet>
          ) : null}
        </FieldGroup>
      ) : null}
    </Field>
  );
};
