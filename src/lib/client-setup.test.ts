import { describe, expect, it } from "vitest";
import { incompleteSetupSections, setupIssueDetails } from "./client-setup";
import { makeConfig } from "./payflow-data";

function fileOnlyConfig(dataSource: "CRM" | "ACE" | null = "CRM") {
  return makeConfig({
    code: "FILE-001",
    dataSource,
    connection: "Not Connected",
    mappings: [],
    brandName: "File Only Client",
    senderName: "File Only Collections",
    channels: { email: false, sms: true, whatsapp: false },
  });
}

describe("file-only client setup", () => {
  it("requires a CRM or ACE file source", () => {
    const config = fileOnlyConfig(null);
    expect(incompleteSetupSections("File Only", config, 1)).toContain("Data Source");
    expect(setupIssueDetails("File Only", config, 1)).toContain(
      "Data Source: select CRM or ACE file upload",
    );
  });

  it("does not require a live connection or field mapping", () => {
    expect(incompleteSetupSections("File Only", fileOnlyConfig(), 1)).toEqual([]);
  });
});
