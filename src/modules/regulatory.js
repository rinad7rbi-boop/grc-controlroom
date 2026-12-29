function assertRegistry(registry) {
  if (!registry || registry.product !== "TadreebBox" || !Array.isArray(registry.frameworks)) {
    throw new Error("The regulatory registry has an invalid structure.");
  }
  const ids = registry.frameworks.map(item => item.id);
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) {
    throw new Error("The regulatory registry contains missing or duplicate framework IDs.");
  }
  return registry;
}

/**
 * Loads the JSON source of truth and adapts it to the existing regulatory views.
 * UI compatibility stays in this adapter; framework facts are not duplicated here.
 */
export async function loadRegulatoryFrameworks(bi) {
  const response = await fetch(new URL("../../data/regulatory-frameworks.json", import.meta.url), {
    headers: { Accept: "application/json" },
    cache: "no-cache"
  });
  if (!response.ok) throw new Error(`Unable to load regulatory registry (${response.status}).`);
  const registry = assertRegistry(await response.json());

  const kindLabels = {
    "Regulatory Controls": "ضوابط تنظيمية",
    "Supervisory Framework": "إطار رقابي",
    "Law & Implementing Regulation": "نظام ولائحة تنفيذية"
  };

  return registry.frameworks.map(record => ({
    id: record.id,
    acronym: record.acronym,
    authority: record.authority,
    title: bi(record.titleAr || record.title, record.title),
    kind: bi(record.typeAr || kindLabels[record.type] || record.type, record.type),
    version: record.version,
    sourceUrl: record.officialPage,
    documentUrl: record.officialDocument,
    sourceUpdated: record.sourceLastUpdated || "",
    verifiedOn: record.verifiedOn,
    status: record.sourceStatus,
    applicability: bi(record.scopeSummaryAr || record.scopeSummary, record.scopeSummary),
    note: bi(record.applicabilityNoteAr || record.applicabilityNote, record.applicabilityNote)
  }));
}
