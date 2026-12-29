/** DOM-agnostic assessment and assurance view renderers. */

export function renderControlsView({ curSub, ctrlQuery, SEED_CONTROLS, state, bi, t, esc, ltr, head }) {
  const sub = curSub || "library";
  let body = "";
  if (sub === "library") {
    const list = SEED_CONTROLS.filter(c => !ctrlQuery || (c.id + t(c.title)).toLowerCase().includes(ctrlQuery.toLowerCase()));
    body = `<div class="card"><div class="filters"><input class="field" id="cq" placeholder="${esc(t(bi("بحث برمز الضابط (مثل 2-12-3-5)...", "Search control code...")))}" value="${esc(ctrlQuery)}" style="min-width:240px"></div>
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الرمز", "Code")))}</th><th>${esc(t(bi("المجال", "Domain")))}</th><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("الدليل", "EV")))}</th></tr></thead><tbody>
      ${list.map(c => `<tr data-rec="${c.id}"><td>${ltr(c.id)}</td><td>${esc(t(c.dom))}</td><td><strong>${esc(t(c.title))}</strong></td><td>${c.ev ? `<button class="btn sm jev" data-ev="${c.ev}">${ltr(c.ev)}</button>` : "—"}</td></tr>`).join("")}
      </tbody></table></div></div>`;
  } else if (sub === "assess") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("تقييم المالك", "Self-Claim")))}</th><th>${esc(t(bi("التحقق", "Verified")))}</th><th>${esc(t(bi("الدليل", "EV")))}</th></tr></thead><tbody>
      ${SEED_CONTROLS.map(c => { const s = state.ctrls[c.id]; return `<tr><td>${ltr(c.id)} · ${esc(t(c.title))}</td><td><span class="badge slate">${esc(c.self)}</span></td>
        <td><select class="field cst" data-id="${c.id}"><option value="unassessed"${s.st==="unassessed"?" selected":""}>${esc(t(bi("غير مقيم", "Unassessed")))}</option><option value="implemented"${s.st==="implemented"?" selected":""}>${esc(t(bi("مطبق كلياً", "Implemented")))}</option><option value="partial"${s.st==="partial"?" selected":""}>${esc(t(bi("مطبق جزئياً", "Partial")))}</option><option value="not"${s.st==="not"?" selected":""}>${esc(t(bi("غير مطبق", "Not Implemented")))}</option><option value="na"${s.st==="na"?" selected":""}>${esc(t(bi("لا ينطبق", "N/A")))}</option></select></td>
        <td>${s.ev ? ltr(s.ev) : "—"}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  } else {
    body = `<div class="card"><h2>${esc(t(bi("منهجية التقييم ومعايير قبول الأدلة", "Methodology & Evidence Rules")))}</h2>
      <ul style="font-size:13px;line-height:1.8;padding-inline-start:20px">
        <li>${esc(t(bi("مطبق كلياً = 1 (يتطلب دليلاً مقبولاً، وبدونه يساوي 0).", "Implemented = 1 (requires valid evidence; otherwise scores 0).")))}</li>
        <li>${esc(t(bi("مطبق جزئياً = 0.5 | غير مطبق = 0 | لا ينطبق = يُستبعد فقط مع مبرر مكتوب.", "Partial = 0.5 | Not Implemented = 0 | N/A = excluded only when justified.")))}</li>
        <li>${esc(t(bi("شروط الدليل المقبول: تاريخ واضح + اسم النظام + مصدر موثوق + مطابقة النطاق.", "Evidence criteria: clear date + system name + verifiable source + full scope match.")))}</li>
      </ul></div>`;
  }
  return head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الضوابط", "Controls"), bi("مكتبة أمثلة الضوابط التدريبية ومنهجية التقييم والتقييم الذاتي.", "Illustrative training controls, methodology, and self-assessment; not imported from official frameworks.")) +
    `<div class="subtabs"><button class="subtab${sub === "library" ? " active" : ""}" data-sub="library">${esc(t(bi("مكتبة أمثلة الضوابط التدريبية", "Illustrative Controls Library")))}</button><button class="subtab${sub === "method" ? " active" : ""}" data-sub="method">${esc(t(bi("منهجية التقييم", "Methodology")))}</button><button class="subtab${sub === "assess" ? " active" : ""}" data-sub="assess">${esc(t(bi("التقييم الذاتي", "Self-Assessment")))}</button></div>${body}`;
}

export function renderEvidenceView({ evQuery, SEED_EVIDENCE, bi, t, esc, ltr, head }) {
  const list = SEED_EVIDENCE.filter(e => !evQuery || (e.id + t(e.name) + e.ctrl).toLowerCase().includes(evQuery.toLowerCase()));
  return head(bi("الضمان", "Assurance"), bi("الأدلة", "Evidence Vault"), bi("فحص الأدلة المرفوعة والتأكد من التاريخ والنظام والمصدر.", "Inspect artifacts for date, system, source, and completeness.")) + `
    <div class="card"><div class="filters"><input class="field" id="eq" placeholder="${esc(t(bi("بحث برقم الدليل EV-...", "Search EV-...")))}" value="${esc(evQuery)}"></div>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الدليل", "Artifact")))}</th><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("النظام", "System")))}</th><th>${esc(t(bi("التاريخ", "Date")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th></th></tr></thead><tbody>
      ${list.map(e => `<tr data-rec="${e.id}"><td>${ltr(e.id)}</td><td><strong>${esc(t(e.name))}</strong></td><td>${ltr(e.ctrl)}</td><td>${ltr(e.sys)}</td><td>${e.date ? ltr(e.date) : `<span class="badge red">${esc(t(bi("ناقص", "Missing")))}</span>`}</td>
        <td><span class="badge ${e.valid ? "green" : "red"}">${esc(t(e.valid ? bi("صالح للفحص", "Inspectable") : bi("ضعيف/مرفوض", "Weak/Rejected")))}</span></td>
        <td><button class="btn sm oev" data-id="${e.id}">${esc(t(bi("معاينة", "Preview")))}</button></td></tr>`).join("")}
      </tbody></table></div></div>`;
}

export function renderSamaView({ curSub, SEED_SAMA, state, bi, t, esc, head }) {
  const sub = curSub || "assess";
  let body = sub === "levels"
    ? `<div class="card"><h2>${esc(t(bi("مستويات النضج 0–5 (تمرين تعليمي؛ الحد الأدنى 3 للمنشآت الأعضاء)", "Maturity Levels 0–5 (learning exercise; Level 3 minimum for Member Organizations)")))}</h2>
      <p style="font-size:13px">${esc(t(bi("المستوى 0 غير موجود | 1 عشوائي | 2 قابل للتكرار جزئياً | 3 معرّف ومنفذ باستمرار (الهدف) | 4 مُدار بالمؤشرات | 5 محسّن آلياً.", "L0 None | L1 Ad-hoc | L2 Repeatable | L3 Defined (Target) | L4 Managed | L5 Optimized.")))}</p></div>`
    : `<div class="card"><div class="filters"><button class="btn primary sm" id="chkSama">${esc(t(bi("تحقق من الإجابات", "Check Answers")))}</button></div>
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("المجال", "Subdomain")))}</th><th>${esc(t(bi("وصف الوضع الحالي", "Interview Narrative")))}</th><th>${esc(t(bi("المستوى", "Level")))}</th></tr></thead><tbody>
      ${SEED_SAMA.map(s => `<tr><td><strong>${esc(t(s.dom))}</strong></td><td style="font-size:12.5px">${esc(t(s.desc))}</td>
        <td><select class="field ssel" data-id="${s.id}"><option value="">—</option>${[0,1,2,3,4,5].map(v => `<option value="${v}"${state.sama[s.id]===v?" selected":""}>${v}</option>`).join("")}</select>
        ${state.sama[s.id] !== "" && state.sama[s.id] < 3 ? `<span class="badge red">${esc(t(bi("دون الهدف", "< L3")))}</span>` : ""}</td></tr>`).join("")}
      </tbody></table></div></div>`;
  return head(bi("الضمان", "Assurance"), bi("مختبر مرجعي لإطار SAMA CSF", "SAMA CSF Reference Lab"), bi("تمرين تعليمي مستقل؛ لا يفترض خضوع شركة العز لإشراف ساما.", "Standalone learning exercise; does not imply AlEzz is SAMA-regulated.")) +
    `<div class="subtabs"><button class="subtab${sub === "assess" ? " active" : ""}" data-sub="assess">${esc(t(bi("تقييم النضج", "Assessment")))}</button><button class="subtab${sub === "levels" ? " active" : ""}" data-sub="levels">${esc(t(bi("مستويات النضج", "Levels")))}</button></div>${body}`;
}

export function renderPrivacyView({ curSub, SEED_ROPA, state, bi, t, esc, ltr, head }) {
  const sub = curSub || "ropa";
  let body = sub === "ropa"
    ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("النشاط", "Activity")))}</th><th>${esc(t(bi("الحفظ المسجل / السياسة", "Ret / Policy")))}</th><th>${esc(t(bi("نقل دولي / TIA", "Cross-Border / TIA")))}</th><th>${esc(t(bi("حساسة", "Sensitive")))}</th></tr></thead><tbody>
      ${SEED_ROPA.map(p => `<tr data-rec="${p.id}"><td>${ltr(p.id)}</td><td>${esc(t(p.act))}</td>
        <td>${t(p.ret) !== t(p.pol) ? `<span class="badge red">${esc(t(p.ret))} / ${esc(t(p.pol))}</span>` : `${esc(t(p.ret))}`}</td>
        <td>${p.xb && !p.tia ? `<span class="badge red">${esc(t(bi("نعم — بدون TIA", "Yes — No TIA")))}</span>` : esc(t(p.xb ? bi("نعم", "Yes") : bi("لا", "No")))}</td>
        <td>${p.id === "PRV-04" ? `<span class="badge red">${esc(t(bi("نعم (بيانات صحية)", "Yes (Health Data)")))}</span>` : esc(t(p.sens ? bi("نعم", "Yes") : bi("لا", "No")))}</td></tr>`).join("")}
      </tbody></table></div></div>`
    : `<div class="card" data-rec="INC-2026-114"><h2>${ltr("INC-2026-114")} — ${esc(t(bi("حادثة تسرب بيانات", "Data Breach Incident")))}</h2>
      <p style="font-size:13px">${esc(t(bi("وقت الاكتشاف:", "Discovered:")))} ${ltr("2026-11-10 14:00 (+03:00)")} · <span class="badge red">${esc(t(bi("متأخرة حسب تاريخ المحاكاة", "Overdue against simulation date")))}</span></p>
      <div class="filters"><input class="field" id="bi" placeholder="YYYY-MM-DD HH:MM" value="${esc(state.breachAns)}"><button class="btn primary sm" id="bchk">${esc(t(bi("تحقق من الموعد", "Check Deadline")))}</button></div></div>`;
  return head(bi("الضمان", "Assurance"), bi("الخصوصية", "Privacy"), bi("سجل أنشطة المعالجة وموعد الإبلاغ خلال 72 ساعة.", "RoPA and 72-hour breach deadline.")) +
    `<div class="subtabs"><button class="subtab${sub === "ropa" ? " active" : ""}" data-sub="ropa">${esc(t(bi("سجل المعالجة", "RoPA")))}</button><button class="subtab${sub === "incidents" ? " active" : ""}" data-sub="incidents">${esc(t(bi("الحوادث", "Incidents")))}</button></div>${body}`;
}

