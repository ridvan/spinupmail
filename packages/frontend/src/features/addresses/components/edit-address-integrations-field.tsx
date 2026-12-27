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
import type { useAvailableIntegrations } from "@/features/addresses/lib/address-integrations";
import {
  getIntegrationConnectionSummary,
  getIntegrationProviderIcon,
  INTEGRATION_PROVIDER_LABELS,
} from "@/features/addresses/lib/address-integrations";

type EditAddressIntegrationsFieldProps = {
  value: Array<string>;
  onChange: (integrationIds: Array<string>) => void;
  /** Empty while integrations are switched off. */
  provider: IntegrationProvider | "";
  onProviderChange: (provider: IntegrationProvider | "") => void;
  available: ReturnType<typeof useAvailableIntegrations>;
};

export const EditAddressIntegrationsField = ({
  value,
  onChange,
  provider: selectedProvider,
  onProviderChange,
  available: {
    availableIntegrations,
    availableIntegrationsByProvider,
    availableIntegrationProviders,
  },
}: EditAddressIntegrationsFieldProps) => {
  const selectedProviderIntegrations = selectedProvider
    ? (availableIntegrationsByProvider[selectedProvider] ?? [])
    : [];

  return (
    <Field className="sm:col-span-2">
      <FieldGroup className="gap-3">
        <Field className="rounded-lg border border-border/70 bg-background/70">
          <div className="flex items-center gap-3 px-3 py-3">
            <span className="flex items-center gap-2">
              <HugeiconsIcon
                icon={ConnectIcon}
                strokeWidth={1.9}
                className="size-4 text-muted-foreground"
              />
              <FieldTitle>Integrations</FieldTitle>
            </span>
            <div className="ml-auto flex items-center gap-2">
              <Badge variant="outline">
                {value.length}/{availableIntegrations.length}
              </Badge>
              <Switch
                aria-label="Enable integrations"
                checked={selectedProvider !== ""}
                disabled={availableIntegrationProviders.length === 0}
                onCheckedChange={checked => {
                  if (checked) {
                    onProviderChange(availableIntegrationProviders[0] ?? "");
                    // Keeps the shown selection from changing under the user
                    // if the address is reloaded.
                    onChange(value);
                    return;
                  }

                  onProviderChange("");
                  onChange([]);
                }}
              />
            </div>
          </div>

          {selectedProvider !== "" ? (
            <div className="border-t border-border/70 px-3 py-3">
              <FieldGroup className="gap-4">
                <FieldSet>
                  <FieldLegend variant="label">Providers</FieldLegend>
                  <RadioGroup
                    value={selectedProvider}
                    onValueChange={value =>
                      onProviderChange(value as IntegrationProvider)
                    }
                    className="sm:grid-cols-2"
                  >
                    {availableIntegrationProviders.map(provider => {
                      const ProviderIcon = getIntegrationProviderIcon(provider);
                      const providerFieldId = `edit-address-integration-provider-${provider}`;

                      return (
                        <Field key={provider}>
                          <FieldLabel htmlFor={providerFieldId}>
                            <Field
                              orientation="horizontal"
                              className="items-center"
                            >
                              <RadioGroupItem
                                id={providerFieldId}
                                value={provider}
                                className="mt-0.75!"
                              />
                              <FieldContent className="min-w-0">
                                <span className="flex items-center gap-2 text-sm font-medium">
                                  <HugeiconsIcon
                                    icon={ProviderIcon}
                                    strokeWidth={1.9}
                                    className="size-4 text-muted-foreground"
                                  />
                                  {INTEGRATION_PROVIDER_LABELS[provider]}
                                </span>
                              </FieldContent>
                              <Badge variant="outline" aria-hidden="true">
                                {
                                  availableIntegrationsByProvider[provider]
                                    ?.length
                                }
                              </Badge>
                            </Field>
                          </FieldLabel>
                        </Field>
                      );
                    })}
                  </RadioGroup>
                </FieldSet>

                {selectedProvider ? (
                  <FieldSet>
                    <FieldLegend variant="label">Connections</FieldLegend>
                    <div className="rounded-lg border border-border/60 bg-background/20">
                      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-3">
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <HugeiconsIcon
                            icon={getIntegrationProviderIcon(selectedProvider)}
                            strokeWidth={1.9}
                            className="size-4 text-muted-foreground"
                          />
                          {INTEGRATION_PROVIDER_LABELS[selectedProvider]}
                        </span>
                        <Badge variant="outline">
                          {
                            selectedProviderIntegrations.filter(integration =>
                              value.includes(integration.id)
                            ).length
                          }
                          /{selectedProviderIntegrations.length}
                        </Badge>
                      </div>

                      <ScrollArea className="max-h-56">
                        <FieldGroup className="gap-2 p-3">
                          {selectedProviderIntegrations.map(integration => {
                            const checked = value.includes(integration.id);
                            const integrationFieldId = `edit-address-integration-${integration.id}`;

                            return (
                              <Field
                                key={integration.id}
                                orientation="horizontal"
                                className="rounded-lg border border-border/60 bg-background/30 px-3 py-2.5"
                              >
                                <Checkbox
                                  id={integrationFieldId}
                                  checked={checked}
                                  className="mt-0.75! cursor-pointer"
                                  onCheckedChange={nextChecked => {
                                    const nextIntegrationIds = nextChecked
                                      ? [
                                          ...value.filter(
                                            value => value !== integration.id
                                          ),
                                          integration.id,
                                        ]
                                      : value.filter(
                                          value => value !== integration.id
                                        );

                                    return onChange(nextIntegrationIds);
                                  }}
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
                                      INTEGRATION_PROVIDER_LABELS[
                                        integration.provider
                                      ]
                                    }{" "}
                                    {"("}
                                    {getIntegrationConnectionSummary(
                                      integration
                                    )}
                                    {")"}
                                  </FieldDescription>
                                </FieldContent>
                              </Field>
                            );
                          })}
                        </FieldGroup>
                      </ScrollArea>
                    </div>
                  </FieldSet>
                ) : null}
              </FieldGroup>
            </div>
          ) : null}
        </Field>
      </FieldGroup>
    </Field>
  );
};
