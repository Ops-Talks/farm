/**
 * Public types and raw API response shapes for the Kubernetes discovery service.
 */
export interface KubernetesWorkload {
  name: string;
  namespace: string;
  replicas: number;
  readyReplicas: number;
  image: string;
  labels: Record<string, string>;
}

/**
 * Represents a Kubernetes Custom Resource Definition discovered in the cluster.
 */
export interface CrdResource {
  /** Full CRD name, e.g. "rollouts.argoproj.io" */
  name: string;
  /** API group, e.g. "argoproj.io" */
  group: string;
  /** Served API version, e.g. "v1alpha1" */
  version: string;
  /** Scope: "Namespaced" or "Cluster" */
  scope: string;
  /** Kind name, e.g. "Rollout" */
  kind: string;
  /** Human-readable display name derived from the well-known operator map */
  displayTemplate: string;
}

/**
 * Represents an OLM-managed operator discovered via ClusterServiceVersion resources.
 */
export interface OperatorInfo {
  /** CSV name, e.g. "prometheus-operator.v0.65.1" */
  name: string;
  /** Human-readable display name from the CSV spec */
  displayName: string;
  /** Semantic version string */
  version: string;
  /** Namespace where the CSV is installed */
  namespace: string;
  /** CSV phase: "Succeeded" | "Failed" | "Pending" | "InstallReady" | "Replacing" | "Deleting" | "Unknown" */
  phase: string;
  /** Short description from the CSV spec */
  description: string;
  /** Base64-encoded icon data URI (optional) */
  icon?: string;
  /** Provider name from the CSV spec (optional) */
  provider?: string;
  /** ISO-8601 creation timestamp */
  createdAt: string;
  /** CRDs owned by this operator */
  customResourceDefinitions: Array<{
    name: string;
    version: string;
    kind: string;
    description: string;
  }>;
}

/**
 * Represents a single instance of a custom resource managed by an operator.
 */
export interface CustomResourceInstance {
  /** Resource name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Resource kind, e.g. "Prometheus" */
  kind: string;
  /** Full API version, e.g. "monitoring.coreos.com/v1" */
  apiVersion: string;
  /** Arbitrary status fields from the resource (optional) */
  status?: Record<string, unknown>;
  /** Standard Kubernetes conditions array (optional) */
  conditions?: Array<{
    type: string;
    status: string;
    reason?: string;
    message?: string;
    lastTransitionTime?: string;
  }>;
  /** ISO-8601 creation timestamp */
  createdAt: string;
}

/**
 * Container runtime information for a Kubernetes node.
 */
export interface NodeRuntimeInfo {
  /** Node name */
  nodeName: string;
  /** Runtime name, e.g. "containerd", "cri-o", "docker" */
  runtimeName: string;
  /** Runtime version string */
  runtimeVersion: string;
  /** Kernel version reported by the node */
  kernelVersion: string;
  /** OS image description */
  osImage: string;
  /** CPU architecture, e.g. "amd64", "arm64" */
  architecture: string;
}

/**
 * CRI-O storage metrics for a specific node.
 */
export interface CrioStorageMetrics {
  /** Node name */
  nodeName: string;
  /** Whether CRI-O metrics are available on this node */
  available: boolean;
  /** Number of image layers cached on the node (optional) */
  imageLayers?: number;
  /** Cache hit rate percentage (optional) */
  cacheHitRate?: number;
  /** Total storage usage in bytes (optional) */
  storageUsageBytes?: number;
}

/**
 * Represents the status of an Argo Rollout custom resource.
 */
export interface ArgoRolloutStatus {
  /** Rollout name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /**
   * Rollout phase.
   * Possible values: "Healthy" | "Degraded" | "Paused" | "Progressing" | "Unknown"
   */
  phase: string;
  /** Optional human-readable status message */
  message?: string;
  /** Canary weight percentage (0–100) when using the canary strategy */
  canaryWeight?: number;
  /** Active revision hash when using the blue-green strategy */
  blueGreenActive?: string;
  /** Preview revision hash when using the blue-green strategy */
  blueGreenPreview?: string;
  /** Results from any linked AnalysisRun objects */
  analysisRunResults?: Array<{ name: string; phase: string; message?: string }>;
  /** ISO-8601 timestamp of the last observed status change */
  updatedAt: string;
}

/**
 * Information about a single Dragonfly component pod group.
 */
