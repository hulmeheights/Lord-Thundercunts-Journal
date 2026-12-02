import { getSettings } from "@/lib/data/settings";
import { listTrades } from "@/lib/data/trades";
import { listBrokerAccounts } from "@/lib/data/connections";
import { listLedger } from "@/lib/data/ledger";
import { listJournalDays } from "@/lib/data/journal";
import { roadToPaid } from "@/lib/analytics/road";
import { guardianFacts } from "@/lib/analytics/lines";
import { personalLine } from "@/lib/data/lines";
import { GRAINS, mindSummary, mindTimeline, type Grain, type MindRow } from "@/lib/analytics/mind";
import { addDays, todayKey } from "@/lib/analytics/time";
import { propStatus, propWithdrawals, sameAccountIds, simulateProp, withLiveBalance } from "@/lib/analytics/prop";
import { liveBalance } from "@/lib/data/propLive";
import { FIRM_SUGGESTIONS, firmKey, summarizeLedger } from "@/lib/analytics/ledger";
import { Section } from "@/components/m";
import { SectionIndex } from "@/components/m/SectionIndex";
import { GuardianHero } from "@/components/guardian/GuardianHero";
import { GuardianQuote, OddsSection, StatusSection } from "@/components/guardian/GuardianView";
import { Explainer } from "@/components/guardian/Explainer";
import { LedgerSection } from "@/components/guardian/Ledger";
import { RoadSection } from "@/components/guardian/Road";
import { MindSection } from "@/components/guardian/Mind";
import { PlanSection, type PlanFirm } from "@/components/guardian/Plan";
import { MyRule } from "@/components/guardian/MyRule";
import { SCALE_RISKS, ScaleSection, type ScaleView } from "@/components/guardian/Scale";
import { measureEdge, simulateAccountYear } from "@/lib/analytics/scale";
import { riskBasis } from "@/lib/analytics/stats";
import { parseHHMM } from "@/lib/analytics/time";
import { PropForm } from "@/components/guardian/PropForm";

export const metadata = { title: "Guardian" };

