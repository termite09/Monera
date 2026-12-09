"use client";

import { useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { LogOut, ExternalLink } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { DISCUSSIONS_URL } from "@/config/constants";
import { ErrorState } from "@/components/layout/ErrorState";
import { useAppData } from "@/contexts/AppDataContext";
import { signOutAndClear } from "@/lib/session";
import { Segmented, TabPanel } from "@/components/ui/segmented";
import { PeriodForm } from "./_components/PeriodForm";
import { DefaultsForm } from "./_components/DefaultsForm";
import { RecurringForm } from "./_components/RecurringForm";
import { LeaveGuard, allowLeaving, leavePage } from "./_components/LeaveGuard";
import { sayNotSaved } from "./_components/saveFailed";
import { RulesForm } from "./_components/RulesForm";
import { AppTour } from "@/components/onboarding/AppTour";
import { SettingsSkeleton } from "./_components/SettingsSkeleton";
import { AppearanceSection } from "./_components/AppearanceSection";

const SETTINGS_SLIDES = [
  {
    title: "Basics",
    body: "Your payday, your pay, and how you split it between Needs, Wants and Savings. Every pay period uses these.",
  },
  {
    title: "One-off changes",
    body: "Got a bonus or an unusual month? Use Period to change the pay or split for just that pay period.",
  },
  {
    title: "Bills and rules",
    body: "Add regular bills paid from other accounts, and teach Monera which shops belong in which category.",
  },
];

type SettingsTab = "basics" | "period" | "bills" | "rules";

const SETTINGS_TABS: { value: SettingsTab; label: string }[] = [
  { value: "basics", label: "Basics" },
  { value: "period", label: "Period" },
  { value: "bills", label: "Bills" },
  { value: "rules", label: "Rules" },
];

/** The tab named in the URL. Older links used "setup", "monthly" and "sources". */
function tabFromParam(param: string | null): SettingsTab {
  if (param === "period" || param === "monthly") return "period";
  if (param === "bills" || param === "rules") return param;
  return "basics";
}

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const {
    periodKey, setPeriodKey, settings, settingsLoaded, rules, rulesLoaded, isLoading, txError, refetch,
    updateSettings, updateRules, structure,
  } = useAppData();
  const { paydayOfMonth } = settings;
  const [tab, setTabState] = useState(() => tabFromParam(searchParams.get("tab")));
  // Says Period's unsaved edits were cleared because the pay period moved on its own.
  const [periodNote, setPeriodNote] = useState(false);
  // The tab is kept in the address, so a reload returns to it. The history
  // entry's state is kept as it is (Next.js supports this), so the leave guard's
  // marker survives a tab switch.
  const setTab = useCallback((t: SettingsTab) => {
    setTabState(t);
    // The "period changed" note has been seen once Period is left.
    if (t !== "period") setPeriodNote(false);
    window.history.replaceState({ ...window.history.state }, "", `/settings?tab=${t}`);
  }, []);
  // Unsaved edits on any tab make leaving ask first: Basics and Period before
  // Save, and in Bills and Rules a half-typed bill or rule word.
  const [basicsDirty, setBasicsDirty] = useState(false);
  const [periodDirty, setPeriodDirty] = useState(false);
  // New Period edits replace the "period changed" note: it's about the old ones.
  const onPeriodDirty = useCallback((d: boolean) => {
    setPeriodDirty(d);
    if (d) setPeriodNote(false);
  }, []);
  const [billsDirty, setBillsDirty] = useState(false);
  const [rulesDirty, setRulesDirty] = useState(false);

  // Leaving asks first with any unsaved edit (links are caught by LeaveGuard itself).
  const dirty = basicsDirty || periodDirty || billsDirty || rulesDirty;
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const askFirst = (action: () => void, losesEdits = dirty) => (losesEdits ? setPendingLeave(() => action) : action());

  // The pay period can also move without being asked for (the payday changed, or
  // passed). Period's unsaved edits belong to the old one, so say they were cleared.
  const [requestedKey, setRequestedKey] = useState(periodKey);
  const [shownKey, setShownKey] = useState(periodKey);
  if (periodKey !== shownKey) {
    setShownKey(periodKey);
    setPeriodNote(periodDirty && periodKey !== requestedKey);
  }
  const switchPeriod = (key: string) => {
    setRequestedKey(key);
    setPeriodKey(key);
  };

  // Saved first; only then off to the dashboard (through the guard, so Back needs one press).
  const replayGuide = useCallback(async () => {
    try {
      await updateSettings((s) => ({ ...s, tourPages: {} }));
    } catch (err) {
      sayNotSaved(err);
      return;
    }
    leavePage(router, "/dashboard");
  }, [updateSettings, router]);

  return (
    <PageShell>
      {/* The period picker only matters on the Period tab; the other tabs say they
          apply to every pay period. Until the payday is known, the bar stays empty
          rather than showing a period worked out from the default payday. */}
      <Header
        periodKey={periodKey}
        // Only Period's edits belong to one pay period; the other tabs keep theirs.
        onPeriodChange={(key) => askFirst(() => switchPeriod(key), periodDirty)}
        paydayOfMonth={paydayOfMonth}
        isLoading={isLoading || !settingsLoaded}
        showPeriod={tab === "period" && settingsLoaded}
        offLabel={settingsLoaded ? "All pay periods" : null}
      />

      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-6 pt-5 md:max-w-[680px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-foreground">Settings</h1>

        {/* Account row: phone only (the sidebar has it on desktop), under the page title so the page's name comes first. */}
        <div className="lg:hidden flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {session?.user?.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- referrerPolicy is required for Google avatars and is not supported by next/image
              <img src={session.user.image} alt="" referrerPolicy="no-referrer" className="size-9 rounded-full shrink-0" />
            ) : (
              <div className="size-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-sm font-semibold text-primary">
                  {session?.user?.name?.[0]?.toUpperCase() ?? "?"}
                </span>
              </div>
            )}
            <div className="min-w-0">
              {session?.user?.name && (
                <p className="text-sm font-medium text-foreground truncate">{session.user.name}</p>
              )}
              {session?.user?.email && (
                <p className="text-xs text-muted-foreground truncate">{session.user.email}</p>
              )}
            </div>
          </div>
          <button type="button"
            // Asks first with unsaved edits: signing out ends the session before the page goes.
            onClick={() => askFirst(() => { allowLeaving(); signOutAndClear(); })}
            className="flex items-center gap-1.5 px-3 min-h-11 rounded-lg border border-border text-sm text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors shrink-0"
          >
            <LogOut size={14} aria-hidden />
            Sign out
          </button>
        </div>

        {txError && <ErrorState message={txError} onRetry={refetch} />}

        <Segmented
          items={SETTINGS_TABS}
          value={tab}
          onChange={setTab}
          label="Settings sections"
          idPrefix="settings"
          className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-secondary"
          itemClassName="h-11 sm:h-10 rounded-md text-sm"
        />

        {/* Every form stays mounted, so unsaved edits survive switching tabs. Each
            one only appears once its saved values have arrived from Drive: until
            then a skeleton holds its place, so no default shows as if it were
            real and nothing typed early is replaced when the data lands. */}
        <TabPanel idPrefix="settings" value={tab}>
          <div hidden={tab !== "basics"}>
            {settingsLoaded
              ? <DefaultsForm settings={settings} updateSettings={updateSettings} onDirtyChange={setBasicsDirty} />
              : <SettingsSkeleton title="Basics" variant="basics" />}
          </div>

          <div hidden={tab !== "period"}>
            {periodNote && (
              <p role="status" className="text-sm text-muted-foreground mb-4">The pay period changed, so the unsaved changes for the last one were cleared.</p>
            )}
            {settingsLoaded
              ? <PeriodForm key={periodKey} periodKey={periodKey} settings={settings} updateSettings={updateSettings} onDirtyChange={onPeriodDirty} />
              : <SettingsSkeleton variant="period" />}
          </div>

          <div hidden={tab !== "bills"}>
            {settingsLoaded
              ? <RecurringForm settings={settings} updateSettings={updateSettings} onDirtyChange={setBillsDirty} />
              : <SettingsSkeleton title="Bills" variant="list" />}
          </div>

          <div hidden={tab !== "rules"}>
            {rulesLoaded
              ? <RulesForm rules={rules} updateRules={updateRules} onDirtyChange={setRulesDirty} />
              : <SettingsSkeleton title="Rules" variant="list" />}
          </div>
        </TabPanel>

        <AppTour pageKey="settings" slides={SETTINGS_SLIDES} />
        <LeaveGuard dirty={dirty} pendingAction={pendingLeave} onSettle={() => setPendingLeave(null)} />

        {/* Account things, once, under Basics: not repeated at the foot of every tab. */}
        {tab === "basics" && (
          <>
        <AppearanceSection />

        {/* Your data — make the privacy claim checkable from inside the app */}
        {structure?.rootId && (
          <section aria-labelledby="your-data" className="pt-4 border-t border-border">
            <h2 id="your-data" className="text-sm font-semibold text-foreground">Your data</h2>
            <p className="text-sm text-muted-foreground mt-1 max-w-[60ch]">
              Everything Monera saves lives in one folder in your Google Drive. Nothing is stored anywhere else. Delete the folder at any time to remove all of it.
            </p>
            <a
              href={`https://drive.google.com/drive/folders/${structure.rootId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-area inline-flex items-center gap-1.5 mt-2 text-sm text-primary underline underline-offset-2"
            >
              Open my Monera folder in Drive
              <ExternalLink size={13} aria-hidden />
            </a>
          </section>
        )}

        {/* Feedback — public, so it says to leave figures out */}
        <section aria-labelledby="feedback" className="pt-4 border-t border-border">
          <h2 id="feedback" className="text-sm font-semibold text-foreground">Something wrong or missing?</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-[60ch]">
            Tell us on GitHub: ideas, a bank you&apos;d like added, or a number that looks off. It&apos;s public, so leave out your own figures.
          </p>
          <a
            href={DISCUSSIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="tap-area inline-flex items-center gap-1.5 mt-2 text-sm text-primary underline underline-offset-2"
          >
            Share feedback
            <ExternalLink size={13} aria-hidden />
          </a>
        </section>

        {/* Replay guide: the same heading, line and link as the two above. */}
        <section aria-labelledby="app-guide" className="pt-4 border-t border-border">
          <h2 id="app-guide" className="text-sm font-semibold text-foreground">App guide</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-[60ch]">Shows the short tour again, starting on the dashboard.</p>
          <button
            onClick={() => askFirst(replayGuide)}
            type="button"
            className="tap-area inline-flex items-center gap-1.5 mt-2 text-sm text-primary underline underline-offset-2"
          >
            Replay app guide
          </button>
        </section>
          </>
        )}
      </div>
    </PageShell>
  );
}