export interface DragonflyComponentInfo {
  /** Component role: "manager" | "scheduler" | "dfdaemon" */
  component: "manager" | "scheduler" | "dfdaemon";
  /** Kubernetes namespace */
  namespace: string;
  /** Container image version extracted from the pod spec */
  version: string;
  /** Number of ready replicas */
  readyReplicas: number;
  /** Total desired replicas */
  totalReplicas: number;
  /** Workload kind: "Deployment" | "DaemonSet" */
  workloadKind: "Deployment" | "DaemonSet";
}

/**
 * Overall Dragonfly installation status.
 */
export interface DragonflyInstallStatus {
  /** Overall health: "not-installed" | "degraded" | "healthy" */
  status: "not-installed" | "degraded" | "healthy";
  /** Dragonfly version (from the first component found), or null when not installed */
  version: string | null;
  /** Detected components */
  components: DragonflyComponentInfo[];
}

/**
 * P2P task counters and peer metrics scraped from the Dragonfly Manager.
 */
export interface DragonflyTaskMetrics {
  /** Total P2P pull tasks since startup */
  totalTasks: number;
  /** Succeeded tasks */
  succeededTasks: number;
  /** Failed tasks */
  failedTasks: number;
  /** Currently active (in-progress) tasks */
  activeTasks: number;
  /** Total active peers across all tasks */
  totalPeers: number;
}

/**
 * A single recent P2P pull task scraped from Dragonfly metrics.
 */
export interface DragonflyTask {
  /** Image reference, e.g. "docker.io/library/nginx:latest" */
  image: string;
  /** Number of peers involved in this pull */
  peerCount: number;
  /** Bytes transferred via P2P */
  bytesTransferred: number;
  /** Ratio of P2P bytes to total bytes (0–1) */
  accelerationRatio: number;
  /** Duration in seconds */
  durationSeconds: number;
  /** Task status: "succeeded" | "failed" | "running" */
  status: "succeeded" | "failed" | "running";
}

/**
 * An active Dragonfly peer node.
 */
export interface DragonflyPeer {
  /** Peer identifier */
  peerId: string;
  /** Peer IP address */
  ip: string;
  /** Peer status: "active" | "idle" */
  status: "active" | "idle";
  /** Number of active tasks on this peer */
  taskCount: number;
}

// ---------------------------------------------------------------------------
// Flux GitOps interfaces (FARM-E61)
// ---------------------------------------------------------------------------

/**
 * Information about a single Flux controller deployment.
 */
export interface FluxControllerInfo {
  /** Controller name, e.g. "source-controller" */
  name: string;
  /** Kubernetes namespace where the controller is running */
  namespace: string;
  /** Whether the controller has at least one ready replica */
  ready: boolean;
  /** Container image tag extracted from the deployment spec */
  version: string;
}

/**
 * Overall Flux v2 installation status.
 */
export interface FluxInstallStatus {
  /** Whether at least one Flux controller is ready */
  installed: boolean;
  /** Per-controller status descriptors */
  controllers: FluxControllerInfo[];
}

/**
 * A Flux Kustomization custom resource.
 */
export interface FluxKustomization {
  /** Resource name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Path within the source repository */
  path: string;
  /** Whether the Ready condition is True */
  ready: boolean;
  /** Whether reconciliation is suspended */
  suspended: boolean;
  /** Last revision that was successfully applied */
  lastAppliedRevision: string | null;
  /** Source reference in the form "Kind/name" */
  sourceRef: string | null;
  /** Human-readable message from the Ready condition */
  readyConditionMessage: string | null;
}

/**
 * A Flux HelmRelease custom resource.
 */
export interface FluxHelmRelease {
  /** Resource name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Helm chart name */
  chartName: string;
  /** Helm chart version constraint, or null when not specified */
  chartVersion: string | null;
  /** Whether the Ready condition is True */
  ready: boolean;
  /** Whether reconciliation is suspended */
  suspended: boolean;
  /** Last revision that was successfully applied */
  lastAppliedRevision: string | null;
  /** Human-readable message from the Ready condition */
  readyConditionMessage: string | null;
}

/**
 * A Flux GitRepository or OCIRepository source resource.
 */
