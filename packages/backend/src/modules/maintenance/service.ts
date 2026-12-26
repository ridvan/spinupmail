import { pruneOperationalEvents } from "@/modules/admin/operational-events";
import { deleteExpiredExtensionHandoffs } from "@/modules/extension/service";
import { failStalledIntegrationDispatches } from "@/modules/integrations/dispatch";
import { purgeExpiredAddresses } from "./expired-addresses";

const tasks: Array<
  [name: string, run: (env: CloudflareBindings) => Promise<unknown>]
> = [
  ["prune operational events", pruneOperationalEvents],
  ["fail stalled integration dispatches", failStalledIntegrationDispatches],
  ["delete expired extension handoffs", deleteExpiredExtensionHandoffs],
  ["purge expired addresses", purgeExpiredAddresses],
];

/** Runs every hourly task; one failing does not stop the others. */
export const runScheduledMaintenance = async (env: CloudflareBindings) => {
  for (const [name, run] of tasks) {
    try {
      await run(env);
    } catch (error) {
      console.error(`[maintenance] Failed to ${name}`, { error });
    }
  }
};
