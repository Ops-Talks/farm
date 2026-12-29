import "../../config/preload-env.ts";

export interface KubernetesCronExpressions {
  annotationSync: string;
  rolloutPoll: string;
  fluxReconciliationPoll: string;
}

export const KUBERNETES_CRON_DEFAULTS: KubernetesCronExpressions = {
  annotationSync: "*/5 * * * *",
  rolloutPoll: "*/60 * * * * *",
  fluxReconciliationPoll: "*/5 * * * *",
};

/**
 * Resolves Kubernetes cron expressions from environment variables with
 * conservative defaults (5-minute annotation/Flux sync, 60-second rollout
 * polling) that reduce cluster API load compared with the previous 30/60s
 * defaults.
 */
export function getKubernetesCronExpressions(
  env: NodeJS.ProcessEnv = process.env,
): KubernetesCronExpressions {
  return {
    annotationSync:
      env.KUBERNETES_ANNOTATION_SYNC_CRON?.trim() ||
      KUBERNETES_CRON_DEFAULTS.annotationSync,
    rolloutPoll:
      env.KUBERNETES_ROLLOUT_POLL_CRON?.trim() ||
      KUBERNETES_CRON_DEFAULTS.rolloutPoll,
    fluxReconciliationPoll:
      env.KUBERNETES_FLUX_POLL_CRON?.trim() ||
      KUBERNETES_CRON_DEFAULTS.fluxReconciliationPoll,
  };
}
