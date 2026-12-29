/**
 * Public types and raw API response shapes for Elastic Stack discovery.
 */

/**
 * Represents an ECK-managed Elasticsearch cluster discovered via the
 * elasticsearch.k8s.elastic.co/v1 CRD.
 */
export interface EckElasticsearch {
  /** Metadata name of the Elasticsearch resource */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Cluster health colour derived from status.health */
  health: "green" | "yellow" | "red" | "unknown";
  /** Elasticsearch version from spec.version */
  version: string;
  /** Number of available nodes from status.availableNodes */
  nodeCount: number;
  /** Always "eck" — identifies the discovery source */
  source: "eck";
}

/**
 * Represents an ECK-managed Kibana instance discovered via the
 * kibana.k8s.elastic.co/v1 CRD.
 */
export interface EckKibana {
  /** Metadata name of the Kibana resource */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** True when status.health is "green" */
  available: boolean;
  /** Kibana version from spec.version (optional) */
  version?: string;
  /** Always "eck" — identifies the discovery source */
  source: "eck";
}

/**
 * Represents an ECK-managed Beat instance discovered via the
 * beat.k8s.elastic.co/v1beta1 CRD.
 */
export interface EckBeat {
  /** Metadata name of the Beat resource */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** True when status.health is "green" */
  available: boolean;
  /** Beat version from spec.version (optional) */
  version?: string;
  /** Always "eck" — identifies the discovery source */
  source: "eck";
}

/**
 * Represents an ECK-managed Logstash instance discovered via the
 * logstash.k8s.elastic.co/v1alpha1 CRD.
 */
export interface EckLogstash {
  /** Metadata name of the Logstash resource */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Number of currently available nodes from status.availableNodes */
  readyReplicas: number;
  /** Desired node count from spec.count */
  desiredReplicas: number;
  /** Always "eck" — identifies the discovery source */
  source: "eck";
}

/**
 * Represents a Fluent Bit DaemonSet discovered via Kubernetes label selectors.
 * Fluent Bit may be labelled with either "app.kubernetes.io/name=fluent-bit"
 * or "k8s-app=fluent-bit" depending on the Helm chart variant used.
 */
export interface FluentBitDaemonSet {
  /** DaemonSet metadata.name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Total desired nodes from status.desiredNumberScheduled */
  desiredNodes: number;
  /** Number of ready nodes from status.numberReady */
  readyNodes: number;
  /** Nodes not yet ready (desiredNodes - readyNodes) */
  notReadyNodes: number;
  /** Name of the first ConfigMap volume referenced in the pod spec (optional) */
  configMapRef?: string;
  /** Always "helm" — identifies the discovery source */
  source: "helm";
}

/**
 * Represents a Fluentd DaemonSet discovered via the
 * "app.kubernetes.io/name=fluentd" label selector.
 */
export interface FluentdDaemonSet {
  /** DaemonSet metadata.name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Total desired nodes from status.desiredNumberScheduled */
  desiredNodes: number;
  /** Number of ready nodes from status.numberReady */
  readyNodes: number;
  /** Nodes not yet ready (desiredNodes - readyNodes) */
  notReadyNodes: number;
  /** Name of the first ConfigMap volume referenced in the pod spec (optional) */
  configMapRef?: string;
  /** Always "helm" — identifies the discovery source */
  source: "helm";
}

/**
 * Represents a Logstash Deployment discovered via the
 * "app.kubernetes.io/name=logstash" label selector.
 */
export interface LogstashDeployment {
  /** Deployment metadata.name */
  name: string;
  /** Kubernetes namespace */
  namespace: string;
  /** Desired replica count from spec.replicas */
  desiredReplicas: number;
  /** Ready replicas from status.readyReplicas */
  readyReplicas: number;
  /** Name of the first ConfigMap volume referenced in the pod spec (optional) */
  configMapRef?: string;
  /** Always "helm" — identifies the discovery source */
  source: "helm";
}

/**
 * Reachability status of an externally configured Elasticsearch cluster
 * probed via the _cluster/health HTTP endpoint.
 */
export interface ExternalElasticsearch {
  /** Whether the cluster health endpoint responded within the timeout */
  reachable: boolean;
  /** Cluster health colour returned by _cluster/health (optional) */
  clusterHealth?: "green" | "yellow" | "red";
  /**
   * Elasticsearch version — not available from _cluster/health; always
   * undefined in this implementation.
   */
  version?: string;
}

/**
 * Aggregated result returned by ElasticStackService.getAll().
 * Each sub-object degrades to empty collections on error.
 */
export interface ElasticStackResult {
  /** Resources managed by the Elastic Cloud on Kubernetes (ECK) operator */
  eck: {
    elasticsearch: EckElasticsearch[];
    kibana: EckKibana[];
    logstash: EckLogstash[];
    beats: EckBeat[];
  };
  /** In-cluster log forwarders / processors discovered via label selectors */
  inCluster: {
    fluentBit: FluentBitDaemonSet[];
    fluentd: FluentdDaemonSet[];
    logstash: LogstashDeployment[];
  };
  /** Externally configured Elasticsearch reachability probe result */
  external: ExternalElasticsearch;
}

// ---------------------------------------------------------------------------
// Raw API shapes (internal)
// ---------------------------------------------------------------------------

/** Minimal raw shape of any ECK custom resource list returned by CustomObjectsApi. */
export interface RawEckList {
  items?: Array<{
    metadata: { name: string; namespace?: string };
    spec?: Record<string, unknown>;
    status?: Record<string, unknown>;
  }>;
  [key: string]: unknown;
}