export interface FluxSource {
  /** Source kind */
  kind: "GitRepository" | "OCIRepository";
  /** Resource name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Repository URL */
  url: string;
  /** Branch name (GitRepository only), or null for OCIRepository */
  branch: string | null;
  /** Last fetched commit or digest from the artifact status */
  lastFetchedCommit: string | null;
  /** Whether the Ready condition is True */
  ready: boolean;
  /** Human-readable message from the Ready condition */
  readyConditionMessage: string | null;
}

// ---------------------------------------------------------------------------
// KEDA Autoscaling (FARM-E62)
// ---------------------------------------------------------------------------

/**
 * Installation status of the KEDA autoscaler in the cluster.
 */
export interface KedaInstallStatus {
  /** Whether the KEDA operator is installed and ready */
  installed: boolean;
  /** KEDA version extracted from the operator image tag */
  version: string;
}

/**
 * Describes a single trigger attached to a KEDA ScaledObject.
 */
export interface KedaScaledObjectTrigger {
  /** Trigger type, e.g. "kafka", "prometheus", "redis" */
  type: string;
  /** Trigger-specific metadata key/value pairs */
  metadata: Record<string, string>;
}

/**
 * Represents a KEDA ScaledObject resource discovered in the cluster.
 */
export interface KedaScaledObject {
  /** ScaledObject name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Name of the target Deployment/StatefulSet, or null when unresolved */
  targetDeployment: string | null;
  /** Kind of the scale target (e.g. "Deployment", "StatefulSet"), or null */
  targetKind: string | null;
  /** Minimum replica count configured on the ScaledObject */
  minReplicaCount: number;
  /** Maximum replica count configured on the ScaledObject */
  maxReplicaCount: number;
  /** Whether the Ready condition is True */
  ready: boolean;
  /** Whether the Active condition is True (at least one trigger is firing) */
  active: boolean;
  /** Whether the ScaledObject is paused via the autoscaling.keda.sh/paused annotation */
  paused: boolean;
  /** Current replica count reported by KEDA */
  currentReplicas: number;
  /** Desired replica count computed by KEDA */
  desiredReplicas: number;
  /** Type of the first trigger, e.g. "kafka" */
  scalerType: string;
  /** All trigger descriptors attached to this ScaledObject */
  triggers: KedaScaledObjectTrigger[];
}

/**
 * Represents a KEDA ScaledJob resource discovered in the cluster.
 */
export interface KedaScaledJob {
  /** ScaledJob name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Job template name from the job template metadata, or null when absent */
  jobTemplateName: string | null;
  /** Minimum replica count */
  minReplicaCount: number;
  /** Maximum replica count */
  maxReplicaCount: number;
  /** Whether the Ready condition is True */
  ready: boolean;
}

/**
 * Raw shape of an Argo Rollout object returned by the CustomObjectsApi.
 * Only the fields consumed by this service are declared; additional cluster
 * fields are captured by the index signature.
 */
export interface RawArgoRollout {
  metadata?: { name?: string; namespace?: string };
  status?: {
    phase?: string;
    message?: string;
    canary?: {
      weights?: { canary?: { weight?: number } };
    };
    blueGreen?: {
      activeSelector?: string;
      previewSelector?: string;
    };
    canaryStatus?: {
      currentStepAnalysisRunStatus?: {
        name: string;
        phase: string;
        message?: string;
      };
    };
  };
  [key: string]: unknown;
}

/**
 * Raw list response from the CustomObjectsApi for Rollout resources.
 */
export interface RawRolloutList {
  items?: RawArgoRollout[];
  [key: string]: unknown;
}
/**
 * Raw shape of an OLM ClusterServiceVersion returned by the CustomObjectsApi.
 */
export interface RawClusterServiceVersion {
  metadata?: {
    name?: string;
    namespace?: string;
    creationTimestamp?: string;
  };
  spec?: {
    displayName?: string;
    description?: string;
    version?: string;
    icon?: Array<{ base64data?: string; mediatype?: string }>;
    provider?: { name?: string };
    customresourcedefinitions?: {
      owned?: Array<{
        name?: string;
        version?: string;
        kind?: string;
        description?: string;
      }>;
    };
  };
  status?: {
    phase?: string;
  };
  [key: string]: unknown;
}

/**
 * Raw list response from the CustomObjectsApi for ClusterServiceVersion resources.
 */
export interface RawCsvList {
  items?: RawClusterServiceVersion[];
  [key: string]: unknown;
}
