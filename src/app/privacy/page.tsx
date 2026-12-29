import type { Metadata } from "next";
import { LegalPage, ContactEmail } from "../_components/LegalPage";

const DESCRIPTION =
  "How Monera handles your data: no database, your statements and settings stay in your own Google Drive, and Monera can only see the files it creates.";

// Its own description and share preview, not the home page's. openGraph and
// twitter replace the root layout's whole object, so the shared fields repeat.
export const metadata: Metadata = {
  title: "Privacy Policy",
  description: DESCRIPTION,
  alternates: { canonical: "/privacy" },
  openGraph: {
    type: "website",
    siteName: "Monera",
    locale: "en_US",
    url: "/privacy",
    title: "Privacy Policy · Monera",
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "Privacy Policy · Monera",
    description: DESCRIPTION,
  },
};


const code = "bg-secondary text-foreground px-1 py-0.5 rounded text-sm";

// In reading order; the ids are kept from earlier versions so old links still land.
const SECTIONS = [
  { id: "google-sign-in-and-google-user-data", title: "What Google shares when you sign in" },
  { id: "your-data-lives-in-your-google-drive", title: "Your data stays in your Google Drive" },
  { id: "no-server-side-database", title: "No Monera database" },
  { id: "data-caching-in-your-browser", title: "What your browser keeps" },
  { id: "data-retention-and-sign-out", title: "When you sign out" },
  { id: "analytics", title: "Analytics" },
  { id: "data-sharing", title: "Sharing" },
  { id: "google-api-limited-use-policy", title: "Google API Limited Use Policy" },
  { id: "cookies-and-sessions", title: "Technical details: sign-in tokens and cookies" },
  { id: "contact", title: "Contact" },
];
const title = (id: string) => SECTIONS.find((s) => s.id === id)?.title;

