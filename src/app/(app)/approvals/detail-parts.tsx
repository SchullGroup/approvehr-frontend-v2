import type { FrameProps } from "@/components/queue/detail-parts";
import type { QueueItem } from "@/lib/workflows/queue";

export * from "@/components/queue/detail-parts";

export type DetailProps = FrameProps & { item: QueueItem };
