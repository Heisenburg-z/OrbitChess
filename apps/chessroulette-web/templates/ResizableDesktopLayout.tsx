'use client';

import { max } from '@xmatter/util-kit';
import { useEffect, useRef, useState } from 'react';
import { Panel, PanelGroup } from 'react-resizable-panels';
import { useContainerDimensions } from '@app/components/ContainerWithDimensions';

// Keep a playable board on unusually short viewports; scrolling is the
// accessible fallback rather than shrinking the squares to tiny targets.
export function fitCompactBoard(width: number, availableHeight: number, topHeight: number, gap: number) {
  return Math.max(0, Math.floor(Math.min(width, 560, Math.max(192, availableHeight - topHeight - gap))));
}

type Props = {
  rightSideSize: number;
  compactLayout?: boolean;
  compactTopComponent?: React.ReactNode;
  mainComponent:
    | ((p: { boardSize: number; compact?: boolean }) => React.ReactNode)
    | React.ReactNode;
  rightComponent:
    | ((p: { boardSize: number; compact?: boolean }) => React.ReactNode)
    | React.ReactNode;
};

export const ResizableDesktopLayout = ({
  rightSideSize,
  compactLayout = false,
  compactTopComponent,
  mainComponent,
  rightComponent,
}: Props) => {
  const containerRef = useRef(null);
  const compactScrollRef = useRef<HTMLDivElement>(null);
  const compactTopRef = useRef<HTMLDivElement>(null);
  const [compactFit, setCompactFit] = useState<number | null>(null);
  const [mainPanelPercentageSize, setMainPanelPercentageSize] = useState(0);
  const [boardSize, setBoardSize] = useState(0);
  const containerDimensions = useContainerDimensions(containerRef);
  const [negativeMargin, setNegativeMargin] = useState(0);
  const [rightSidePct, setRightSidePct] = useState(0);

  // TODO: This is a WIP - needs refactoring and clearing
  //  especially around the negativeMargin, centering and determinging the new board Size with a right side,
  //  as well as defining the tight side as a constant
  useEffect(() => {
    if (!containerDimensions.updated) {
      return;
    }

    const mainPanelWidthPx =
      (mainPanelPercentageSize / 100) * containerDimensions.width;

    const nextBoardSize =
      containerDimensions.height < mainPanelWidthPx
        ? // If the height is smaller than the main panel's width, use that
          // setNegativeMargin((containerDimensions.height - mainPanelWidthPx) / 2);
          containerDimensions.height
        : // otherwise use the totality of the main panel - the side (32px)
          // TODO: Refactor the usage of RIGHT_SIDE_SIZE_PX
          mainPanelWidthPx - rightSideSize;

    setBoardSize(nextBoardSize);

    const rightPanelWidthPx = (rightSidePct / 100) * containerDimensions.width;

    setNegativeMargin(
      max(
        (containerDimensions.width - (nextBoardSize + rightPanelWidthPx)) / 2 -
          8, // TODO: Why 8 here? Need to rework all of this logic once the major bugs are fixed!
        0
      )
    );
  }, [containerDimensions, mainPanelPercentageSize, rightSidePct]);

  const compact = compactLayout && containerDimensions.updated && containerDimensions.width < 760;
  useEffect(() => {
    if (!compact || !compactScrollRef.current) return;
    const viewport = compactScrollRef.current;
    const top = compactTopRef.current;
    const visual = window.visualViewport;
    const update = () => {
      const rect = viewport.getBoundingClientRect();
      // iOS browser chrome can reduce the visible area without changing width.
      // Measure the actual camera/control stack; it can grow during consent,
      // connection, errors and text wrapping. Never measure the board itself.
      const visibleHeight = visual
        ? Math.min(viewport.clientHeight, visual.offsetTop + visual.height - rect.top)
        : viewport.clientHeight;
      const gap = parseFloat(getComputedStyle(viewport).rowGap) || 0;
      setCompactFit(fitCompactBoard(viewport.clientWidth, visibleHeight, top?.offsetHeight || 0, gap));
    };
    update();
    window.addEventListener('resize', update);
    visual?.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(viewport);
    if (top) observer?.observe(top);
    return () => {
      window.removeEventListener('resize', update);
      visual?.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [compact, Boolean(compactTopComponent)]);
  const compactBoardSize = compactFit ?? fitCompactBoard(containerDimensions.width, containerDimensions.height, 0, 0);
  return (
    <div
      className="flex w-full h-full align-center justify-center min-w-0"
      ref={containerRef}
      style={{
        marginLeft: compact ? 0 : -negativeMargin,
      }}
    >
      {compact ? (
        <div ref={compactScrollRef} className="orbit-compact-room w-full h-full overflow-y-auto overflow-x-hidden flex flex-col gap-2 pb-4">
          {compactTopComponent && (
            <div ref={compactTopRef} className="orbit-compact-room__top min-w-0 shrink-0">{compactTopComponent}</div>
          )}
          <main className="orbit-compact-room__board flex justify-center shrink-0" aria-label="Chessboard">
            {typeof mainComponent === 'function' ? mainComponent({ boardSize: compactBoardSize, compact: true }) : mainComponent}
          </main>
          <aside className="orbit-compact-room__details min-w-0 flex flex-col shrink-0" aria-label="Match details">
            {typeof rightComponent === 'function' ? rightComponent({ boardSize: compactBoardSize, compact: true }) : rightComponent}
          </aside>
        </div>
      ) : <PanelGroup
        autoSaveId="desktop-room-layout" // TODO should this be dyanmic?
        direction="horizontal"
        className="relative"
      >
        {/* <div className="absolute bg-red-900 p-2" style={{ right: 0, zIndex: 999}}>{negativeMargin}</div> */}
        <Panel
          defaultSize={70}
          className="flex justify-end"
          onResize={setMainPanelPercentageSize}
          tagName="main"
          style={{
            // refactor this to not have to use RIGHT_SIDE_SIZE_PX in so many places
            paddingRight: rightSideSize,
          }}
        >
          {typeof mainComponent === 'function'
            ? mainComponent({ boardSize })
            : mainComponent}
        </Panel>
        <Panel
          defaultSize={33}
          minSize={33}
          maxSize={40}
          tagName="aside"
          className="flex flex-col space-between w-full relative h-full"
          onResize={setRightSidePct}
        >
          {typeof rightComponent === 'function'
            ? rightComponent({ boardSize })
            : rightComponent}
        </Panel>
      </PanelGroup>}
    </div>
  );
};