export function renderAuditView({ curSub, SEED_WP1, SEED_WP2, SEED_FINDING, state, TODAY, daysBetween, bi, t, esc, ltr, head }) {
  const sub = curSub || "wp1";
  let body = "";
  if (sub === "wp1") {
    body = `<div class="card" data-rec="WP-01"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الموظف", "Emp")))}</th><th>${esc(t(bi("آخر يوم عمل", "Last Day")))}</th><th>${esc(t(bi("تعطيل الحساب", "Disabled")))}</th><th>${esc(t(bi("الفرق", "Delta")))}</th></tr></thead><tbody>
      ${SEED_WP1.map(r => { const d = daysBetween(r.last, r.dis); return `<tr><td>${ltr(r.emp)}</td><td>${ltr(r.last)}</td><td>${ltr(r.dis)}</td><td>${d > 1 ? `<span class="badge red">${ltr(d + "d")}</span>` : `<span class="badge green">${ltr(d + "d")}</span>`}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  } else if (sub === "wp2") {
    body = `<div class="card" data-rec="WP-02"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الاعتماد", "Approved")))}</th><th>${esc(t(bi("التنفيذ", "Deployed")))}</th><th>${esc(t(bi("النتيجة", "Result")))}</th></tr></thead><tbody>
      ${SEED_WP2.map(r => { const bad = !r.app || r.app > r.dep; return `<tr><td>${ltr(r.id)}</td><td>${r.app ? ltr(r.app) : "—"}</td><td>${ltr(r.dep)}</td><td>${bad ? `<span class="badge red">${esc(t(bi("استثناء", "Exception")))}</span>` : `<span class="badge green">OK</span>`}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  } else if (sub === "wp3") {
    const ov = daysBetween("2026-09-13", TODAY);
    body = `<div class="card" data-rec="WP-03"><table class="kv-table"><tbody>
      <tr><th>${esc(t(bi("السياسة DOC-03", "Policy DOC-03")))}</th><td>${esc(t(bi("كل 90 يوماً", "Every 90 days")))}</td></tr>
      <tr><th>${esc(t(bi("آخر اختبار", "Last Test")))}</th><td>${ltr("2026-06-15")}</td></tr>
      <tr><th>${esc(t(bi("الموعد المستحق", "Due Date")))}</th><td>${ltr("2026-09-13")} — <span class="badge red">${ltr(ov)} ${esc(t(bi("يوم تأخير", "days overdue")))}</span></td></tr>
    </tbody></table></div>`;
  } else {
    const opts = [["Criteria", bi("المعيار", "Criteria")], ["Condition", bi("الحالة", "Condition")], ["Cause", bi("السبب", "Cause")], ["Impact", bi("الأثر", "Impact")], ["Recommendation", bi("التوصية", "Recommendation")]];
    body = `<div class="card"><div class="filters"><button class="btn primary sm" id="chkF">${esc(t(bi("فحص التصنيف", "Check Labels")))}</button></div>
      ${SEED_FINDING.map((f, i) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:10px;border:1px solid var(--border);border-radius:8px;margin-block-end:8px;flex-wrap:wrap">
        <div style="flex:1;min-width:220px;font-size:12.5px"><strong>${i + 1}.</strong> ${esc(t(f.text))}</div>
        <select class="field fsel" data-id="${f.id}"><option value="">—</option>${opts.map(o => `<option value="${o[0]}"${state.find[f.id]===o[0]?" selected":""}>${esc(t(o[1]))}</option>`).join("")}</select>
      </div>`).join("")}</div>`;
  }
  return head(bi("الضمان", "Assurance"), bi("التدقيق", "Audit"), bi("أوراق العمل WP-01 إلى WP-03 ومسودة الملاحظة.", "Workpapers WP-01..WP-03 and 5-part draft finding.")) +
    `<div class="subtabs"><button class="subtab${sub==="wp1"?" active":""}" data-sub="wp1">WP-01</button><button class="subtab${sub==="wp2"?" active":""}" data-sub="wp2">WP-02</button><button class="subtab${sub==="wp3"?" active":""}" data-sub="wp3">WP-03</button><button class="subtab${sub==="draft"?" active":""}" data-sub="draft">${esc(t(bi("مسودة الملاحظة", "Draft Finding")))}</button></div>${body}`;
}

export function renderVendorsView({ SEED_VENDORS, state, bi, t, esc, ltr, head }) {
  return head(bi("الضمان", "Assurance"), bi("الموردين", "Vendors"), bi("مراجعة الفئات والعقود وموقع تقديم الخدمة 4-1-3-2.", "Tiering, contracts, risk dates, and 4-1-3-2 SOC location."),
    `<span class="badge red">${esc(t(bi("بوابة الموردين: موقوفة (V-05)", "Handover Gate: Blocked (V-05)")))}</span>`) + `
    <div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("المورد", "Vendor")))}</th><th>${esc(t(bi("الموقع", "Location")))}</th><th>${esc(t(bi("الفئة", "Tier")))}</th><th>${esc(t(bi("التوقيع / التقييم", "Signed / Risk")))}</th><th>${esc(t(bi("بنود العقد", "Clauses")))}</th></tr></thead><tbody>
      ${SEED_VENDORS.map(v => `<tr data-rec="${v.id}"><td>${ltr(v.id)}</td><td><strong>${esc(t(v.name))}</strong><div style="font-size:11px;color:var(--muted)">${esc(t(v.svc))}</div></td>
        <td>${v.id === "V-05" ? `<span class="badge red">${esc(t(v.loc))}</span>` : esc(t(v.loc))}</td>
        <td><select class="field vts" data-id="${v.id}"><option value="1"${state.vTier[v.id]==="1"?" selected":""}>Tier 1</option><option value="2"${state.vTier[v.id]==="2"?" selected":""}>Tier 2</option><option value="3"${state.vTier[v.id]==="3"?" selected":""}>Tier 3</option></select></td>
        <td>${ltr(v.signed)}<br>${v.risk > v.signed ? `<span class="badge red">${ltr(v.risk)}</span>` : ltr(v.risk)}</td>
        <td><span class="badge ${v.breach ? "green" : "red"}">${esc(t(v.breach ? bi("مكتمل", "Complete") : bi("بند مفقود", "Missing SLA")))}</span></td></tr>`).join("")}
    </tbody></table></div></div>`;
}

export function renderContinuityView({ curSub, SEED_BIA, SEED_DR, bi, t, esc, ltr, head }) {
  const sub = curSub || "bia";
  const body = sub === "bia"
    ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("العملية", "Process")))}</th><th>MTPD</th><th>RTO</th><th>RPO</th><th>${esc(t(bi("النسخ", "Backup")))}</th><th>${esc(t(bi("الفحص", "Check")))}</th></tr></thead><tbody>
      ${SEED_BIA.map(b => `<tr data-rec="${b.id}"><td>${ltr(b.id)}</td><td>${esc(t(b.name))}</td><td>${ltr(b.mtpd+"h")}</td><td>${ltr(b.rto+"h")}</td><td>${ltr(b.rpo+"h")}</td><td>${ltr(b.bkp+"h")}</td>
        <td>${b.rto > b.mtpd ? `<span class="badge red">RTO &gt; MTPD</span>` : b.bkp > b.rpo ? `<span class="badge red">Bkp &gt; RPO</span>` : `<span class="badge green">OK</span>`}</td></tr>`).join("")}
      </tbody></table></div></div>`
    : `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("النظام", "System")))}</th><th>${esc(t(bi("التاريخ", "Date")))}</th><th>RTO</th><th>${esc(t(bi("الفعلي", "Actual")))}</th><th>${esc(t(bi("النتيجة", "Result")))}</th></tr></thead><tbody>
      ${SEED_DR.map(d => `<tr><td>${esc(t(d.sys))}</td><td>${ltr(d.date)}</td><td>${ltr(d.rto+"h")}</td><td>${ltr(d.actual+"h")}</td><td><span class="badge ${d.ok?"green":"red"}">${esc(t(d.ok?bi("نجاح","Pass"):bi("فشل","Fail")))}</span></td></tr>`).join("")}
      </tbody></table></div></div>`;
  return head(bi("الضمان", "Assurance"), bi("الاستمرارية", "Continuity"), bi("تحليل أثر الأعمال واختبار التعافي.", "BIA consistency and DR test log.")) +
    `<div class="subtabs"><button class="subtab${sub==="bia"?" active":""}" data-sub="bia">${esc(t(bi("تحليل أثر الأعمال", "BIA")))}</button><button class="subtab${sub==="dr"?" active":""}" data-sub="dr">${esc(t(bi("اختبار التعافي", "DR Test")))}</button></div>${body}`;
}

