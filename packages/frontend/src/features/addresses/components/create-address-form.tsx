import { useForm } from "@tanstack/react-form";
import { Cancel01Icon, Delete02Icon, ShuffleIcon } from "@/lib/hugeicons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SendIcon } from "@/components/ui/send";
import type { SendIconHandle } from "@/components/ui/send";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DomainTagsInput } from "@/features/addresses/components/address-form-fields";
import {
  formatForcedLocalPartPrefix,
  getCustomLocalPartMaxLength,
} from "@/features/addresses/lib/forced-local-part-prefix";
import {
  ADDRESS_LOCAL_PART_MAX_LENGTH,
  ADDRESS_TTL_MAX_MINUTES,
  DEFAULT_MAX_RECEIVED_EMAILS_PER_ADDRESS,
  normalizeDomainToken,
  uniqueDomains,
} from "@/features/addresses/schemas/address-form";
import { useCreateAddressMutation } from "@/features/addresses/hooks/use-addresses";
import { toFieldErrors } from "@/lib/forms/to-field-errors";
import type {
  IntegrationProvider,
  OrganizationIntegrationSummary,
} from "@/lib/api";
import {
  createAddressSchema,
  getNormalizedSelectedDomain,
  getSingleAvailableDomain,
} from "@/features/addresses/schemas/create-address-form";
import type { CreateAddressFormValues } from "@/features/addresses/schemas/create-address-form";
import { generateRandomLocalPart } from "@/features/addresses/lib/random-local-part";
import { useAvailableIntegrations } from "@/features/addresses/lib/address-integrations";
import { CreateAddressIntegrationsField } from "@/features/addresses/components/create-address-integrations-field";

type CreateAddressFormProps = {
  domains: Array<string>;
  isDomainsLoading?: boolean;
  forcedLocalPartPrefix?: string | null;
  maxReceivedEmailsPerAddress?: number;
  maxReceivedEmailsPerOrganization?: number;
  canManageIntegrations?: boolean;
  integrations?: Array<OrganizationIntegrationSummary>;
};

const copyCreatedAddress = async (address: string) => {
  try {
    await navigator.clipboard.writeText(address);
    toast.success("Address copied.");
  } catch {
    toast.error("Could not copy address. Copy it manually.");
  }
};

