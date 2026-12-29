/** DOM-agnostic governance, document, and obligation view renderers. */

export function renderGovView({ curSub, bi, t, esc, ltr, head }) {
  const sub = curSub || "org";
  const tabs = [["org", bi("الهيكل التنظيمي", "Org Chart")], ["com", bi("اللجنة الإشرافية", "Committee")], ["raci", bi("مصفوفة RACI", "RACI")], ["sod", bi("فصل المهام", "SoD")]];
  let body = "";
  if (sub === "org") {
    body = `<div class="card"><div class="org-tree">
      <div class="org-node ceo"><strong>${esc(t(bi("د. طارق المنصور", "Dr. Tariq Al-Mansour")))}</strong><span>${esc(t(bi("الرئيس التنفيذي", "CEO")))}</span></div>
      <div class="org-line"></div>
      <div class="org-row">
        <div class="org-node conflict"><strong>${esc(t(bi("مدير تقنية المعلومات", "IT Director")))}</strong><span>${esc(t(bi("مسؤول التشغيل", "IT Operations")))}</span></div>
        <div class="org-node"><strong>${esc(t(bi("هند السليم", "Hind Al-Saleem")))}</strong><span>${esc(t(bi("المراجعة الداخلية", "Internal Audit")))}</span></div>
      </div>
      <div class="org-line"></div>
      <div class="org-node conflict"><strong>${esc(t(bi("خالد الزهراني — الأمن السيبراني", "Khalid Al-Zahrani — Cyber")))}</strong><span>${esc(t(bi("مخالفة 1-2: يرفع لمدير التقنية", "Violation 1-2: reports to IT Director")))}</span></div>
    </div></div>`;
  } else if (sub === "com") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("العضو", "Member")))}</th><th>${esc(t(bi("العضوية", "Membership")))}</th></tr></thead><tbody>
      <tr><td>${esc(t(bi("د. طارق المنصور (رئيس)", "Dr. Tariq Al-Mansour (Chair)")))}</td><td><span class="badge blue">${esc(t(bi("دائم", "Permanent")))}</span></td></tr>
      <tr><td>${esc(t(bi("مدير تقنية المعلومات", "IT Director")))}</td><td><span class="badge blue">${esc(t(bi("دائم", "Permanent")))}</span></td></tr>
      <tr><td>${esc(t(bi("قائد الأمن السيبراني", "CISO")))}</td><td><span class="badge red">${esc(t(bi("بدعوة فقط (فجوة)", "Invited Only (Gap)")))}</span></td></tr>
    </tbody></table></div></div>`;
  } else if (sub === "raci") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("النشاط", "Activity")))}</th><th>CEO</th><th>IT</th><th>CISO</th><th>Audit</th><th>${esc(t(bi("الملاحظة", "Flag")))}</th></tr></thead><tbody>
      <tr><td>${esc(t(bi("اعتماد السياسات", "Policy Approval")))}</td><td>A</td><td>I</td><td>R</td><td>I</td><td><span class="badge green">OK</span></td></tr>
      <tr><td>${esc(t(bi("خطة الحوادث", "IR Plan")))}</td><td>A</td><td>A</td><td>R</td><td>C</td><td><span class="badge red">${esc(t(bi("اثنان A", "Double A")))}</span></td></tr>
      <tr><td>${esc(t(bi("المراجعة الدورية للأصول", "Asset Review")))}</td><td>I</td><td>R</td><td>C</td><td>I</td><td><span class="badge red">${esc(t(bi("بلا A", "Zero A")))}</span></td></tr>
      <tr><td>${esc(t(bi("التدقيق المستقل", "Independent Audit")))}</td><td>I</td><td>A</td><td>C</td><td>R</td><td><span class="badge red">${esc(t(bi("خلل استقلالية", "Independence Flaw")))}</span></td></tr>
    </tbody></table></div></div>`;
  } else {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("المستخدم", "User")))}</th><th>${esc(t(bi("الأدوار", "Roles")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th></tr></thead><tbody>
      <tr><td>${ltr("m.salem@alezz-training.example")}</td><td>${esc(t(bi("نشر للإنتاج + اعتماد التغيير", "Deploy to Production + Approve Change")))}</td><td><span class="badge red">${esc(t(bi("تعارض SoD", "SoD Conflict")))}</span></td></tr>
      <tr><td>${ltr("s.omari@alezz-training.example")}</td><td>${esc(t(bi("قائدة GRC", "GRC Lead")))}</td><td><span class="badge green">OK</span></td></tr>
    </tbody></table></div></div>`;
  }
  return head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الحوكمة", "Governance"), bi("الهيكل التنظيمي واللجنة وRACI وفصل المهام.", "Org structure, committee, RACI, and SoD.")) +
    `<div class="subtabs">${tabs.map(x => `<button class="subtab${sub === x[0] ? " active" : ""}" type="button" data-sub="${x[0]}">${esc(t(x[1]))}</button>`).join("")}</div>${body}`;
}

export function renderDocsView({ curSub, bi, t, esc, ltr, head, SEED_DOCS, TODAY, SEED_EXCEPTIONS }) {
  const sub = curSub || "library";
  let body = "";
  if (sub === "library") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الوثيقة", "Document")))}</th><th>${esc(t(bi("النوع", "Type")))}</th><th>${esc(t(bi("اعتمدها", "Approver")))}</th><th>${esc(t(bi("المراجعة القادمة", "Next Review")))}</th><th></th></tr></thead><tbody>
      ${SEED_DOCS.map(d => `<tr data-rec="${d.id}"><td>${ltr(d.id)}</td><td><strong>${esc(t(d.title))}</strong></td><td>${esc(t(d.type))}</td>
        <td>${esc(t(d.approver))}</td><td>${d.nextReview < TODAY ? `<span class="badge red">${ltr(d.nextReview)}</span>` : ltr(d.nextReview)}</td>
        <td><button class="btn sm od" type="button" data-id="${d.id}">${esc(t(bi("فتح", "Read")))}</button></td></tr>`).join("")}
    </tbody></table></div></div>`;
  } else {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("السبب", "Reason")))}</th><th>${esc(t(bi("الانتهاء", "Expiry")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th></tr></thead><tbody>
      ${SEED_EXCEPTIONS.map(e => `<tr data-rec="${e.id}"><td>${ltr(e.id)}</td><td>${ltr(e.ctrl)}</td><td>${esc(t(e.reason))}</td><td>${ltr(e.expiry)}</td>
        <td>${e.expiry < TODAY ? `<span class="badge red">${esc(t(bi("ساري (منتهي!)", "Active (Expired!)")))}</span>` : `<span class="badge green">${esc(t(bi("ساري", "Active")))}</span>`}</td></tr>`).join("")}
    </tbody></table></div></div>`;
  }
  return head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الوثائق", "Documents"), bi("مكتبة السياسات وسجل الاستثناءات.", "Policy library and exceptions register.")) +
    `<div class="subtabs"><button class="subtab${sub === "library" ? " active" : ""}" data-sub="library">${esc(t(bi("المكتبة", "Library")))}</button><button class="subtab${sub === "exceptions" ? " active" : ""}" data-sub="exceptions">${esc(t(bi("الاستثناءات", "Exceptions")))}</button></div>${body}`;
}

export function renderObligationsView({ curSub, bi, t, esc, ltr, head, SEED_OBLIGATIONS }) {
  const sub = curSub || "register";
  const body = sub === "register"
    ? `<div class="card"><p style="margin-top:0;font-size:12.5px">${esc(t(bi("سجل أولي للمراجع التنظيمية. حالات الانطباق مؤقتة ولا تمثل رأياً قانونياً أو تأكيد امتثال.", "Initial regulatory register. Applicability statuses are provisional and are not legal determinations or compliance attestations.")))}</p>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الإطار", "Framework")))}</th><th>${esc(t(bi("الكيان", "Entity")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th>${esc(t(bi("السبب / الإجراء التالي", "Rationale / Next Step")))}</th></tr></thead><tbody>
      ${SEED_OBLIGATIONS.map(o => `<tr data-rec="${o.id}"><td>${ltr(o.id)}</td><td>${ltr(o.fw)}</td><td>${esc(t(o.entity))}</td>
        <td><span class="badge ${o.status === "Assessment Required" ? "amber" : o.status === "Reference Only" ? "slate" : "blue"}">${esc(t(o.status === "Assessment Required" ? bi("يتطلب التقييم", "Assessment Required") : o.status === "Reference Only" ? bi("مرجع فقط", "Reference Only") : bi("قيد التحقق", "Pending Assessment")))}</span></td>
        <td>${esc(t(o.just))}</td></tr>`).join("")}</tbody></table></div></div>`
    : `<div class="card"><div class="empty-state"><h2>${esc(t(bi("الربط بين الأطر مؤجل", "Cross-framework mapping is deferred")))}</h2><p>${esc(t(bi("لم يتم بعد استيراد الضوابط الرسمية أو مطابقتها. سننشئ جدول الربط بعد استخراج كل ضابط والتحقق من رقمه ومصدره ونطاقه.", "No official controls have been imported or cross-mapped yet. The mapping table will be built after each control's identifier, source, and scope are verified.")))}</p></div></div>`;
  return head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الالتزامات", "Obligations"), bi("سجل أولي للانطباق؛ الربط بين الضوابط مؤجل للمرحلة التالية.", "Initial applicability register; control mapping is deferred.")) +
    `<div class="subtabs"><button class="subtab${sub === "register" ? " active" : ""}" data-sub="register">${esc(t(bi("سجل الانطباق", "Applicability Register")))}</button><button class="subtab${sub === "map" ? " active" : ""}" data-sub="map">${esc(t(bi("الربط بين الأطر", "Cross-Mapping")))}</button></div>${body}`;
}
