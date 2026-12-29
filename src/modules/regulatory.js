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

/** Load the authoritative JSON registry and adapt it to the existing view model. */
export async function loadRegulatoryFrameworks(bi) {
  const response = await fetch(new URL("../../data/regulatory-frameworks.json", import.meta.url), {
    headers: { Accept: "application/json" },
    cache: "no-cache"
  });
  if (!response.ok) throw new Error(`Unable to load regulatory registry (${response.status}).`);
  const registry = assertRegistry(await response.json());
  return registry.frameworks.map(record => ({
    id: record.id,
    acronym: record.acronym,
    authority: record.authority,
    title: bi(record.titleAr || record.title, record.title),
    kind: bi(record.typeAr || record.type, record.type),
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


/** Render the regulatory library; interactions remain in the app shell. */
export function renderRegulatoryView({ curSub, bi, t, esc, head, REGULATORY_FRAMEWORKS }) {
  const sub = curSub || "frameworks";
  if (!REGULATORY_FRAMEWORKS.length) {
    return head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("المكتبة التنظيمية", "Regulatory Library"), bi("تعذر تحميل سجل الأطر التنظيمية.", "The framework registry could not be loaded.")) +
      `<div class="notice"><strong>${esc(t(bi("المكتبة غير متاحة حالياً.", "Registry temporarily unavailable.")))}</strong><p>${esc(t(bi("تحقق من اتصالك ثم أعد تحميل الصفحة. لم يتم إنشاء سجلات بديلة.", "Check your connection and reload. No replacement framework records were generated.")))}</p></div>`;
    return;
  }
  const statusBadge = (status) => status === "In Force" ? "green" : status === "Verified" ? "blue" : "amber";
  let body = "";
  if (sub === "frameworks") {
    body = `<div class="reg-grid">${REGULATORY_FRAMEWORKS.map(f => `<article class="card reg-card" data-rec="${f.id}">
      <div class="reg-card-top"><span class="badge ${statusBadge(f.status)}">${esc(f.status)}</span><span class="ltr-token">${esc(f.acronym)}</span></div>
      <h2>${esc(t(f.title))}</h2><p class="reg-authority">${esc(f.authority)} · ${esc(t(f.kind))}</p>
      <div class="reg-meta"><span>${esc(t(bi("الإصدار", "Version")))}</span><strong>${esc(f.version)}</strong></div>
      <p class="reg-summary">${esc(t(f.applicability))}</p>
      <div class="reg-actions"><button class="btn sm primary reg-detail" data-id="${f.id}">${esc(t(bi("تفاصيل المصدر والانطباق", "Source & Scope Details")))}</button><a class="btn sm" href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("المصدر الرسمي", "Official Source")))} ↗</a></div>
    </article>`).join("")}</div>`;
  } else if (sub === "sources") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("المرجع", "Reference")))}</th><th>${esc(t(bi("الجهة", "Authority")))}</th><th>${esc(t(bi("نوع المصدر", "Source Type")))}</th><th>${esc(t(bi("آخر تحديث معلن", "Published Update")))}</th><th>${esc(t(bi("تحققنا في", "Verified On")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th></th></tr></thead><tbody>
      ${REGULATORY_FRAMEWORKS.map(f => `<tr data-rec="${f.id}"><td><strong>${esc(f.acronym)}</strong><div class="reg-small">${esc(t(f.title))}</div></td><td>${esc(f.authority)}</td><td>${esc(t(f.kind))}</td><td>${esc(f.sourceUpdated || "—")}</td><td>${esc(f.verifiedOn)}</td><td><span class="badge ${statusBadge(f.status)}">${esc(f.status)}</span></td><td><a href="${esc(f.documentUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("فتح الوثيقة", "Open document")))} ↗</a></td></tr>`).join("")}
      </tbody></table></div><p class="reg-footnote">${esc(t(bi("تاريخ التحقق هو تاريخ مراجعة الروابط والنطاق في هذا الإصدار، وليس تاريخ اعتماد قانوني أو ضمان عدم صدور تحديث لاحق.", "Verification date records this release's source check; it is not legal approval or a guarantee that no later update exists.")))}</p></div>`;
  } else {
    const rows = [
      {id:"NCA-ECC-2024", level:bi("مشروط / غير محسوم", "Conditional / Undetermined"), why:bi("تحقق من صفة الجهة الحكومية التابعة أو ملكية/تشغيل/استضافة CNI.", "Verify government affiliation or CNI ownership, operation, or hosting.")},
      {id:"NCA-CCC-2024", level:bi("مشروط / غير محسوم", "Conditional / Undetermined"), why:bi("تحقق من دور CSP/CST ومن وقوع الطرف ضمن نطاق CCC، لا من مجرد وجود خدمة سحابية.", "Verify CSP/CST role and whether the party is in CCC scope, not merely whether cloud is used.")},
      {id:"SAMA-CSF-2017", level:bi("مرجع فقط – ليس التزامًا مفترضًا", "Reference only – not presumed applicable"), why:bi("لا يوجد افتراض بأن شركة العز عضو خاضع لإشراف ساما.", "No assumption that AlEzz is a SAMA-regulated Member Organization.")},
      {id:"SA-PDPL", level:bi("يتطلب تقييمًا", "Assessment required"), why:bi("حدد أنشطة معالجة البيانات الشخصية، مكان المعالجة، وأدوار المتحكم والمعالج والاستثناءات.", "Identify personal-data processing, location, controller/processor roles, and exclusions.")}
    ];
    body = `<div class="card"><div class="notice"><strong>${esc(t(bi("لا توجد نتيجة انطباق نهائية بعد.", "No final applicability decision yet.")))}</strong><p>${esc(t(bi("هذه مصفوفة فرز أولي لسيناريو شركة العز، وليست رأيًا قانونيًا. يجب توثيق أدلة كل قرار قبل تحويل الحالة إلى Applicable أو Not Applicable.", "This is an initial triage for the AlEzz scenario, not a legal opinion. Evidence must support each decision before changing a status to Applicable or Not Applicable.")))}</p></div>
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الإطار", "Framework")))}</th><th>${esc(t(bi("الحالة الأولية", "Initial Status")))}</th><th>${esc(t(bi("ما يجب التحقق منه", "What to Verify")))}</th></tr></thead><tbody>${rows.map(r => {const f=REGULATORY_FRAMEWORKS.find(x=>x.id===r.id);return `<tr><td><strong>${esc(f.acronym)}</strong></td><td><span class="badge amber">${esc(t(r.level))}</span></td><td>${esc(t(r.why))}</td></tr>`}).join("")}</tbody></table></div>
      <p class="reg-footnote">${esc(t(bi("الحالة الأولية لا تُستخدم لإصدار تقرير امتثال أو اعتماد رسمي.", "Initial statuses must not be used to issue a compliance or certification report.")))}</p></div>`;
  }
  return head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("المكتبة التنظيمية", "Regulatory Library"), bi("مصادر رسمية، إصدارات، ونطاق انطباق قبل استيراد أي ضابط.", "Official sources, versions, and applicability before importing any controls.")) +
    `<div class="reg-intro"><div><strong>${esc(t(bi("TadreebBox Regulatory Library", "TadreebBox Regulatory Library")))}</strong><p>${esc(t(bi("مرجع مركزي للأطر واللوائح. لا يتضمن هذا الإصدار كتالوج ضوابط رسمية أو Mapping بين الأطر.", "A central registry for frameworks and regulations. This release contains no official control catalog or cross-framework mapping.")))}</p></div><div class="reg-stats"><span><b>4</b> ${esc(t(bi("أطر مسجلة", "Frameworks")))}</span><span><b>0</b> ${esc(t(bi("ضوابط مستوردة", "Controls imported")))}</span></div></div>
    <div class="subtabs"><button class="subtab${sub === "frameworks" ? " active" : ""}" data-sub="frameworks">${esc(t(bi("الأطر", "Frameworks")))}</button><button class="subtab${sub === "sources" ? " active" : ""}" data-sub="sources">${esc(t(bi("سجل المصادر", "Source Register")))}</button><button class="subtab${sub === "applicability" ? " active" : ""}" data-sub="applicability">${esc(t(bi("مصفوفة الانطباق", "Applicability")))}</button></div>${body}`;
}
