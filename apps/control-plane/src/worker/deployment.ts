/**
 * The `request-deployment` step shared by provisioning and hosting switches (P8-13, PLATFORM.md
 * §4.1): checks a bundle can be made, then sends `deployment.requested` with a one-time bundle
 * link (10 minutes). The event never carries secrets; the owner's pipeline downloads the bundle.
 */
import { BundleError, bundleSource, createBundleLink } from "../deploy/bundle";
import { emitEvents } from "../webhooks";

import { PermanentError } from "./runner";
import type { JobRow, WorkerDependencies } from "./steps";

export async function requestDeployment(job: JobRow, deps: WorkerDependencies) {
  // Provisioning and switch jobs always name their customer.
  const customerId = String(job.customerId);
  try {
    const { product, publicUrl } = await bundleSource(deps.db, deps, customerId);
    const at = deps.now();
    const base = publicUrl.replace(/\/$/, "");
    const expiresAt = await deps.db.transaction(async (tx) => {
      const link = await createBundleLink(tx, { customerId, jobId: job.id }, at);
      await emitEvents(
        tx,
        [
          {
            type: "deployment.requested",
            productId: product.id,
            data: {
              customer: { id: customerId },
              release: product.currentRelease,
              bundleUrl: `${base}/v1/one-time/bundles/${link.token}`,
              expiresAt: link.expiresAt.toISOString(),
            },
          },
        ],
        at,
      );
      return link.expiresAt;
    });
    return {
      output: `deployment.requested sent (release ${String(product.currentRelease)}); the bundle link expires at ${expiresAt.toISOString()}.`,
    };
  } catch (error) {
    // Settings the owner must fix; retrying would not help.
    if (error instanceof BundleError) throw new PermanentError(error.message);
    throw error;
  }
}
