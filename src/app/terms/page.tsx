import type { Metadata } from "next";
import { LegalPage, ContactEmail } from "../_components/LegalPage";

const DESCRIPTION =
  "The terms for using Monera, a free, open-source budgeting app for Revolut that keeps your data in your own Google Drive.";

// Its own description and share preview, not the home page's. openGraph and
// twitter replace the root layout's whole object, so the shared fields repeat.
export const metadata: Metadata = {
  title: "Terms of Service",
  description: DESCRIPTION,
  alternates: { canonical: "/terms" },
  openGraph: {
    type: "website",
    siteName: "Monera",
    locale: "en_US",
    url: "/terms",
    title: "Terms of Service · Monera",
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "Terms of Service · Monera",
    description: DESCRIPTION,
  },
};

const SECTIONS = [
  { id: "acceptance", title: "Acceptance" },
  { id: "personal-use", title: "Personal use" },
  { id: "your-data", title: "Your responsibility for data" },
  { id: "google-permissions", title: "Google permissions" },
  { id: "no-warranty", title: "No warranty" },
  { id: "limitation-of-liability", title: "Limitation of liability" },
  { id: "changes", title: "Changes to the service" },
  { id: "contact", title: "Contact" },
];
const title = (id: string) => SECTIONS.find((s) => s.id === id)?.title;

export default function TermsPage() {
  return (
    <LegalPage
      page="terms"
      title="Terms of Service"
      updated="December 2026"
      summary={[
        "Monera is free, for your own personal use.",
        "Your data is in your own Google Drive, and keeping that account safe is up to you.",
        "Monera comes with no guarantees. Check the figures before you make money decisions.",
        "Monera and these terms can change. Using it after a change means you accept it.",
      ]}
      sections={SECTIONS}
    >
      <section id="acceptance">
        <h2>{title("acceptance")}</h2>
        <p>
          By accessing or using Monera, you agree to these Terms of Service. If you do not agree,
          do not use the application.
        </p>
      </section>

      <section id="personal-use">
        <h2>{title("personal-use")}</h2>
        <p>
          Monera is provided for personal, non-commercial use. You may not use it in any manner
          that violates applicable laws or regulations, or that infringes on the rights of others.
        </p>
      </section>

      <section id="your-data">
        <h2>{title("your-data")}</h2>
        <p>
          All data you import or enter into Monera is stored in your own Google Drive account.
          You are solely responsible for the security and management of your Google account and the
          files within it. We are not liable for any data loss, unauthorised access, or corruption
          that occurs in your Google Drive.
        </p>
      </section>

      <section id="google-permissions">
        <h2>{title("google-permissions")}</h2>
        <p>
          By signing in, you let Monera see, edit and delete only the files it creates in your
          Google Drive (the <code className="bg-secondary text-foreground px-1 py-0.5 rounded text-sm">drive.file</code> scope).
          It can&apos;t see anything else in your Drive.
          You can revoke this access at any time from your{" "}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            Google Account permissions
          </a>. Revoking access will prevent the application from functioning.
        </p>
      </section>

      <section id="no-warranty">
        <h2>{title("no-warranty")}</h2>
        <p>
          Monera is provided &quot;as is&quot; without warranty of any kind, express or implied.
          We do not guarantee uninterrupted, error-free operation or that the application will meet
          your specific requirements. Use it at your own risk.
        </p>
      </section>

      <section id="limitation-of-liability">
        <h2>{title("limitation-of-liability")}</h2>
        <p>
          To the maximum extent permitted by law, we are not liable for any direct, indirect,
          incidental, or consequential damages arising from your use of Monera, including but not
          limited to data loss or financial decisions made based on information displayed in the app.
        </p>
      </section>

      <section id="changes">
        <h2>{title("changes")}</h2>
        <p>
          We reserve the right to modify, suspend, or discontinue Monera at any time without notice.
          We may also update these Terms at any time. Continued use of the application after changes
          are posted constitutes your acceptance of the revised Terms.
        </p>
      </section>

      <section id="contact">
        <h2>{title("contact")}</h2>
        <p>
          For any questions regarding these Terms, contact us at <ContactEmail />.
        </p>
      </section>
    </LegalPage>
  );
}