export default async function GuardianPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const settings = await getSettings();
  const brokerAccounts = await listBrokerAccounts();
  const prop = settings.prop.accountIds.length ? { ...settings.prop, accountIds: sameAccountIds(settings.prop.accountIds, brokerAccounts) } : settings.prop;
  const tz = settings.profile.timezone;
  const today = todayKey(tz);
  // Three years is plenty for the year-by-year view.
  const from = addDays(today, -1100);
  const [trades, accounts, ledger, history, journals] = await Promise.all([
    prop.enabled ? listTrades({ since: new Date(`${addDays(prop.startDate, -1)}T00:00:00Z`) }) : Promise.resolve([]),
    listBrokerAccounts(),
    listLedger("manual"),
    listTrades({ since: new Date(`${from}T00:00:00Z`) }),
    listJournalDays(from, today),
  ]);

  const st = prop.enabled ? withLiveBalance(propStatus(trades, prop, tz, propWithdrawals(ledger, prop)), prop, await liveBalance(prop)) : null;
  // A breached account has no future to simulate: every path would start below the line.
  const mc = st && !st.breached ? simulateProp(st, prop, { sims: 4000, horizon: 30 }) : null;
  const target = st && prop.profitTarget !== null ? prop.startBalance + (st.requiredProfit ?? prop.profitTarget) : null;
  const tracked = prop.accountIds.length === 1 ? accounts.find((a) => a.id === prop.accountIds[0]) : null;

  const summary = summarizeLedger(ledger);
  const road = roadToPaid(ledger, summary.cost, today);
  // The firms you trade lead the planner, then any other firm the ledger knows.
  const planFirms: PlanFirm[] = [...new Map(["Topstep", "Tradeify", "Lucid", ...road.byFirm.map((f) => f.firm)].map((f) => [firmKey(f), f])).values()].map((firm) => {
    const r = road.byFirm.find((f) => firmKey(f.firm) === firmKey(firm));
    return { firm, counts: r?.counts ?? null, medians: { daysToPass: r?.daysToPass.median ?? null, daysToPayout: r?.daysPassToPayout.median ?? null } };
  });
  const pooled: PlanFirm = { firm: "All", counts: road.counts, medians: { daysToPass: road.daysToPass.median, daysToPayout: road.daysPassToPayout.median } };
  const mind = Object.fromEntries(GRAINS.map((g) => [g, mindTimeline(history, journals, tz, g)])) as Record<Grain, MindRow[]>;
  const mood = mindSummary(history, journals, tz);
  const g = guardianFacts(summary, road, mood);
  const closing = await personalLine("guardian", g.facts, g.fallback);
  // The firm being tracked leads the form's suggestions, then firms already in the ledger.
  const firms = [...new Map([prop.firm, ...summary.byFirm.map((f) => f.firm), ...FIRM_SUGGESTIONS].filter(Boolean).map((f) => [firmKey(f), f])).values()];

  // Scale: your own edge from the last 90 days, copied across accounts.
  // Defaults: my window, A+ only. Older links (?sf=…) still open the matching view.
  const legacy = typeof sp.sf === "string" ? sp.sf : null;
  const sgRaw = typeof sp.sg === "string" ? sp.sg : legacy === "window" || legacy === "all" ? "all" : "A+";
  const grades = sgRaw === "all" ? null : sgRaw.split(",").filter((g) => ["A+", "A", "B", "C", "F"].includes(g));
  const useWindow = typeof sp.sw === "string" ? sp.sw !== "0" : !(legacy === "aplus" || legacy === "all");
  const sr: number | "actual" = SCALE_RISKS.includes(Number(sp.sr)) ? Number(sp.sr) : "actual";
  const ws = parseHHMM(settings.rules.sessionStart);
  const we = parseHHMM(settings.rules.sessionEnd);
  const win = ws !== null && we !== null ? { start: ws, end: we } : null;
  const sdKey: ScaleView["days"] = sp.sd === "365" ? "365" : sp.sd === "all" ? "all" : "90";
  const sd = sdKey === "365" ? 365 : sdKey === "all" ? 1100 : 90;
  const recent = history.filter((t) => t.entryTime >= `${addDays(today, -sd)}T00:00:00Z`);
  const edge = measureEdge(recent, riskBasis(settings.rules), tz, { window: useWindow ? win : null, grades: grades && grades.length ? grades : null });
  const year = simulateAccountYear(edge, { risk: sr });

  let n = 0;
  const ids = st ? ["top", "status", "odds", "ledger", "road", "plan", "scale", "mind", "rules"] : ["top", "watch", "ledger", "road", "plan", "scale", "mind", "rules"];

  return (
    <>
      <SectionIndex ids={ids} />
      <GuardianHero prop={prop} st={st} />

      {st ? (
        <>
          <StatusSection prop={prop} st={st} mc={mc} brokerBalance={tracked?.balance ?? null} n={++n} />
          <OddsSection prop={prop} st={st} mc={mc} target={target} n={++n} />
        </>
      ) : (
        <Explainer n={++n} />
      )}

      <LedgerSection entries={ledger} summary={summary} n={++n} today={today} firms={firms} />
      <RoadSection road={road} n={++n} />
      <PlanSection n={++n} initial={settings.plan} pooled={pooled} firms={planFirms} />
      <ScaleSection n={++n} tz={tz} edge={edge} year={year} view={{ window: useWindow, grades: grades && grades.length ? grades : null, risk: sr, days: sdKey }} windowLabel={win ? `${settings.rules.sessionStart}–${settings.rules.sessionEnd}` : null} />
      <MindSection rows={mind} summary={mood} n={++n} today={today} />

      <Section
        id="rules"
        n={++n}
        label="Account rules"
        lead={
          <>
            Tell Guardian the rules <em>once</em>.
          </>
        }
      >
        <PropForm initial={prop} accounts={accounts} />
      </Section>
      <div className="mt-[clamp(3rem,8vh,5rem)] max-w-3xl">
        <MyRule />
      </div>
      <GuardianQuote line={closing} />
    </>
  );
}
