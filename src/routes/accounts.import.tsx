import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Btn, PageHeader, Panel } from "@/components/payflow-ui";
import { ImportFlow } from "@/components/import-flow";

export const Route = createFileRoute("/accounts/import")({
  head: () => ({
    meta: [
      { title: "Upload File — PayFlow Collections" },
      { name: "description", content: "Choose CRM or ACE, then upload an account file to refresh existing accounts and create new ones." },
      { property: "og:title", content: "Upload File — PayFlow Collections" },
      { property: "og:description", content: "Choose a file source, then validate, preview and process your account file." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccountUploadPage,
});

function AccountUploadPage() {
  const [source, setSource] = useState<"CRM" | "ACE" | null>(null);
  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Accounts / Cases", to: "/accounts" }, { label: "Upload file" }]}
        title="Upload file"
        description={source ? `Upload your ${source} account file. Review the preview before updating accounts.` : "Choose where your account file comes from to get started."}
      />
      {source ? (
        <>
          <div className="mb-5 flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
            <p className="text-[13px] text-muted-foreground">File source: <span className="font-semibold text-foreground">{source}</span></p>
            <Btn variant="ghost" onClick={() => setSource(null)}>Change source</Btn>
          </div>
          <ImportFlow key={source} kind="account" source={source} />
        </>
      ) : (
        <Panel title="Choose file source" description="Select CRM or ACE. You can upload your file on the next screen." className="max-w-3xl">
          <div className="grid gap-4 sm:grid-cols-2">
            {(["CRM", "ACE"] as const).map((option) => (
              <button key={option} type="button" onClick={() => setSource(option)} className="rounded-lg border border-border bg-card p-5 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="block text-[16px] font-semibold text-foreground">{option}</span>
                <span className="mt-1 block text-[13px] text-muted-foreground">Upload an account file from {option}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}
