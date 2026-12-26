import { pruneOperationalEvents } from "@/modules/admin/operational-events";
import { failStalledIntegrationDispatches } from "@/modules/integrations/dispatch";

const tasks: Array<
  [name: string, run: (env: CloudflareBindings) => Promise<unknown>]
> = [
  ["prune operational events", pruneOperationalEvents],
  ["fail stalled integration dispatches", failStalledIntegrationDispatches],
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