export function renderFinalAssessmentView({ state, SEED_FINAL, SEED_RISKS, TODAY, calcCtrlMetrics, bi, t, esc, ltr, head }) {
  const score = state.finalSubmitted ? SEED_FINAL.filter(f => state.fa[f.id].st === f.exp).length : 0;
  const cm = calcCtrlMetrics();
  const highOpen = SEED_RISKS.filter(r => r.status === "Open" && r.l * r.i >= 10).length;
  const signoffReady = state.finalSubmitted && score === 11 && cm.warn === 0 && cm.gaps === 0;
  const signoffState = signoffReady ? "ready" : (state.finalSubmitted ? "review" : "blocked");
  const signoffLabel = signoffReady ? bi("جاهز للمراجعة الإدارية", "Ready for management review")
    : state.finalSubmitted ? bi("يتطلب معالجة فجوات", "Gaps require remediation") : bi("مسودة — بانتظار الإرسال", "Draft — pending submission");
  return head(bi("التقييم", "Assessment"), bi("التقييم النهائي", "Final Assessment"), bi("مراجعة 11 ضابطاً وملخص جاهزية الإدارة.", "11-control verification and management readiness summary."),
    `<button class="btn primary" id="subFinal">${esc(t(bi("إرسال التقييم", "Submit Assessment")))}</button>`) +
    `<div class="card signoff-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div><div class="eyebrow" style="font-size:10px;color:var(--teal)">${esc(t(bi("اعتماد جاهزية الإدارة", "BOARD READINESS SIGN-OFF")))}</div>
        <h2 style="margin:5px 0">${esc(t(bi("ملخص اعتماد التقييم", "Assessment Sign-off Summary")))}</h2>
        <p style="margin:0;font-size:12px;color:var(--muted)">${esc(t(bi("مخرج إداري تجريبي — لا يمثل شهادة امتثال أو رأياً تدقيقياً.", "Demo management artifact — not a compliance certificate or audit opinion.")))}</p></div>
        <span class="signoff-status ${signoffState}">${signoffReady ? "✓ " : "● "}${esc(t(signoffLabel))}</span>
      </div>
      <div class="grid-4" style="margin-top:14px">
        <div class="kpi"><span>${esc(t(bi("نتيجة التقييم", "Assessment result")))}</span><strong>${ltr((state.finalSubmitted ? score : 0) + "/11")}</strong></div>
        <div class="kpi"><span>${esc(t(bi("الضوابط الموزونة", "Evidence-weighted score")))}</span><strong>${ltr(cm.pct+"%")}</strong></div>
        <div class="kpi"><span>${esc(t(bi("فجوات أدلة", "Evidence gaps")))}</span><strong>${ltr(cm.gaps)}</strong></div>
        <div class="kpi"><span>${esc(t(bi("مخاطر مرتفعة/حرجة مفتوحة", "Open high/critical risks")))}</span><strong>${ltr(highOpen)}</strong></div>
      </div>
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px;font-size:11px;color:var(--muted)">
        <span>${esc(t(bi("تاريخ المحاكاة", "Simulation date")))}: ${ltr(TODAY)}</span>
        <span>${esc(t(bi("المراجع", "Assessor")))}: ${esc(t(bi("محلل GRC تجريبي", "Demo GRC Analyst")))}</span>
        <span>${esc(t(bi("البيئة", "Environment")))}: AlEzz fictional training scenario</span>
      </div>
      <div style="margin-top:12px;padding:10px;border-radius:8px;background:var(--bg);font-size:12px">
        <strong>${esc(t(bi("أولوية القرار", "Decision priority")))}</strong>:
        ${esc(t(signoffReady ? bi("يمكن رفع الملخص للمراجعة الإدارية بعد التحقق المستقل من الأدلة.", "The summary may be submitted for management review after independent evidence validation.") : bi("لا تعتمد النتيجة قبل معالجة فجوات الضوابط والأدلة ومراجعة المخاطر المفتوحة.", "Do not rely on this result until control/evidence gaps are addressed and open risks reviewed.")))}
      </div>
      <div class="no-print" style="margin-top:12px"><button class="btn" id="printSignoff" type="button">${esc(t(bi("طباعة ملخص الجاهزية", "Print Readiness Summary")))}</button></div>
    </div>
    <div class="card">${state.finalSubmitted ? `<p style="margin-top:0;font-weight:700">${ltr(score + " / 11")} ${esc(t(bi("إجابات مطابقة لمفتاح السيناريو", "scenario answers matching expected outcomes")))}</p>` : ""}
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("روابط مرجعية", "References")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th>${state.finalSubmitted ? `<th>${esc(t(bi("النتيجة", "Result")))}</th>` : ""}</tr></thead><tbody>
      ${SEED_FINAL.map(f => {
        const a = state.fa[f.id], ok = a.st === f.exp;
        return `<tr><td>${ltr(f.ctrl)} · <strong>${esc(t(f.title))}</strong></td>
          <td>${f.refs.map(r => `<button class="btn sm fref" data-mod="${r.mod}" data-sub="${r.sub}" data-id="${r.id}">${ltr(r.lbl)}</button>`).join(" ")}</td>
          <td><select class="field fst" data-id="${f.id}"><option value="">—</option>
            <option value="implemented"${a.st==="implemented"?" selected":""}>${esc(t(bi("مطبق كلياً", "Implemented")))}</option>
            <option value="partial"${a.st==="partial"?" selected":""}>${esc(t(bi("مطبق جزئياً", "Partial")))}</option>
            <option value="not"${a.st==="not"?" selected":""}>${esc(t(bi("غير مطبق", "Not Implemented")))}</option>
            <option value="na"${a.st==="na"?" selected":""}>${esc(t(bi("لا ينطبق", "N/A")))}</option>
          </select></td>
          ${state.finalSubmitted ? `<td>${ok ? `<span class="badge green">✓</span>` : `<span class="badge red">×</span> <span style="font-size:11px;color:var(--muted)">${esc(t(f.hint))}</span>`}</td>` : ""}</tr>`;
      }).join("")}</tbody></table></div></div>`;
}