export const CreateAddressForm = ({
  domains,
  isDomainsLoading = false,
  forcedLocalPartPrefix = null,
  maxReceivedEmailsPerAddress = DEFAULT_MAX_RECEIVED_EMAILS_PER_ADDRESS,
  canManageIntegrations = false,
  integrations = [],
}: CreateAddressFormProps) => {
  const resolvedMaxReceivedEmailsPerAddress =
    maxReceivedEmailsPerAddress ?? DEFAULT_MAX_RECEIVED_EMAILS_PER_ADDRESS;
  const createMutation = useCreateAddressMutation();
  const sendIconRef = useRef<SendIconHandle>(null);
  const [selectedIntegrationProvider, setSelectedIntegrationProvider] =
    useState<IntegrationProvider | "">("");
  const availableDomains = useMemo(() => uniqueDomains(domains), [domains]);
  const available = useAvailableIntegrations(integrations);
  const { availableIntegrationsByProvider, availableIntegrationIds } =
    available;
  const resolvedSelectedIntegrationProvider =
    selectedIntegrationProvider &&
    availableIntegrationsByProvider[selectedIntegrationProvider]?.length
      ? selectedIntegrationProvider
      : "";
  const defaultDomain = availableDomains[0] ?? "";
  const localPartMaxLength = getCustomLocalPartMaxLength(
    ADDRESS_LOCAL_PART_MAX_LENGTH,
    forcedLocalPartPrefix
  );
  const forcedLocalPartPrefixText = forcedLocalPartPrefix
    ? formatForcedLocalPartPrefix(forcedLocalPartPrefix)
    : null;
  const isLocalPartInputDisabled = localPartMaxLength === 0;

  const defaultValues: CreateAddressFormValues = {
    localPart: "",
    ttlMinutes: undefined,
    domain: defaultDomain,
    allowedFromDomains: [],
    integrationIds: [],
    maxReceivedEmailCount: resolvedMaxReceivedEmailsPerAddress,
    maxReceivedEmailAction: "",
    acceptedRiskNotice: false,
  };

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: createAddressSchema(
        availableDomains,
        localPartMaxLength,
        resolvedMaxReceivedEmailsPerAddress
      ),
    },
    onSubmit: async ({ value }) => {
      const normalizedDomain = getNormalizedSelectedDomain(value.domain);
      const selectedDomain =
        normalizedDomain ||
        getSingleAvailableDomain(availableDomains) ||
        undefined;
      const allowedFromDomains = uniqueDomains(value.allowedFromDomains);
      const selectedIntegrationIds = value.integrationIds.filter(
        integrationId => availableIntegrationIds.has(integrationId)
      );
      const createAddressToast = toast.promise(
        createMutation.mutateAsync({
          localPart: value.localPart.trim(),
          ttlMinutes: value.ttlMinutes,
          domain: selectedDomain,
          allowedFromDomains:
            allowedFromDomains.length > 0 ? allowedFromDomains : undefined,
          integrationSubscriptions: canManageIntegrations
            ? selectedIntegrationIds.map(integrationId => ({
                integrationId,
                eventType: "email.received" as const,
              }))
            : undefined,
          maxReceivedEmailCount:
            value.maxReceivedEmailCount ?? resolvedMaxReceivedEmailsPerAddress,
          maxReceivedEmailAction:
            value.maxReceivedEmailAction === ""
              ? undefined
              : value.maxReceivedEmailAction,
          acceptedRiskNotice: value.acceptedRiskNotice,
        }),
        {
          loading: "Creating address...",
          success: createdAddress => ({
            message: "Address created.",
            action: createdAddress?.address
              ? {
                  label: "Copy address",
                  onClick: () => {
                    void copyCreatedAddress(createdAddress.address);
                  },
                }
              : undefined,
          }),
          error: error =>
            error instanceof Error ? error.message : "Unable to create address",
        }
      );
      try {
        await createAddressToast.unwrap();
      } catch {
        return;
      }

      setSelectedIntegrationProvider("");
      form.reset({
        ...form.state.values,
        localPart: "",
        ttlMinutes: undefined,
        allowedFromDomains: [],
        integrationIds: [],
        maxReceivedEmailCount: resolvedMaxReceivedEmailsPerAddress,
        maxReceivedEmailAction: "",
      });
    },
  });

  const hasSubmitAttempted = form.state.submissionAttempts > 0;

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={event => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <FieldGroup className="gap-5">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.15fr)_auto_minmax(0,0.85fr)] md:items-start">
          <form.Field name="localPart">
            {field => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="address-local-part">Username</FieldLabel>
                  <InputGroup>
                    {forcedLocalPartPrefixText ? (
                      <InputGroupAddon>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <span className="inline-flex cursor-help" />
                            }
                          >
                            <InputGroupText>
                              {forcedLocalPartPrefixText}
                            </InputGroupText>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={6}>
                            Addresses created here always start with{" "}
                            {forcedLocalPartPrefixText}
                          </TooltipContent>
                        </Tooltip>
                      </InputGroupAddon>
                    ) : null}
                    <InputGroupInput
                      id="address-local-part"
                      name={field.name}
                      value={field.state.value}
                      maxLength={localPartMaxLength || undefined}
                      onBlur={field.handleBlur}
                      onChange={event => field.handleChange(event.target.value)}
                      placeholder="support"
                      disabled={isLocalPartInputDisabled}
                      aria-invalid={isInvalid}
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        variant="outline"
                        size="xs"
                        className="cursor-pointer border-none bg-transparent! uppercase tracking-[0.08em]"
                        aria-label="Generate random username"
                        title="Generate random username"
                        disabled={isLocalPartInputDisabled}
                        onClick={() =>
                          field.handleChange(
                            generateRandomLocalPart(
                              field.state.value,
                              localPartMaxLength
                            )
                          )
                        }
                      >
                        <HugeiconsIcon
                          icon={ShuffleIcon}
                          strokeWidth={1.8}
                          className="size-3.5"
                        />
                        <span className="text-[10px] font-mono">RANDOM</span>
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                  {isInvalid ? (
                    <FieldError
                      errors={toFieldErrors(field.state.meta.errors)}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>

          <div aria-hidden="true" className="hidden md:flex md:flex-col">
            <div className="h-3.5" />
            <span className="mt-3.5 inline-flex h-8 items-center justify-center px-1 text-sm font-semibold text-muted-foreground">
              @
            </span>
          </div>

          <form.Field name="domain">
            {field => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;
              const selectedValue =
                getNormalizedSelectedDomain(field.state.value) || "";
              const isDomainSelectDisabled =
                isDomainsLoading || availableDomains.length === 0;

              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="address-domain">Domain</FieldLabel>
                  {isDomainsLoading ? (
                    <Select disabled value="">
                      <SelectTrigger
                        id="address-domain"
                        name={field.name}
                        className="h-10 w-full cursor-not-allowed"
                        aria-invalid={isInvalid}
                      >
                        <Skeleton className="h-4 w-2/3 rounded-sm" />
                      </SelectTrigger>
                    </Select>
                  ) : availableDomains.length <= 1 ? (
                    <Input
                      id="address-domain"
                      disabled
                      value={defaultDomain}
                      aria-invalid={isInvalid}
                    />
                  ) : (
                    <Select
                      disabled={isDomainSelectDisabled}
                      value={selectedValue}
                      onValueChange={value =>
                        field.handleChange(normalizeDomainToken(value ?? ""))
                      }
                    >
                      <SelectTrigger
                        id="address-domain"
                        name={field.name}
                        onBlur={field.handleBlur}
                        className="h-10 w-full cursor-pointer disabled:cursor-not-allowed"
                        aria-invalid={isInvalid}
                      >
                        <SelectValue placeholder="Select domain" />
                      </SelectTrigger>
                      <SelectContent align="start">
                        {availableDomains.map(domain => (
                          <SelectItem key={domain} value={domain}>
                            {domain}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {availableDomains.length === 0 && !isDomainsLoading ? (
                    <FieldDescription>
                      No domains configured on the backend.
                    </FieldDescription>
                  ) : null}
                  {isInvalid ? (
                    <FieldError
                      errors={toFieldErrors(field.state.meta.errors)}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <form.Field name="ttlMinutes">
            {field => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="address-ttl">TTL (minutes)</FieldLabel>
                  <Input
                    id="address-ttl"
                    name={field.name}
                    type="number"
                    min={1}
                    max={ADDRESS_TTL_MAX_MINUTES}
                    step={1}
                    value={field.state.value ?? ""}
                    onBlur={field.handleBlur}
                    onChange={event => {
                      const value = event.target.value;
                      field.handleChange(
                        value === "" ? undefined : Number(value)
                      );
                    }}
                    placeholder="0"
                    aria-invalid={isInvalid}
                  />
                  {isInvalid ? (
                    <FieldError
                      errors={toFieldErrors(field.state.meta.errors)}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="allowedFromDomains">
            {field => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="address-allowed-from-domains">
                    Allowed sender domains
                  </FieldLabel>
                  <DomainTagsInput
                    id="address-allowed-from-domains"
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    isInvalid={isInvalid}
                    placeholder="gmail.com (accept only from Gmail)"
                  />
                  {isInvalid ? (
                    <FieldError
                      errors={toFieldErrors(field.state.meta.errors)}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>
        </div>

        {canManageIntegrations ? (
          <form.Field name="integrationIds">
            {field => (
              <CreateAddressIntegrationsField
                value={field.state.value}
                onChange={field.handleChange}
                provider={resolvedSelectedIntegrationProvider}
                onProviderChange={setSelectedIntegrationProvider}
                available={available}
              />
            )}
          </form.Field>
        ) : null}

        <FieldSet className="border-t border-border/70 pt-4">
          <FieldLegend variant="label">Inbox Limits</FieldLegend>
          <div className="grid gap-3 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <form.Field name="maxReceivedEmailCount">
              {field => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor="address-max-received-email-count">
                      Max stored emails
                    </FieldLabel>
                    <Input
                      id="address-max-received-email-count"
                      name={field.name}
                      type="number"
                      min={1}
                      max={resolvedMaxReceivedEmailsPerAddress}
                      step={1}
                      value={field.state.value ?? ""}
                      onBlur={field.handleBlur}
                      onChange={event => {
                        const value = event.target.value;
                        field.handleChange(
                          value === "" ? undefined : Number(value)
                        );
                      }}
                      placeholder={`Up to ${resolvedMaxReceivedEmailsPerAddress.toLocaleString()}`}
                      aria-invalid={isInvalid}
                    />
                    {isInvalid ? (
                      <FieldError
                        errors={toFieldErrors(field.state.meta.errors)}
                      />
                    ) : null}
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="maxReceivedEmailAction">
              {field => {
                const isInvalid =
                  (field.state.meta.isTouched || hasSubmitAttempted) &&
                  !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel>When limit is reached</FieldLabel>
                    <RadioGroup
                      value={field.state.value}
                      className="grid gap-2 sm:grid-cols-2"
                      onValueChange={value =>
                        field.handleChange(
                          (value ?? "") as "cleanAll" | "dropNew" | ""
                        )
                      }
                      onBlur={() => field.handleBlur()}
                      aria-invalid={isInvalid}
                    >
                      <label
                        htmlFor="address-max-received-action-clean-all"
                        className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md border border-border/80 px-3 py-2 text-sm transition-colors hover:bg-muted/45"
                      >
                        <RadioGroupItem
                          id="address-max-received-action-clean-all"
                          value="cleanAll"
                        />
                        <HugeiconsIcon
                          icon={Delete02Icon}
                          strokeWidth={2}
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="flex flex-col leading-tight">
                          <span className="font-medium">Delete all</span>
                        </span>
                      </label>
                      <label
                        htmlFor="address-max-received-action-drop-new"
                        className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md border border-border/80 px-3 py-2 text-sm transition-colors hover:bg-muted/45"
                      >
                        <RadioGroupItem
                          id="address-max-received-action-drop-new"
                          value="dropNew"
                        />
                        <HugeiconsIcon
                          icon={Cancel01Icon}
                          strokeWidth={2}
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="flex flex-col leading-tight -ml-0.5">
                          <span className="font-medium">Drop new</span>
                        </span>
                      </label>
                    </RadioGroup>
                    {isInvalid ? (
                      <FieldError
                        errors={toFieldErrors(field.state.meta.errors)}
                      />
                    ) : null}
                  </Field>
                );
              }}
            </form.Field>
          </div>
        </FieldSet>

        <form.Field name="acceptedRiskNotice">
          {field => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid;

            return (
              <Field data-invalid={isInvalid}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
                    <Checkbox
                      checked={field.state.value}
                      className="cursor-pointer"
                      id="address-legal-acknowledgement"
                      name={field.name}
                      onBlur={field.handleBlur}
                      onCheckedChange={checked => field.handleChange(checked)}
                      aria-invalid={isInvalid}
                    />
                    <span>
                      <label htmlFor="address-legal-acknowledgement">
                        I agree to the
                      </label>{" "}
                      <Link
                        className="underline underline-offset-4"
                        target="_blank"
                        to="/terms"
                      >
                        Terms of Service
                      </Link>{" "}
                      and{" "}
                      <Link
                        className="underline underline-offset-4"
                        target="_blank"
                        to="/privacy"
                      >
                        Privacy Policy
                      </Link>
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    disabled={
                      createMutation.isPending || isLocalPartInputDisabled
                    }
                    type="submit"
                    className="w-fit cursor-pointer"
                    onMouseEnter={() => {
                      sendIconRef.current?.startAnimation();
                    }}
                    onMouseLeave={() => {
                      sendIconRef.current?.stopAnimation();
                    }}
                  >
                    <SendIcon
                      ref={sendIconRef}
                      size={16}
                      className="mt-px shrink-0"
                      aria-hidden="true"
                    />
                    {createMutation.isPending
                      ? "Creating..."
                      : "Create address"}
                  </Button>
                </div>
                {isInvalid ? (
                  <FieldError errors={toFieldErrors(field.state.meta.errors)} />
                ) : null}
              </Field>
            );
          }}
        </form.Field>
      </FieldGroup>
    </form>
  );
};
