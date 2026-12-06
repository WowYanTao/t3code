import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { ContextMenuSource } from "@t3tools/contracts";
import { ChevronDownIcon, ChevronsDownUpIcon, PlusIcon } from "lucide-react";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import { memo, type DragEvent } from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useUiStateStore } from "../../uiStateStore";
import { resolveSidebarFolderDot, resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const FOLDER_DOT_CLASS_NAME = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info",
} as const;

const FOLDER_DOT_LABEL = {
  attention: msg({ context: "project folder status, read after its name" })`, needs you`,
  failed: msg({ context: "project folder status, read after its name" })`, failed`,
  unread: msg({ context: "project folder status, read after its name" })`, done`,
  working: msg({ context: "project folder status, read after its name" })`, working`,
} as const;

const PROJECT_FOLDER_DRAG_MIME = "application/x-t3code-project-folder";

/** The folder's sidebar tree row; its thread rows name it as their parent. */
export function sidebarFolderRowId(projectKey: string) {
  return `folder:${projectKey}`;
}

/**
 * A project folder in the boring sidebar. It reads like a shelf header: a trailing
 * count and chevron, with the count only while closed and a status dot whenever hidden
 * threads need you.
 */
export const SidebarProjectFolderHeader = memo(function SidebarProjectFolderHeader(props: {
  group: SidebarProjectSnapshot;
  collapsed: boolean;
  canCollapseTail?: boolean;
  hiddenThreads: readonly EnvironmentThreadShell[];
  reorderable?: boolean;
  isDragging?: boolean;
  canDrop?: boolean;
  dropPlacement?: "before" | "after" | null;
  onDragStart?: (projectKey: string) => void;
  onDragHover?: (projectKey: string, placement: "before" | "after") => void;
  onDragLeave?: (projectKey: string) => void;
  onDrop?: (projectKey: string, placement: "before" | "after") => void;
  onDragEnd?: () => void;
  onToggle: (group: SidebarProjectSnapshot) => void;
  onCollapseTail?: (projectKey: string) => void;
  onNewThread: (group: SidebarProjectSnapshot) => void;
  onContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { group, collapsed, hiddenThreads } = props;
  const rowId = sidebarFolderRowId(group.projectKey);
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const hasHiddenThreads = hiddenThreads.length > 0;
  const dot = hasHiddenThreads
    ? resolveSidebarFolderDot(
        hiddenThreads.map((thread) => ({
          ...thread,
          lastVisitedAt: resolveThreadLastVisitedAt(
            thread.lastVisitedAt,
            localLastVisitedAtById[
              scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
            ],
          ),
        })),
      )
    : null;
  const resolveDropPlacement = (event: DragEvent<HTMLLIElement>): "before" | "after" => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY - rect.top < rect.height / 2 ? "before" : "after";
  };
  const hasCount = collapsed && hiddenThreads.length > 0;
  return (
    <li
      data-testid="sidebar-project-folder"
      draggable={props.reorderable === true}
      onDragStart={(event) => {
        if (!props.reorderable) return;
        event.dataTransfer.setData(PROJECT_FOLDER_DRAG_MIME, group.projectKey);
        event.dataTransfer.effectAllowed = "move";
        props.onDragStart?.(group.projectKey);
      }}
      onDragOver={(event) => {
        if (!props.canDrop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        props.onDragHover?.(group.projectKey, resolveDropPlacement(event));
      }}
      onDragLeave={(event) => {
        if (!props.canDrop) return;
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        props.onDragLeave?.(group.projectKey);
      }}
      onDrop={(event) => {
        if (!props.canDrop) return;
        event.preventDefault();
        props.onDrop?.(group.projectKey, resolveDropPlacement(event));
      }}
      onDragEnd={() => {
        props.onDragEnd?.();
      }}
      className={cn(
        "group/project-folder relative mt-2 list-none first:mt-0",
        !collapsed && "sticky top-0 z-10 bg-sidebar",
        props.isDragging && "opacity-50",
      )}
    >
      {props.dropPlacement === "before" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 -top-0.5 z-10 h-0.5 rounded-full bg-primary"
        />
      ) : null}
      {props.dropPlacement === "after" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 -bottom-0.5 z-10 h-0.5 rounded-full bg-primary"
        />
      ) : null}
      <button
        type="button"
        data-sidebar-row={rowId}
        aria-expanded={!collapsed}
        onClick={() => props.onToggle(group)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(
            group,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ProjectFavicon
          project={group}
          fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
          className="size-4 shrink-0"
        />
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-sm font-medium text-sidebar-foreground/90",
            !collapsed && props.canCollapseTail && "pr-6",
          )}
        >
          {group.displayName}
        </span>
        {dot ? (
          <span className={cn("size-1.5 shrink-0 rounded-full", FOLDER_DOT_CLASS_NAME[dot])}>
            <span className="sr-only">{m(FOLDER_DOT_LABEL[dot])}</span>
          </span>
        ) : null}
        {/* Widens to the new-thread button while it shows; empty, it also gives back its flex gap. */}
        <span
          className={cn(
            "flex min-w-0 shrink-0 justify-end group-hover/project-folder:min-w-4 group-has-[[data-sidebar-action-for]:focus]/project-folder:min-w-4 pointer-coarse:min-w-4",
            !hasCount &&
              "-ml-2.5 group-hover/project-folder:ml-0 group-has-[[data-sidebar-action-for]:focus]/project-folder:ml-0 pointer-coarse:ml-0",
          )}
        >
          {hasCount ? (
            <span className="text-xs tabular-nums text-sidebar-muted-foreground group-hover/project-folder:invisible group-has-[[data-sidebar-action-for]:focus]/project-folder:invisible pointer-coarse:invisible">
              {hiddenThreads.length}
            </span>
          ) : null}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
            collapsed && "-rotate-90",
          )}
        />
      </button>
      {/* Sits over the count, which hides on hover or focus, and left of the chevron. */}
      <span className="pointer-events-none absolute inset-y-0 right-6 flex items-center gap-0.5">
        <span className="pointer-events-auto opacity-0 focus-within:opacity-100 group-hover/project-folder:opacity-100 pointer-coarse:opacity-100">
          <SharedTooltipTrigger
            render={
              <Button
                data-sidebar-action-for={rowId}
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`New thread in ${{ project: group.displayName }}`}
                onClick={() => props.onNewThread(group)}
              />
            }
            label={
              <>
                <T>
                  New thread in <Var>{group.displayName}</Var>
                </T>
              </>
            }
          >
            <PlusIcon aria-hidden />
          </SharedTooltipTrigger>
        </span>
        {!collapsed && props.canCollapseTail && props.onCollapseTail ? (
          <span className="pointer-events-auto">
            <SharedTooltipTrigger
              render={
                <Button
                  data-sidebar-action-for={rowId}
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Show less`}
                  onClick={() => props.onCollapseTail?.(group.projectKey)}
                />
              }
              label={
                <>
                  <T>Show less</T>
                </>
              }
            >
              <ChevronsDownUpIcon aria-hidden />
            </SharedTooltipTrigger>
          </span>
        ) : null}
      </span>
    </li>
  );
});
