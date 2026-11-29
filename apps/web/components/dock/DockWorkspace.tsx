"use client";

import {
  DockviewReact,
  themeDark,
  type DockviewReadyEvent,
  type IDockviewPanelProps,
} from "dockview-react";
import "dockview-react/dist/styles/dockview.css";
import { useCallback, useMemo, useRef } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { WatchlistPanel } from "@/components/panels/WatchlistPanel";
import { GraphPanel } from "@/components/panels/GraphPanel";
import { DesPanel } from "@/components/panels/DesPanel";
import { FaPanel } from "@/components/panels/FaPanel";
import { NewsPanel } from "@/components/panels/NewsPanel";
import { MacroPanel } from "@/components/panels/MacroPanel";
import { HazardsPanel } from "@/components/panels/HazardsPanel";
import { WeatherPanel } from "@/components/panels/WeatherPanel";
import { AisPanel } from "@/components/panels/AisPanel";
import { AirPanel } from "@/components/panels/AirPanel";
import { CryptoPanel } from "@/components/panels/CryptoPanel";
import { EqsPanel } from "@/components/panels/EqsPanel";
import { CompPanel } from "@/components/panels/CompPanel";
import { PortPanel } from "@/components/panels/PortPanel";
import { GeoPanel, RiskPanel } from "@/components/panels/RiskPanel";
import { SocPanel } from "@/components/panels/SocPanel";
import { AwarePanel } from "@/components/panels/AwarePanel";
import { ThreatPanel } from "@/components/panels/ThreatPanel";
import { ExchPanel } from "@/components/panels/ExchPanel";
import { IdxPanel } from "@/components/panels/IdxPanel";
import { FxPanel } from "@/components/panels/FxPanel";
import { OrderBookPanel } from "@/components/panels/OrderBookPanel";
import { NetPanel } from "@/components/panels/NetPanel";
import { applyDefaultLayout, loadLayout, saveLayout } from "./layoutPersistence";

export function DockWorkspace() {
  const { activeTicker, setDockApi } = useShell();
  const readyOnce = useRef(false);

  const components = useMemo(
    () => ({
      wl: WatchlistPanel,
      gp: GraphPanel,
      des: DesPanel,
      fa: FaPanel,
      news: NewsPanel,
      macro: MacroPanel,
      haz: HazardsPanel,
      wx: WeatherPanel,
      ais: AisPanel,
      air: AirPanel,
      crypto: CryptoPanel,
      eqs: EqsPanel,
      comp: CompPanel,
      port: PortPanel,
      geo: GeoPanel,
      risk: RiskPanel,
      soc: SocPanel,
      aware: AwarePanel,
      threat: ThreatPanel,
      exch: ExchPanel,
      idx: IdxPanel,
      fx: FxPanel,
      ob: OrderBookPanel,
      net: NetPanel,
      // fallback empty
      empty: (_props: IDockviewPanelProps) => (
        <div className="p-3 font-mono text-[13px] text-[var(--text-muted)]">Empty pane</div>
      ),
    }),
    [],
  );

  const onReady = useCallback(
    (event: DockviewReadyEvent) => {
      const api = event.api;
      setDockApi(api);

      if (!readyOnce.current) {
        readyOnce.current = true;
        const saved = loadLayout();
        if (saved) {
          try {
            api.fromJSON(saved);
          } catch {
            applyDefaultLayout(api, activeTicker);
          }
        } else {
          applyDefaultLayout(api, activeTicker);
        }
      }

      api.onDidLayoutChange(() => saveLayout(api));
    },
    [activeTicker, setDockApi],
  );

  return (
    <div className="castle-dock flex-1 min-h-0 min-w-0 w-full overflow-hidden">
      <DockviewReact
        className="h-full w-full min-h-0 min-w-0"
        theme={themeDark}
        components={components}
        onReady={onReady}
      />
    </div>
  );
}