export default function PrivacyPage() {
  return (
    <LegalPage
      page="privacy"
      title="Privacy Policy"
      updated="December 2026"
      summary={[
        "Monera has no database. Your statements and settings are saved in a folder in your own Google Drive.",
        "Monera can only see the files it creates there, not the rest of your Drive.",
        "Your money data goes straight between your browser and Google. It never passes through Monera.",
        "No ads, and nothing is sold or shared. Page-view stats are anonymous.",
      ]}
      sections={SECTIONS}
    >
      <section id="google-sign-in-and-google-user-data">
        <h2>{title("google-sign-in-and-google-user-data")}</h2>
        <p className="mb-3">
          You sign in with your Google account. When you do, Google gives Monera the following, and
          this is what each one is for:
        </p>
        <ul className="flex flex-col gap-3">
          <li>
            <span className="font-semibold">Email address</span>: used to find your own Monera
            folder in Google Drive. It is never stored on Monera servers and is not shared with
            any third party.
          </li>
          <li>
            <span className="font-semibold">Name</span>: shown only to you, in the app, and used in your
            browser to tell money you send yourself from another bank apart from pay. It is
            never stored on Monera servers or shared.
          </li>
          <li>
            <span className="font-semibold">Profile picture</span>: shown only to you, in the app.
            It is never stored on Monera servers or shared.
          </li>
          <li>
            <span className="font-semibold">Access to your Monera files in Drive</span>: Google
            also gives Monera short-lived keys (OAuth tokens) so it can read and save the files in
            your Monera folder for you. How they are kept is in{" "}
            <a href="#cookies-and-sessions" className="underline underline-offset-2">Technical details</a>.
          </li>
        </ul>
        <p className="mt-3">
          Monera has no access to any Google account data beyond what is described here.
        </p>
      </section>

      <section id="your-data-lives-in-your-google-drive">
        <h2>{title("your-data-lives-in-your-google-drive")}</h2>
        <p className="mb-3">
          All your financial data (imported statements, categories, settings and transactions you
          add yourself) is stored in a private <code className={code}>Monera/</code> folder in your
          own Google Drive. Monera asks only for the <code className={code}>drive.file</code>{" "}
          permission, which limits it to files the app itself created. Monera cannot read the rest
          of your Drive.
        </p>
        <p className="mb-2">In your Drive, Monera:</p>
        <ul className="flex flex-col gap-1.5 list-disc pl-5">
          <li>Creates and keeps a <code className={code}>Monera/</code> folder with the subfolders <code className={code}>revolut-exports/</code> and <code className={code}>app-data/</code></li>
          <li>Reads and writes its data files (JSON): transactions, category changes, settings, category rules, left-out items and a cache of read statements</li>
          <li>Uploads the bank statement files (CSV or Excel) you add</li>
          <li>Moves files to your Google Drive bin when you remove data in the app (you can restore them from there)</li>
        </ul>
      </section>

      <section id="no-server-side-database">
        <h2>{title("no-server-side-database")}</h2>
        <p>
          Monera does not run a database. Your financial data never passes through, and is never
          stored on, Monera servers. The server only handles sign-in and serves the app itself; it
          does not keep any personal or financial information.
        </p>
      </section>

      <section id="data-caching-in-your-browser">
        <h2>{title("data-caching-in-your-browser")}</h2>
        <p className="mb-3">
          While you use Monera, the transactions it reads from your Google Drive are held only in
          your browser&apos;s memory, so it doesn&apos;t have to fetch them again as you move between
          screens. They are not saved on your device, and are gone when you refresh the page,
          close the tab or sign out. So the app opens quickly, your browser also keeps an offline
          copy of Monera&apos;s own files (code, styles, icons) and its public pages, never your data
          or your signed-in screens.
        </p>
        <p className="mb-3">
          Monera also keeps your transaction-list filters (search text, chosen category, date range
          and sort order) in your browser for the current tab. They clear when you close the tab,
          contain no financial data and are never sent to Monera servers.
        </p>
        <p>
          To open faster next time, Monera keeps the IDs of its own Google Drive folders and files
          in your browser&apos;s storage for this site, labelled with your email address so two
          accounts on one browser are kept apart. These are reference codes only (no names, amounts
          or other financial data), and they are removed when you sign out. Monera also remembers a
          few on-screen choices on your device (such as whether moving a transaction also makes a
          rule, and whether you&apos;ve seen the guide). None of this is ever sent to Monera servers.
          You can remove it all by clearing this site&apos;s data in your browser.
        </p>
      </section>

      <section id="data-retention-and-sign-out">
        <h2>{title("data-retention-and-sign-out")}</h2>
        <p>
          When you sign out, your sign-in cookie (with its tokens) is cleared straight away, the transactions held in memory are dropped, and anything Monera kept in this browser&apos;s
          offline copy is deleted. No personal data stays on Monera servers after sign-out. Your
          financial data stays in your own Google Drive, and you can delete it there at any time.
        </p>
      </section>

      <section id="analytics">
        <h2>{title("analytics")}</h2>
        <p>
          Monera uses Vercel Analytics to count anonymous, combined page views (which pages are
          visited). Only the page address is sent, without any search or filter details. It does
          not receive your name, email address, financial data or anything else that identifies
          you.
        </p>
      </section>

      <section id="data-sharing">
        <h2>{title("data-sharing")}</h2>
        <p>
          Monera does not sell, share or transfer your personal or financial data to any third
          party. The only outside services involved are Google (sign-in and Drive storage, under
          Google&apos;s own privacy terms) and Vercel Analytics (anonymous usage figures only, as
          above).
        </p>
      </section>

      <section id="google-api-limited-use-policy">
        <h2>{title("google-api-limited-use-policy")}</h2>
        <p>
          Monera&apos;s use and transfer to any other app of information received from Google APIs
          will adhere to the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="underline underline-offset-2"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. In practice: Google user data is used only to
          provide and improve the Monera features you can see. It is not used for advertising, is
          not sold or shared with third parties for any purpose, and is not used for anything
          unrelated to the app&apos;s core job of helping you track your personal finances.
        </p>
      </section>

      <section id="cookies-and-sessions">
        <h2>{title("cookies-and-sessions")}</h2>
        <p className="mb-3">
          When you sign in, Google gives Monera two tokens:
        </p>
        <ul className="flex flex-col gap-3 mb-3">
          <li>
            <span className="font-semibold">OAuth access token</span>: lets Monera call the Google
            Drive API for you, only for files in the Monera folder (reading, writing, creating them
            and moving them to the bin). It is kept in an encrypted, HttpOnly session cookie and also handed to the Monera
            page open in your browser, which uses it to talk to Google Drive directly, so your
            financial data goes straight between your browser and Google and never passes through
            Monera servers. The page holds it in memory only. It expires within an hour and is never
            sent to anyone but Google.
          </li>
          <li>
            <span className="font-semibold">OAuth refresh token</span>: kept in the same HttpOnly
            cookie to renew the access token when it expires, so you don&apos;t have to sign in
            again. Used only on the server; never given to the browser or shared with any third
            party.
          </li>
        </ul>
        <p>
          That encrypted, HttpOnly session cookie is what keeps you signed in. It holds your access
          token, refresh token and the time the access token expires, used only to make Drive
          requests for you. JavaScript can&apos;t read the cookie; only the short-lived access token
          is passed to the page, as described above. The cookie is cleared when you sign out, and
          lasts at most a week without use.
        </p>
      </section>

      <section id="contact">
        <h2>{title("contact")}</h2>
        <p>
          If you have questions about this policy, you can reach us at <ContactEmail />.
        </p>
      </section>
    </LegalPage>
  );
}
