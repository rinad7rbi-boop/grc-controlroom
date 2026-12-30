import { createTadreeBoxStateManager } from "./state/store.js";
import { migrateState, UnsupportedSchemaVersionError } from "./state/migrations.js";
import { loadRegulatoryFrameworks } from "./modules/regulatory.js";
import { renderAssetsView } from "./modules/assets.js";
import { renderRiskView } from "./modules/risks.js";
import { renderGovView, renderDocsView, renderObligationsView } from "./modules/governance.js";
import { renderRegulatoryView } from "./modules/regulatory.js";
import { renderControlsView, renderEvidenceView, renderSamaView, renderPrivacyView, renderAuditView, renderVendorsView, renderContinuityView, renderFinalAssessmentView } from "./modules/assessment.js";

let TODAY = "2026-11-15";
const STORAGE_KEY = "grc_controlroom_sim_v3";
const SCHEMA_VERSION = 3;
const PRIORITY_WEIGHT = { High: 2, Medium: 1 };
const VALID_STATUS = new Set(["unassessed", "implemented", "partial", "not", "na"]);
const VALID_EV = new Set(["pending", "acceptable", "defective"]);

/* Bilingual helper */
const bi = (ar, en) => ({ ar, en });
const t = obj => (typeof obj === "string" ? obj : obj?.[state.lang] ?? obj?.ar ?? obj?.en ?? "");
const ltr = s => `<span class="ltr-token" dir="ltr">${esc(s)}</span>`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtSAR = n => new Intl.NumberFormat("en-SA-u-nu-latn", { style: "currency", currency: "SAR", maximumFractionDigits: 0 }).format(Number.isFinite(n) ? n : 0);
const fmtNum = n => new Intl.NumberFormat("en-SA-u-nu-latn", { maximumFractionDigits: 1 }).format(Number.isFinite(n) ? n : 0);
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
const clamp = (v, min, max) => { const n = Number(v); if (!Number.isFinite(n)) return min; return max === undefined ? Math.max(min, n) : Math.min(max, Math.max(min, n)); };
const riskLvl = sc => sc >= 16 ? "Critical" : sc >= 10 ? "High" : sc >= 5 ? "Medium" : sc >= 1 ? "Low" : "Unscored";
const lvlBadge = l => ({ Critical: "red", High: "amber", Medium: "blue", Low: "green" }[l] || "slate");
const lvlText = l => ({
  Critical: t(bi("حرج", "Critical")),
  High: t(bi("مرتفع", "High")),
  Medium: t(bi("متوسط", "Medium")),
  Low: t(bi("منخفض", "Low")),
  Unscored: t(bi("غير مقيم", "Unscored"))
}[l] || l);

/* ===================== NAVIGATION & UI STRINGS ===================== */
const UI = {
  brandTitle: bi("تدريب بوكس", "TadreebBox"),
  brandSub: bi("منصة GRC والجاهزية", "GRC & Assurance Platform"),
  dateLbl: bi("تاريخ اليوم:", "Today:"),
  roleLbl: bi("محلل GRC", "GRC Analyst"),
  searchPh: bi("ابحث برقم السجل: AST-، RSK-، DOC-، EV-، V-، INC-، WP- أو رمز ضابط...", "Search ID: AST-, RSK-, DOC-, EV-, V-, INC-, WP-, or control code..."),
  importBtn: bi("استيراد JSON", "Import JSON"),
  exportBtn: bi("تصدير JSON", "Export JSON"),
  resetBtn: bi("إعادة ضبط", "Reset Demo"),
  close: bi("إغلاق", "Close"),
  done: bi("تم", "Done"),
  cancel: bi("إلغاء", "Cancel"),
  confirmReset: bi("إعادة ضبط الكل", "Reset Everything"),
  simBanner: bi(
    "<strong>بيئة تدريبية</strong> — جميع الأسماء والبيانات وهمية. أمثلة الضوابط القديمة توضيحية فقط، وليست نصوصاً تنظيمية رسمية أو قرار انطباق أو شهادة امتثال.",
    "<strong>SIMULATION ENVIRONMENT</strong> — All names and data are fictional. The legacy control examples are illustrative only—not official regulatory text, an applicability decision, or compliance certification."
  ),
  returnBanner: bi("تتصفح الآن سجلاً مرجعياً لـ <strong>التقييم النهائي</strong>.", "Inspecting a cross-reference for <strong>Final Assessment</strong>."),
  returnBtn: bi("← العودة إلى التقييم النهائي", "← Return to Final Assessment"),
  noHits: bi("لا توجد سجلات مطابقة", "No matching records")
};

const NAV_GROUPS = [
  { label: bi("مساحة العمل", "WORKSPACE"), items: [
    { id: "missions", label: bi("المهام", "Missions"), badge: () => `${state.missionsDone.length}/14` },
    { id: "dashboard", label: bi("لوحة المعلومات", "Dashboard") }
  ]},
  { label: bi("المخاطر والأصول", "RISK & ASSETS"), items: [
    { id: "assets", label: bi("الأصول", "Assets"), badge: () => SEED_ASSETS.length },
    { id: "risks", label: bi("المخاطر", "Risks"), badge: () => SEED_RISKS.length + SEED_PENDING.length }
  ]},
  { label: bi("الحوكمة والامتثال", "GOVERNANCE & COMPLIANCE"), items: [
    { id: "governance", label: bi("الحوكمة", "Governance") },
    { id: "documents", label: bi("الوثائق", "Documents"), badge: () => SEED_DOCS.length },
    { id: "regulatory", label: bi("المكتبة التنظيمية", "Regulatory Library"), badge: () => 4 },
    { id: "obligations", label: bi("الالتزامات", "Obligations"), badge: () => SEED_OBLIGATIONS.length },
    { id: "controls", label: bi("الضوابط", "Controls"), badge: () => SEED_CONTROLS.length }
  ]},
  { label: bi("الضمان", "ASSURANCE"), items: [
    { id: "evidence", label: bi("الأدلة", "Evidence"), badge: () => SEED_EVIDENCE.length },
    { id: "sama", label: bi("ساما", "SAMA") },
    { id: "privacy", label: bi("الخصوصية", "Privacy"), badge: () => SEED_ROPA.length },
    { id: "audit", label: bi("التدقيق", "Audit"), badge: () => "3 WP" },
    { id: "vendors", label: bi("الموردين", "Vendors"), badge: () => SEED_VENDORS.length },
    { id: "continuity", label: bi("الاستمرارية", "Continuity"), badge: () => SEED_BIA.length }
  ]},
  { label: bi("التقييم", "ASSESSMENT"), items: [
    { id: "final", label: bi("التقييم النهائي", "Final Assessment"), badge: () => "11" }
  ]}
];

/* ===================== SEED DATA (ALEZZ TRAINING COMPANY) ===================== */
const SEED_MISSIONS = [
  { n: 1, mod: "controls", sub: "library", title: bi("جولة في منصة تدريب بوكس", "Platform Walkthrough"),
    brief: bi("أول يوم لك في فريق الحوكمة والمخاطر والامتثال في شركة العز للتدريب. سارة العمري تريدك أن تتنقل بين أمثلة الضوابط والمخاطر والأصول.", "Your first day on AlEzz Training Company's GRC team. Sarah Al-Omari wants you to navigate demo controls, risks, and assets."),
    steps: [bi("افتح «الضوابط ← مكتبة أمثلة الضوابط التدريبية» وابحث عن 2-12-3-5.", "Open Controls → Illustrative Controls Library and search for 2-12-3-5."), bi("افتح «المخاطر ← سجل المخاطر» وفلتر الحالة على «مقبولة».", "Open Risks → Risk Register and filter Accepted."), bi("افتح «الأصول» وتفقد تصنيف AST-001.", "Open Assets and inspect AST-001 classification.")],
    done: bi("القدرة على الوصول إلى الضابط والمخاطرة والأصل بنفسك.", "You can independently locate the control, risk, and asset.") },
  { n: 2, mod: "assets", sub: "", title: bi("راجع سجل الأصول", "Audit Asset Inventory"),
    brief: bi("قبل دورة المخاطر السنوية، تأكد أن كل أصل له مالك وأن الأهمية تساوي أعلى قيمة من C وI وA.", "Before the annual risk cycle, verify every asset has an owner and criticality equals max(C, I, A)."),
    steps: [bi("اقرأ أعمدة المالك والأمين والتصنيف وقيم CIA.", "Review Owner, Custodian, Classification, and CIA columns."), bi("حدد الأصل الذي خانة المالك فيه فارغة (AST-005).", "Find the asset with an empty Owner field (AST-005)."), bi("حدد الأصل الذي أهميته المسجلة أقل من max(C,I,A) (AST-007).", "Find the asset with recorded criticality < max(C,I,A) (AST-007).")],
    done: bi("اكتشاف AST-005 (بدون مالك) وAST-007 (أهمية خاطئة).", "Identified AST-005 (unowned) and AST-007 (mismatch).") },
  { n: 3, mod: "governance", sub: "org", title: bi("راجع هيكل الحوكمة", "Review Governance Structure"),
    brief: bi("راجع الهيكل التنظيمي واللجنة الإشرافية ومصفوفة RACI وفصل المهام مقابل متطلبات الاستقلالية 1-2.", "Check org chart, committee charter, RACI, and SoD rules against independence theme 1-2."),
    steps: [bi("في الهيكل التنظيمي: تحقق لمين ترفع إدارة الأمن السيبراني.", "In Org Chart, verify who Cybersecurity reports to."), bi("في اللجنة الإشرافية: قارن الأعضاء الدائمين بالمدعوين.", "In Steering Committee, review permanent vs invited members."), bi("في RACI: اكتشف النشاط ذي المحاسِبَيْن (A) والنشاط بلا (A) ومخالفة التدقيق.", "In RACI, spot double-A, zero-A, and audit-independence flaw."), bi("في فصل المهام: حدد المستخدم الذي يجمع بين صلاحيتين متعارضتين.", "In SoD, identify the user holding conflicting roles.")],
    done: bi("تحديد مخالفة الاستقلالية، وأخطاء RACI، وتعارض الصلاحيات.", "Spotted reporting-line conflict, RACI flaws, and SoD violation.") },
  { n: 4, mod: "documents", sub: "library", title: bi("راجع مكتبة السياسات والاستثناءات", "Audit Policy Library & Exceptions"),
    brief: bi("اللجنة طلبت مراجعة حالة الوثائق ومقارنة التواريخ بتاريخ المحاكاة الظاهر في الشريط العلوي.", "The committee requested a policy library health check against the simulation date shown in the header."),
    steps: [bi("قارن تاريخ المراجعة القادمة بتاريخ المحاكاة الظاهر في الشريط العلوي.", "Compare Next Review Date to the simulation date shown in the header."), bi("تحقق أن السياسات معتمدة من الرئيس التنفيذي (د. طارق المنصور).", "Verify policies are approved by the CEO."), bi("اقرأ نصوص الوثائق لاكتشاف الوثيقة المصنفة خطأ والبند الناقص في DOC-02.", "Read document excerpts for misclassification and missing clause in DOC-02."), bi("افتح الاستثناءات وحدد الاستثناء المنتهي وما زال سارياً.", "Check Exceptions for an expired Active exception.")],
    done: bi("تحديد الوثيقة المتأخرة، والمعتمدة من غير صاحب الصلاحية، والمصنفة خطأ، والاستثناء المنتهي.", "Found overdue doc, wrong approver, misclassified doc, missing clause, and expired exception.") },
  { n: 5, mod: "risks", sub: "pending", title: bi("قيّم المخاطر الجديدة (6 مخاطر)", "Evaluate 6 Pending Risks"),
    brief: bi("ست مخاطر جديدة (RSK-101 إلى RSK-106) بانتظار التقييم باستخدام معايير العز.", "Six new risks (RSK-101 to RSK-106) await Likelihood and Impact scoring."),
    steps: [bi("اقرأ معايير الاحتمالية والأثر بأبعاده الخمسة.", "Review Likelihood and 5-dimension Impact criteria."), bi("اختر الاحتمالية والأثر لكل مخاطرة من الست.", "Select Likelihood and Impact for all 6 pending risks."), bi("تحقق من صحة الدرجة (L×I) والمستوى.", "Verify your score (L×I) and Risk Level.")],
    done: bi("تقييم جميع المخاطر الست بدرجات ومستويات صحيحة.", "All 6 pending risks accurately scored.") },
  { n: 6, mod: "risks", sub: "register", title: bi("عالج المخاطر واحسب ALE", "Treat Risks & Compute ALE"),
    brief: bi("راجع الخطر المتبقي في RSK-012، وقرارات القبول، والخطط المتأخرة، ومؤشرات KRIs، والتحليل الكمي.", "Review RSK-012 residual risk, risk acceptance authority, overdue plans, KRIs, and ALE."),
    steps: [bi("احسب الخطر المتبقي المتوقع لـ RSK-012.", "Verify planned residual score for RSK-012."), bi("فلتر «مقبولة» واكتشف القبول المخالف لشهية المخاطر.", "Filter Accepted and catch the unauthorized risk acceptance."), bi("حدد خطة المعالجة المتأخرة حسب تاريخ المحاكاة ومؤشرات KRIs المتجاوزة.", "Spot the overdue plan against the simulation date and breaching KRIs."), bi("شغّل حاسبة التحليل الكمي ALE.", "Run the quantitative ALE calculator.")],
    done: bi("تحديد الخطر المتبقي، والقبول المخالف، والخطة المتأخرة، ونتائج ALE.", "Identified residual risk, authority breach, overdue plan, and ALE.") },
  { n: 7, mod: "obligations", sub: "register", title: bi("راجع سجل الالتزامات", "Review Obligations Register"),
    brief: bi("راجع سجل الانطباق الأولي، ولا تفترض انطباق أي إطار دون دليل على نطاقه.", "Review the initial applicability register; do not assume a framework applies without scope evidence."),
    steps: [bi("اقرأ كل سطر: الجهة والكيان والحالة والسبب.", "Inspect Entity, Status, and Justification on each row."), bi("حدد الحالات التي لا تزال بحاجة إلى أدلة لتأكيد الانطباق.", "Identify statuses that still need evidence before applicability can be confirmed."), bi("لاحظ أن الربط بين الأطر مؤجل إلى مرحلة لاحقة.", "Note that cross-framework mapping is deferred to a later phase.")],
    done: bi("تمييز الانطباق المؤكد عن المشروط وغير المحسوم.", "Distinguished confirmed, conditional, and undetermined applicability.") },
  { n: 8, mod: "controls", sub: "assess", title: bi("تحقق من ضوابط العز بالأدلة", "Verify Controls with Evidence"),
    brief: bi("تحقق من التقييم الذاتي لملاك الضوابط ولا تعتمد «مطبق كلياً» دون دليل مقبول.", "Validate owner self-assessments against acceptable Evidence Vault artifacts."),
    steps: [bi("اقرأ منهجية التقييم ومعايير قبول الأدلة الأربعة.", "Read Methodology and 4-point Evidence Acceptance Criteria."), bi("افتح التقييم الذاتي وتفقد كل دليل مرتبط.", "Inspect linked Evidence items for each control."), bi("حدد الحالات التي تفتقر لدليل مقبول.", "Flag claims lacking acceptable evidence.")],
    done: bi("اعتماد الحالة الصحيحة بناءً على الأدلة فقط.", "Control statuses verified strictly by evidence.") },
  { n: 9, mod: "sama", sub: "assess", title: bi("تمرين مرجعي على SAMA CSF", "SAMA CSF Reference Exercise"),
    brief: bi("وصف تدريبي افتراضي لخمسة مجالات فرعية ضمن SAMA CSF. قيّم كل مجال من 0 إلى 5 كتمرين مستقل لا كتقييم لشركة العز.", "A fictional learning exercise across five SAMA CSF subdomains. Score each 0–5 as a standalone exercise, not an AlEzz assessment."),
    steps: [bi("اقرأ تعريف مستويات النضج (المستوى المستهدف: 3).", "Read Levels 0–5 cumulative rubric (Target: Level 3)."), bi("اقرأ وصف كل مجال واختر المستوى المناسب.", "Score each subdomain narrative."), bi("اضغط «تحقق من الإجابات» لمعرفة عدد المجالات دون الحد الأدنى.", "Check answers to count subdomains below Level 3.")],
    done: bi("تقييم جميع المجالات الخمسة ومقارنتها بالمستوى 3.", "All 5 subdomains scored against Level 3.") },
  { n: 10, mod: "privacy", sub: "ropa", title: bi("سجل المعالجة وحادثة التسرب", "Review RoPA & Breach Deadline"),
    brief: bi("فاطمة الشمري (مسؤولة حماية البيانات) تطلب مراجعة سجل المعالجة وحساب مهلة إبلاغ الحادثة INC-2026-114.", "Fatima Al-Shammari (DPO) requested a RoPA review and breach deadline calculation."),
    steps: [bi("قارن مدة الحفظ المسجلة بمدة السياسة في سجل المعالجة.", "Compare Recorded vs Policy Retention."), bi("حدد النقل خارج المملكة دون تقييم، والبيانات الحساسة المصنفة خطأ.", "Spot cross-border transfer without TIA and mislabeled sensitive data."), bi("احسب موعد الـ 72 ساعة للحادثة INC-2026-114.", "Calculate the 72-hour deadline for INC-2026-114.")],
    done: bi("رصد مخالفات سجل المعالجة وحساب الموعد بالساعة (2026-11-13 14:00).", "Flagged RoPA defects and verified 2026-11-13 14:00.") },
  { n: 11, mod: "audit", sub: "wp1", title: bi("اختبر الضوابط وصنّف الملاحظة", "Audit Workpapers & Draft Finding"),
    brief: bi("هند السليم طلبت مراجعة أوراق العمل الثلاث وتصنيف فقرات مسودة الملاحظة الخمس.", "Hind Al-Saleem requested review of WP-01..WP-03 and labeling the 5-part draft finding."),
    steps: [bi("WP-01: قارن آخر يوم عمل بتاريخ تعطيل الحساب.", "WP-01: compare Last Day vs Disabled Date."), bi("WP-02: قارن تاريخ اعتماد التغيير بتاريخ التنفيذ.", "WP-02: compare Approval Date vs Implementation Date."), bi("WP-03: احسب أيام التأخير عن سياسة DOC-03.", "WP-03: calculate days overdue vs DOC-03."), bi("صنّف فقرات مسودة الملاحظة الخمس.", "Label all 5 paragraphs of the Draft Finding.")],
    done: bi("تحديد الاستثناءات في كل ورقة عمل وتحقيق 5/5 في المسودة.", "Exceptions identified and 5/5 finding parts labeled.") },
  { n: 12, mod: "vendors", sub: "", title: bi("قيّم موردي العز", "Assess Vendors & SOC Location"),
    brief: bi("راجع ملفات الموردين الستة (V-01 إلى V-06) مقابل الفئات وبنود العقود وموقع تقديم الخدمة.", "Review 6 vendor files against tiering rules, contract clauses, and 4-1-3-2 location rules."),
    steps: [bi("صنّف كل مورد حسب قواعد الفئات (1/2/3).", "Assign Tier 1/2/3 using the guide card."), bi("حدد المورد الذي عقده ناقص، والمقيّم بعد التوقيع.", "Spot missing clauses and post-signature risk assessment."), bi("اكتشف مورد مركز العمليات المدارة (V-05) خارج المملكة.", "Catch offshore SOC vendor (V-05) violating 4-1-3-2.")],
    done: bi("تصنيف الموردين ورصد جميع المخالفات التعاقدية والمكانية.", "Vendors tiered and all defects identified.") },
  { n: 13, mod: "continuity", sub: "bia", title: bi("راجع تحليل أثر الأعمال والتعافي", "Review BIA & DR Test"),
    brief: bi("عمر الجهني يريد التأكد من منطقية أرقام RTO/MTPD/RPO ونتائج اختبار التعافي في أكتوبر.", "Omar Al-Juhani wants BIA numbers and October DR test results verified."),
    steps: [bi("تحقق أن RTO أقل من MTPD لكل عملية.", "Verify RTO < MTPD for every process."), bi("تحقق أن تكرار النسخ لا يتعدى RPO.", "Verify Backup Frequency ≤ RPO."), bi("قارن وقت التعافي الفعلي بـ RTO في اختبار أكتوبر.", "Compare Actual Recovery vs RTO in October DR log.")],
    done: bi("تحديد العملية المتناقضة والنسخ غير الكافي والنظام الفاشل.", "Spotted RTO>MTPD, backup>RPO, and failed DR test.") },
  { n: 14, mod: "final", sub: "", title: bi("التقييم النهائي للجنة (11 ضابطاً)", "Final Committee Assessment (11)"),
    brief: bi("آخر مهمة: قيّم 11 ضابطاً بالاعتماد على الأدلة والوثائق والحوكمة والموردين والخصوصية.", "Final task: assess 11 controls cross-referenced across the entire simulator."),
    steps: [bi("افتح كل ضابط وانتقل لروابطه المرجعية.", "Open each control's cross-reference shortcuts."), bi("اختر الحالة الصحيحة حسب منهجية التقييم.", "Select the evidence-backed status."), bi("اضغط «إرسال التقييم» للوصول إلى 11/11 وإعداد ملخص الجاهزية.", "Submit to reach 11/11 and unlock the management readiness summary.")],
    done: bi("تحقيق 11 / 11 وإعداد ملخص جاهزية الإدارة.", "Complete the assessment and document remaining gaps.") }
];

const SEED_ASSETS = [
  { id: "AST-001", name: bi("منصة التعلم وإدارة الدورات", "Learning & Course Management Platform"), type: bi("بوابة API", "API Gateway"), owner: bi("د. طارق المنصور", "Dr. Tariq Al-Mansour"), custodian: bi("فريق المنصات", "Platform SRE"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 4, rec: 4 },
  { id: "AST-002", name: bi("بوابة تسجيل المتدربين والدفع", "Trainee Registration & Payment Portal"), type: bi("تطبيق ويب", "Web App"), owner: bi("ريم الحسن", "Reem Al-Hassan"), custodian: bi("تقنية المدفوعات", "PayOps"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 3, rec: 4 },
  { id: "AST-003", name: bi("نظام البريد والمراسلات السحابي", "Cloud Email & Collaboration"), type: bi("SaaS", "SaaS"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("الدعم الفني", "IT Support"), cls: bi("سري", "Confidential"), c: 3, i: 3, a: 3, rec: 3 },
  { id: "AST-004", name: bi("جدران الحماية وبوابات VPN", "Perimeter Firewalls & VPN"), type: bi("شبكة", "Network"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("فريق الشبكات", "NetOps"), cls: bi("سري", "Confidential"), c: 3, i: 4, a: 4, rec: 4 },
  { id: "AST-005", name: bi("قاعدة بيانات المتدربين والتسجيل", "Trainee Records Database"), type: bi("قاعدة بيانات", "Database"), owner: bi("", ""), custodian: bi("مدراء قواعد البيانات", "DBA Team"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 4, rec: 4 },
  { id: "AST-006", name: bi("عملية تسجيل الدورات وتحصيل الرسوم", "Course Registration & Fee Collection"), type: bi("عملية أعمال", "Process"), owner: bi("ريم الحسن", "Reem Al-Hassan"), custodian: bi("العمليات المالية", "Finance Ops"), cls: bi("سري", "Confidential"), c: 3, i: 4, a: 3, rec: 4 },
  { id: "AST-007", name: bi("خزانة مفاتيح التوقيع الإنتاجية", "Production Signing Key Vault"), type: bi("بنية تحتية", "Infrastructure"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("أمن التشغيل", "SecOps"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 3, rec: 2 },
  { id: "AST-008", name: bi("بوابة الموارد البشرية والرواتب", "HR & Payroll Portal"), type: bi("SaaS", "SaaS"), owner: bi("سارة العمري", "Sarah Al-Omari"), custodian: bi("إدارة الموارد", "HR Ops"), cls: bi("سري", "Confidential"), c: 3, i: 3, a: 2, rec: 3 },
  { id: "AST-009", name: bi("أرشيف نسخ السجلات الأمنية", "Security Log Cold Archive"), type: bi("بيانات", "Data Asset"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("فريق SOC", "SOC Team"), cls: bi("سري", "Confidential"), c: 3, i: 4, a: 2, rec: 4 }
];

const SEED_PENDING = [
  { id: "RSK-101", title: bi("إصابة محطات الأشعة ببرمجيات خبيثة", "Malware on radiology workstations"), freq: bi("محتمل (1-2 مرة سنوياً)", "Likely (1–2x/year)"), expL: 4, expI: 3, dims: [2,3,2,2,2] },
  { id: "RSK-102", title: bi("تصدير غير مصرح لسجلات المتدربين", "Unauthorized trainee-record export"), freq: bi("ممكن (مرة كل 1-2 سنة)", "Possible (once in 1–2y)"), expL: 3, expI: 5, dims: [3,2,5,4,1] },
  { id: "RSK-103", title: bi("سوء إعداد حاوية تخزين فواتير مؤقتة", "Misconfigured staging invoice bucket"), freq: bi("ممكن (مرة كل 1-2 سنة)", "Possible (once in 1–2y)"), expL: 3, expI: 4, dims: [3,2,4,4,1] },
  { id: "RSK-104", title: bi("عطل نادر في وحدة HSM الاحتياطية", "Rare backup HSM hardware failure"), freq: bi("نادر (أقل من مرة كل 10 سنوات)", "Rare (<1 in 10y)"), expL: 1, expI: 4, dims: [2,4,1,2,3] },
  { id: "RSK-105", title: bi("خطأ مطبعي في إشعار الخصوصية الإنجليزي", "Typo in English privacy notice footer"), freq: bi("غير مرجح (مرة كل 3-5 سنوات)", "Unlikely (1 in 3–5y)"), expL: 2, expI: 1, dims: [1,1,1,1,1] },
  { id: "RSK-106", title: bi("هجوم فدية يعطل منصة التعلم", "Ransomware disrupting the learning platform"), freq: bi("ممكن (مرة كل 1-2 سنة)", "Possible (once in 1–2y)"), expL: 3, expI: 5, dims: [5,5,5,5,5] }
];

const SEED_RISKS = [
  { id: "RSK-001", title: bi("ثغرات غير مرقعة على بوابة VPN", "Unpatched edge VPN vulnerabilities"), l: 3, i: 4, status: "Open", owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), approver: bi("—", "—"), due: "2027-01-10", note: bi("التحديث مجدول ضمن نافذة يناير.", "Patch scheduled in January window.") },
  { id: "RSK-004", title: bi("تأخر ربط واجهات بوابة التسجيل بـ SIEM", "Delayed SIEM onboarding of registration portal APIs"), l: 3, i: 4, status: "Open", owner: bi("ريم الحسن", "Reem Al-Hassan"), approver: bi("—", "—"), due: "2026-10-20", note: bi("متأخر حسب تاريخ المحاكاة الحالي.", "Overdue against the current simulation date.") },
  { id: "RSK-005", title: bi("تأخر بسيط في تحديث دليل المستخدم", "Minor delay in user guide update"), l: 1, i: 2, status: "Accepted", owner: bi("سارة العمري", "Sarah Al-Omari"), approver: bi("سارة العمري (قائدة GRC)", "Sarah Al-Omari (GRC Lead)"), due: "—", note: bi("قبول صحيح ضمن صلاحية قائدة GRC.", "Valid low-risk acceptance.") },
  { id: "RSK-007", title: bi("نسخ احتياطية غير مشفرة في موقع ثانوي", "Unencrypted backup replica in secondary DC"), l: 3, i: 5, status: "Accepted", owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), approver: bi("خالد الزهراني (مدير تقنية)", "Khalid Al-Zahrani (IT Dir)"), due: "—", note: bi("مخالفة: خطر مرتفع (15) يتطلب موافقة الرئيس التنفيذي.", "Violation: High risk (15) requires CEO approval.") },
  { id: "RSK-012", title: bi("منح صلاحيات مميزة يدوياً دون تتبع", "Manual privileged access bypass"), l: 4, i: 4, planL: 2, planI: 3, status: "Open", owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), approver: bi("—", "—"), due: "2027-02-28", note: bi("الخطر المتبقي المتوقع بعد الخطة: L2×I3 = 6 (متوسط).", "Planned residual after remediation: L2×I3 = 6 (Medium).") }
];

const SEED_KRIS = [
  { id: "KRI-01", name: bi("تحديثات حرجة متأخرة أكثر من 14 يوماً", "Critical patches overdue > 14 days"), val: "8", thr: "≤ 3", breach: true },
  { id: "KRI-02", name: bi("حسابات منتهية الخدمة نشطة > 24 ساعة", "Terminated accounts active > 24h"), val: "2", thr: "0", breach: true },
  { id: "KRI-03", name: bi("تفعيل MFA للمسؤولين", "Admin MFA enrollment"), val: "100%", thr: "100%", breach: false },
  { id: "KRI-04", name: bi("مصادر سجلات منقطعة > 24 ساعة", "Log sources silent > 24h"), val: "3", thr: "0", breach: true },
  { id: "KRI-05", name: bi("نسبة النقر على التصيد التجريبي", "Simulated phishing click rate"), val: "3.8%", thr: "≤ 5%", breach: false },
  { id: "KRI-06", name: bi("موردين حرجين دون تقييم مخاطر محدث", "Critical vendors missing updated assessment"), val: "1", thr: "0", breach: true }
];

const SEED_DOCS = [
  { id: "DOC-01", title: bi("سياسة أمن المعلومات", "Information Security Policy"), type: bi("سياسة", "Policy"), ver: "v3.1", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2026-09-01",
    body: bi("تحدد هذه السياسة التزام الإدارة العليا بحماية بيانات المتدربين والموظفين والأصول التشغيلية.\n\n[ملاحظة مراجعة: تاريخ المراجعة القادمة 2026-09-01 قد يكون متأخراً حسب تاريخ المحاكاة.]", "Defines executive commitment to protecting trainee and employee data and operational assets.\n\n[AUDIT NOTE: Next Review 2026-09-01 may be overdue against the active simulation date.]") },
  { id: "DOC-02", title: bi("سياسة التحكم في الوصول", "Access Control Policy"), type: bi("سياسة", "Policy"), ver: "v2.2", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-04-01",
    body: bi("البند 1: أقل صلاحية لازمة لكل مستخدم.\nالبند 2: طول كلمة المرور 14 خانة على الأقل.\n\n[خلل: ينقصها بند صريح للمصادقة متعددة العوامل وإدارة الحسابات المميزة وفق 2-2-3.]", "Clause 1: Least privilege for all users.\nClause 2: Minimum 14-char passwords.\n\n[DEFECT: Missing mandatory MFA / privileged access sub-clause aligned to 2-2-3.]") },
  { id: "DOC-03", title: bi("معيار النسخ الاحتياطي والاستعادة", "Backup & Restoration Standard"), type: bi("معيار", "Standard"), ver: "v2.0", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-06-01",
    body: bi("يجب إجراء اختبار استعادة كامل لقواعد البيانات الحرجة كل 90 يوماً تقويمياً على الأقل، وتوثيق زمن الاستعادة الفعلي.", "Full restoration testing for critical databases must be executed at least every 90 calendar days with actual recovery time logged.") },
  { id: "DOC-04", title: bi("سياسة الاستخدام المقبول", "Acceptable Use Policy"), type: bi("سياسة", "Policy"), ver: "v1.5", approver: bi("مدير تقنية المعلومات", "IT Director"), nextReview: "2027-03-15",
    body: bi("تضبط الاستخدام المقبول للأجهزة والشبكة الداخلية.\n\n[خلل: السياسات يجب اعتمادها من الرئيس التنفيذي وليس مدير تقنية المعلومات.]", "Governs acceptable use of corporate devices and networks.\n\n[DEFECT: Policies must be approved by the CEO, not the IT Director.]") },
  { id: "DOC-05", title: bi("سياسة تصعيد الحوادث", "Incident Escalation Policy"), type: bi("سياسة", "Policy"), ver: "v1.1", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-05-01",
    body: bi("الخطوة 1: افتح نظام التذاكر واضغط Create.\nالخطوة 2: الصق لقطة شاشة من لوحة التنبيهات.\nالخطوة 3: اختر Sev1 واضغط Assign.\n\n[خلل: تصنيف خاطئ! المحتوى إجراءات تشغيلية (إجراء Procedure) وليس سياسة.]", "Step 1: Open Jira and click Create.\nStep 2: Paste alert screenshot.\nStep 3: Pick Sev1 and click Assign.\n\n[DEFECT: Misclassified! Step-by-step tool instructions are a Procedure, not a Policy.]") },
  { id: "DOC-06", title: bi("معيار التشفير وإدارة المفاتيح", "Cryptography & Key Standard"), type: bi("معيار", "Standard"), ver: "v2.0", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-08-01",
    body: bi("يفرض TLS 1.3 أثناء النقل وAES-256 أثناء التخزين وحفظ مفاتيح التوقيع داخل HSM.", "Enforces TLS 1.3 in transit, AES-256 at rest, and HSM storage for signing keys.") }
];

const SEED_EXCEPTIONS = [
  { id: "EXC-01", ctrl: "2-10", reason: bi("تكامل قديم مع نظام إدارة الدورات بانتظار تحديث المورد", "Legacy learning-management integration awaiting vendor patch"), approver: bi("د. طارق المنصور", "Dr. Tariq Al-Mansour"), expiry: "2027-02-28", status: "Active" },
  { id: "EXC-02", ctrl: "2-2-3", reason: bi("حساب طوارئ مؤقت دون MFA أثناء الترحيل", "Temporary break-glass account without MFA"), approver: bi("مدير تقنية المعلومات", "IT Director"), expiry: "2026-10-01", status: "Active" },
  { id: "EXC-03", ctrl: "2-12-3-5", reason: bi("بيئة تطوير معزولة معفاة من الحفظ 12 شهراً", "Isolated dev sandbox exempted from 12m logs"), approver: bi("سارة العمري", "Sarah Al-Omari"), expiry: "2027-06-30", status: "Active" }
];

const SEED_OBLIGATIONS = [
  { id: "REG-01", fw: "NCA ECC-2:2024", name: bi("الضوابط الأساسية للأمن السيبراني", "Essential Cybersecurity Controls"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Pending Assessment", just: bi("لم يُحسم الانطباق؛ يلزم التحقق من صفة الجهة الحكومية التابعة أو ملكية/تشغيل/استضافة بنية تحتية وطنية حساسة.", "Applicability is undetermined; verify government affiliation or CNI ownership, operation, or hosting.") },
  { id: "REG-02", fw: "NCA CCC-2:2024", name: bi("ضوابط الأمن السيبراني للحوسبة السحابية", "Cloud Cybersecurity Controls"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Pending Assessment", just: bi("يلزم التحقق من دور الشركة كمقدم خدمة سحابية أو مشترك ضمن نطاق NCA، وليس مجرد استخدام أي خدمة سحابية.", "Verify CSP/CST role and NCA scope; ordinary cloud use alone does not establish applicability.") },
  { id: "REG-03", fw: "SAMA CSF", name: bi("إطار الأمن السيبراني للبنك المركزي السعودي", "SAMA Cyber Security Framework"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Reference Only", just: bi("مرجع محفوظ للمقارنة والتعلم. لا يُفترض أن شركة العز جهة خاضعة لإشراف ساما.", "Retained as a learning/reference framework. AlEzz is not assumed to be SAMA-regulated.") },
  { id: "REG-04", fw: "Saudi PDPL", name: bi("نظام حماية البيانات الشخصية ولوائحه التنفيذية", "Personal Data Protection Law and Implementing Regulations"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Assessment Required", just: bi("يلزم تقييم أنشطة معالجة البيانات الشخصية وأدوار الشركة (متحكم/معالج) والنطاق والاستثناءات ذات الصلة.", "Assess personal-data processing activities, controller/processor roles, territorial scope, and relevant exclusions.") }
];

const SEED_CONTROLS = [
  { id: "1-2", dom: bi("الحوكمة", "Governance"), title: bi("استقلالية إدارة الأمن السيبراني", "Cybersecurity Dept Independence"), pr: "High", self: "implemented", ev: "EV-01" },
  { id: "1-4", dom: bi("الحوكمة", "Governance"), title: bi("اعتماد السياسات ومراجعتها دورياً", "Policy Approval & Review Cycle"), pr: "High", self: "implemented", ev: "EV-02" },
  { id: "1-5", dom: bi("الحوكمة", "Governance"), title: bi("حوكمة المخاطر وصلاحية القبول", "Risk Management & Acceptance"), pr: "High", self: "partial", ev: "EV-03" },
  { id: "2-2", dom: bi("الدفاع", "Defense"), title: bi("إدارة الهويات والتحكم في الوصول", "Identity & Access Management"), pr: "High", self: "implemented", ev: "EV-04" },
  { id: "2-2-3", dom: bi("الدفاع", "Defense"), title: bi("المصادقة متعددة العوامل والحسابات المميزة", "MFA & Privileged Access"), pr: "High", self: "implemented", ev: "EV-05" },
  { id: "2-9", dom: bi("الدفاع", "Defense"), title: bi("النسخ الاحتياطي واختبار الاستعادة", "Backups & Restore Testing"), pr: "High", self: "implemented", ev: "EV-07" },
  { id: "2-10", dom: bi("الدفاع", "Defense"), title: bi("إدارة الثغرات والتحديثات", "Vulnerability Management"), pr: "Medium", self: "partial", ev: "" },
  { id: "2-12", dom: bi("الدفاع", "Defense"), title: bi("رصد الأحداث الأمنية", "Event Logging & Monitoring"), pr: "High", self: "implemented", ev: "EV-08" },
  { id: "2-12-3-5", dom: bi("الدفاع", "Defense"), title: bi("الاحتفاظ بالسجلات الأمنية 12 شهراً", "12-Month Log Retention"), pr: "High", self: "implemented", ev: "EV-08" },
  { id: "2-13", dom: bi("الدفاع", "Defense"), title: bi("الاستجابة للحوادث والإبلاغ", "Incident Response & Notification"), pr: "Medium", self: "partial", ev: "EV-09" },
  { id: "2-15", dom: bi("الدفاع", "Defense"), title: bi("اعتماد التغييرات قبل التنفيذ", "Change Approval Before Deploy"), pr: "Medium", self: "implemented", ev: "EV-06" },
  { id: "3-1", dom: bi("الاستمرارية", "Resilience"), title: bi("تحليل أثر الأعمال والتعافي", "BIA & DR Resilience"), pr: "High", self: "implemented", ev: "EV-07" },
  { id: "4-1", dom: bi("الموردين", "Third Parties"), title: bi("تقييم مخاطر الموردين وعقودهم", "Vendor Risk & Contract Clauses"), pr: "High", self: "implemented", ev: "EV-10" },
  { id: "4-1-3-2", dom: bi("الموردين", "Third Parties"), title: bi("تقديم خدمات SOC داخل المملكة", "In-Kingdom Managed SOC Delivery"), pr: "High", self: "implemented", ev: "EV-10" },
  { id: "4-2", dom: bi("الموردين", "Third Parties"), title: bi("إنهاء العلاقة وحذف البيانات", "Vendor Exit & Data Deletion"), pr: "Medium", self: "implemented", ev: "EV-11" }
];

const SEED_EVIDENCE = [
  { id: "EV-01", name: bi("الهيكل التنظيمي المعتمد", "Approved Org Chart"), ctrl: "1-2", sys: "HRIS", date: "2026-10-15", valid: true, text: "CEO -> IT Director -> Cybersecurity Lead (Non-independent reporting line documented)." },
  { id: "EV-02", name: bi("لقطة شاشة لسجل السياسات", "Policy Register Screenshot"), ctrl: "1-4", sys: "SharePoint", date: "", valid: false, text: "[REJECTED: No date stamp, no URL/header, cropped image showing DOC-01 overdue and DOC-04 wrong approver.]" },
  { id: "EV-03", name: bi("تصدير سجل المخاطر Q4", "Risk Register Q4 Export"), ctrl: "1-5", sys: "TadreebBox", date: "2026-11-10", valid: true, text: "RSK-007 (Score 15, High) accepted by IT Director without CEO sign-off." },
  { id: "EV-04", name: bi("تقرير تعطيل حسابات المغادرين", "Offboarding AD Export (WP-01)"), ctrl: "2-2", sys: "Active Directory", date: "2026-11-12", valid: true, text: "2 of 6 sampled departing accounts disabled late (EMP-302 +11 days, EMP-305 +5 days)." },
  { id: "EV-05", name: bi("تقرير MFA + سجل الاستثناءات", "MFA Report & Exceptions"), ctrl: "2-2-3", sys: "Entra ID", date: "2026-11-08", valid: true, text: "EXC-02 break-glass exception expired 2026-10-01 but remains Active." },
  { id: "EV-06", name: bi("عينة تذاكر التغيير WP-02", "Change Tickets Export (WP-02)"), ctrl: "2-15", sys: "Jira ITSM", date: "2026-11-11", valid: true, text: "CHG-203 deployed 2 days BEFORE approval; CHG-205 deployed with missing approval." },
  { id: "EV-07", name: bi("تقرير اختبار الاستعادة أكتوبر", "October Restore & DR Log"), ctrl: "2-9", sys: "Veeam", date: "2026-10-18", valid: false, text: "Last full DB restore test: 2026-06-15 (63 days overdue vs 90-day DOC-03!). Telecare DR took 6.5h vs 4h RTO." },
  { id: "EV-08", name: bi("إعدادات حفظ السجلات 13 شهراً", "SIEM 13-Month Retention Config"), ctrl: "2-12-3-5", sys: "Azure Sentinel", date: "2026-11-12", valid: true, text: "{\n  \"workspace\": \"alezz-sec-demo\",\n  \"retentionMonths\": 13,\n  \"integrityLock\": true\n}" },
  { id: "EV-09", name: bi("تقرير حادثة الخصوصية INC-2026-114", "Privacy Breach Report"), ctrl: "2-13", sys: "IR Portal", date: "2026-11-14", valid: true, text: "Discovered: 2026-11-10 14:00 (+03:00). 72h deadline passed 2026-11-13 14:00 (OVERDUE)." },
  { id: "EV-10", name: bi("ملف عقود الموردين وSOC", "Vendor Contracts & SOC File"), ctrl: "4-1-3-2", sys: "CLM", date: "2026-11-05", valid: true, text: "V-05 (Managed SOC) delivers 100% outside KSA (violates 4-1-3-2). V-02 missing breach SLA." },
  { id: "EV-11", name: bi("تقرير تصدير 6 أشهر فقط", "6-Month Partial Log Export"), ctrl: "4-2", sys: "Archive", date: "2026-11-01", valid: false, text: "[WEAK: Only covers 6 months of logs; vendor exit deletion certificate missing.]" }
];

const SEED_SAMA = [
  { id: "S-1", dom: bi("الحوكمة والاستراتيجية", "Governance & Strategy"), exp: 3, desc: bi("ميثاق معتمد وميزانية سنوية وسياسات مراجعة سنوياً ومؤشرات ترفع للجنة.", "Approved charter, annual budget, yearly policy reviews, metrics reported to committee.") },
  { id: "S-2", dom: bi("إدارة الهويات والوصول", "Identity & Access"), exp: 2, desc: bi("إجراءات RBAC وMFA موجودة، لكن المراجعة الدورية تم تخطيها مرتين.", "RBAC & MFA documented, but periodic access reviews skipped twice.") },
  { id: "S-3", dom: bi("العمليات والرصد", "Security Operations"), exp: 1, desc: bi("سجلات محلية يتم تفقدها عند وجود بلاغ فقط دون مركز رصد رسمي.", "Local logs checked reactively upon complaints without formal SIEM runbook.") },
  { id: "S-4", dom: bi("إدارة الثغرات", "Vulnerability Management"), exp: 3, desc: bi("فحص شهري آلي وتتبع SLAs ومراجعة إغلاق قبل رفع التقارير.", "Monthly automated scans, tracked SLAs, verified closure before reporting.") },
  { id: "S-5", dom: bi("الأطراف الثالثة", "Third-Party Risk"), exp: 2, desc: bi("استبيان للموردين الجدد دون تطبيق سياسة تصنيف موحدة أو متابعة مستمرة.", "New-vendor questionnaire exists without consistent tiering or ongoing reviews.") }
];

const SEED_ROPA = [
  { id: "PRV-01", act: bi("إدارة التسجيل والحضور", "Enrollment & Attendance Management"), cat: bi("بيانات المتدربين", "Trainee Identifiers"), sens: true, ret: bi("7 سنوات", "7y"), pol: bi("7 سنوات", "7y"), xb: false, tia: true },
  { id: "PRV-02", act: bi("استبيانات رضا المتدربين", "Trainee Satisfaction Surveys"), cat: bi("تواصل", "Contact"), sens: false, ret: bi("6 سنوات", "6y"), pol: bi("2 سنة", "2y"), xb: false, tia: true },
  { id: "PRV-03", act: bi("تحليلات استخدام التطبيق", "App Telemetry"), cat: bi("معرّفات تقنية", "Telemetry IDs"), sens: false, ret: bi("3 سنوات", "3y"), pol: bi("3 سنوات", "3y"), xb: true, tia: false },
  { id: "PRV-04", act: bi("طلبات التسهيلات الصحية للمتدربين", "Trainee Health Accommodation Requests"), cat: bi("بيانات صحية حساسة", "Sensitive Health Data"), sens: true, ret: bi("5 سنوات", "5y"), pol: bi("5 سنوات", "5y"), xb: false, tia: true },
  { id: "PRV-05", act: bi("رواتب الموظفين", "Employee Payroll"), cat: bi("موارد بشرية", "HR/Bank"), sens: true, ret: bi("5 سنوات", "5y"), pol: bi("5 سنوات", "5y"), xb: false, tia: true }
];

const SEED_WP1 = [
  { emp: "EMP-301", last: "2026-09-10", dis: "2026-09-10" },
  { emp: "EMP-302", last: "2026-09-20", dis: "2026-10-01" },
  { emp: "EMP-303", last: "2026-10-05", dis: "2026-10-06" },
  { emp: "EMP-304", last: "2026-10-18", dis: "2026-10-18" },
  { emp: "EMP-305", last: "2026-11-01", dis: "2026-11-06" }
];
const SEED_WP2 = [
  { id: "CHG-201", app: "2026-10-02", dep: "2026-10-04" },
  { id: "CHG-202", app: "2026-10-09", dep: "2026-10-10" },
  { id: "CHG-203", app: "2026-10-20", dep: "2026-10-18" },
  { id: "CHG-204", app: "2026-11-01", dep: "2026-11-03" },
  { id: "CHG-205", app: "", dep: "2026-11-11" }
];
const SEED_FINDING = [
  { id: "f1", ans: "Criteria", text: bi("وفقاً للضابط 2-2 وسياسة التحكم بالوصول، يجب تعطيل حسابات الموظفين المغادرين خلال 24 ساعة من آخر يوم عمل.", "Per control 2-2 and the Access Control Policy, departing staff accounts must be disabled within 24 hours.") },
  { id: "f2", ans: "Condition", text: bi("أظهر فحص 5 موظفين في WP-01 تأخر تعطيل حسابين بشكل كبير (EMP-302 متأخر 11 يوماً، وEMP-305 متأخر 5 أيام).", "Testing 5 staff in WP-01 found 2 late revocations (EMP-302 +11 days, EMP-305 +5 days).") },
  { id: "f3", ans: "Cause", text: bi("يعتمد إشعار المغادرة على البريد الإلكتروني اليدوي دون ربط آلي بين نظام الموارد البشرية والدليل النشط.", "Offboarding relies on manual emails without HRIS-to-AD automation.") },
  { id: "f4", ans: "Impact", text: bi("يزيد بقاء الحسابات النشطة من خطر الوصول غير المصرح به لبيانات المتدربين.", "Active departed accounts elevate unauthorized access risk to trainee records.") },
  { id: "f5", ans: "Recommendation", text: bi("ربط نظام الموارد البشرية بالدليل النشط لتعطيل الحسابات تلقائياً ومراجعة تقرير شهري للاستثناءات.", "Automate HRIS-to-AD account disablement and review monthly exception reports.") }
];

const SEED_VENDORS = [
  { id: "V-01", name: bi("خدمة الاستضافة السحابية التعليمية", "Education Cloud Hosting"), svc: bi("استضافة سحابية", "IaaS Hosting"), access: bi("بيانات متدربين", "Trainee Data"), loc: bi("الرياض، السعودية", "Riyadh, KSA"), defTier: "1", signed: "2026-02-01", risk: "2026-01-12", conf: true, breach: true, policy: true },
  { id: "V-02", name: bi("شريك واجهة التأمين", "Insurance API Partner"), svc: bi("ربط API", "API Gateway"), access: bi("بيانات فواتير", "Billing Data"), loc: bi("جدة، السعودية", "Jeddah, KSA"), defTier: "1", signed: "2026-03-10", risk: "2026-02-20", conf: true, breach: false, policy: true },
  { id: "V-03", name: bi("منصة التدريب الإلكتروني", "Staff LMS Vendor"), svc: bi("تدريب داخلي", "Training SaaS"), access: bi("بيانات موظفين", "Internal"), loc: bi("الدمام، السعودية", "Dammam, KSA"), defTier: "2", signed: "2026-04-01", risk: "2026-05-15", conf: true, breach: true, policy: true },
  { id: "V-04", name: bi("بوابة الرسائل النصية", "SMS OTP Provider"), svc: bi("رسائل تحقق", "SMS OTP"), access: bi("أرقام هواتف", "Phone Numbers"), loc: bi("الرياض، السعودية", "Riyadh, KSA"), defTier: "2", signed: "2026-01-20", risk: "2026-01-05", conf: true, breach: true, policy: true },
  { id: "V-05", name: bi("شيلد أوبس SOC المدار", "ShieldOps Managed SOC"), svc: bi("مراقبة أمنية 24/7", "24/7 Managed SOC"), access: bi("سجلات SIEM", "SIEM Logs"), loc: bi("خارج المملكة", "Outside KSA"), defTier: "1", signed: "2026-02-15", risk: "2026-01-28", conf: true, breach: true, policy: true },
  { id: "V-06", name: bi("مستلزمات المكاتب", "Office Supplies Co."), svc: bi("طباعة وقرطاسية", "Stationery"), access: bi("لا يوجد", "None"), loc: bi("الرياض، السعودية", "Riyadh, KSA"), defTier: "3", signed: "2026-06-01", risk: "2026-05-20", conf: true, breach: true, policy: true }
];

const SEED_BIA = [
  { id: "BIA-01", name: bi("منصة التعلم وإدارة الدورات", "Learning & Course Management Platform"), mtpd: 4, rto: 2, rpo: 1, bkp: 1 },
  { id: "BIA-02", name: bi("بوابة التصوير والعيادات عن بعد", "Imaging & Telecare Portal"), mtpd: 6, rto: 10, rpo: 2, bkp: 2 },
  { id: "BIA-03", name: bi("تحصيل رسوم الدورات", "Course Fee Collection"), mtpd: 8, rto: 4, rpo: 1, bkp: 4 },
  { id: "BIA-04", name: bi("مستودع التقارير التشغيلية", "Operational Reporting DW"), mtpd: 48, rto: 24, rpo: 12, bkp: 12 }
];
const SEED_DR = [
  { sys: bi("منصة التعلم وإدارة الدورات", "Learning & Course Management Platform"), date: "2026-10-18", rto: 2, actual: 1.7, ok: true },
  { sys: bi("بوابة التصوير والعيادات عن بعد", "Imaging & Telecare Portal"), date: "2026-10-18", rto: 4, actual: 6.5, ok: false },
  { sys: bi("تحصيل رسوم الدورات", "Course Fee Collection"), date: "2026-10-19", rto: 4, actual: 3.2, ok: true }
];

const SEED_FINAL = [
  { id: "FA-01", ctrl: "1-2", title: bi("استقلالية إدارة الأمن السيبراني", "Cybersecurity Independence"), exp: "not", refs: [{ mod: "governance", sub: "org", id: "", lbl: "Org" }, { mod: "evidence", sub: "", id: "EV-01", lbl: "EV-01" }], hint: bi("تحقق من ارتباط الإدارة في الهيكل التنظيمي.", "Check who Cybersecurity reports to.") },
  { id: "FA-02", ctrl: "1-4", title: bi("اعتماد السياسات ومراجعتها", "Policy Approval & Review"), exp: "partial", refs: [{ mod: "documents", sub: "library", id: "", lbl: "Docs" }, { mod: "evidence", sub: "", id: "EV-02", lbl: "EV-02" }], hint: bi("DOC-01 متأخرة وDOC-04 معتمدة من غير الرئيس.", "DOC-01 overdue & DOC-04 wrong approver.") },
  { id: "FA-03", ctrl: "1-5", title: bi("حوكمة قبول المخاطر", "Risk Acceptance Governance"), exp: "partial", refs: [{ mod: "risks", sub: "register", id: "RSK-007", lbl: "RSK-007" }, { mod: "evidence", sub: "", id: "EV-03", lbl: "EV-03" }], hint: bi("RSK-007 قُبلت بصلاحية أقل من المطلوب.", "RSK-007 accepted below required authority.") },
  { id: "FA-04", ctrl: "2-2", title: bi("تعطيل حسابات المغادرين", "Deprovisioning on Exit"), exp: "partial", refs: [{ mod: "audit", sub: "wp1", id: "", lbl: "WP-01" }, { mod: "evidence", sub: "", id: "EV-04", lbl: "EV-04" }], hint: bi("تم العثور على حالتين متأخرتين في العينة.", "2 late revocations found in WP-01.") },
  { id: "FA-05", ctrl: "2-2-3", title: bi("MFA والحسابات المميزة", "MFA & Privileged Access"), exp: "partial", refs: [{ mod: "documents", sub: "exceptions", id: "EXC-02", lbl: "EXC-02" }, { mod: "evidence", sub: "", id: "EV-05", lbl: "EV-05" }], hint: bi("بند ناقص في DOC-02 واستثناء EXC-02 منتهٍ.", "DOC-02 missing clause & EXC-02 expired.") },
  { id: "FA-06", ctrl: "2-9", title: bi("اختبار الاستعادة كل 90 يوماً", "90-Day Restore Testing"), exp: "not", refs: [{ mod: "audit", sub: "wp3", id: "", lbl: "WP-03" }, { mod: "evidence", sub: "", id: "EV-07", lbl: "EV-07" }], hint: bi("الاختبار متأخر 63 يوماً عن سياسة DOC-03.", "Restore test is 63 days overdue vs DOC-03.") },
  { id: "FA-07", ctrl: "2-12-3-5", title: bi("الاحتفاظ بالسجلات 12 شهراً", "12-Month Log Retention"), exp: "implemented", refs: [{ mod: "evidence", sub: "", id: "EV-08", lbl: "EV-08" }], hint: bi("EV-08 يُظهر 13 شهراً مع قفل سلامة وتاريخ واضح.", "EV-08 proves 13 months with integrity lock.") },
  { id: "FA-08", ctrl: "2-13", title: bi("الإبلاغ عن تسرب البيانات 72 ساعة", "72h Breach Notification"), exp: "not", refs: [{ mod: "privacy", sub: "incidents", id: "INC-2026-114", lbl: "INC-2026-114" }, { mod: "evidence", sub: "", id: "EV-09", lbl: "EV-09" }], hint: bi("فات موعد الإبلاغ المحدد في 2026-11-13 14:00.", "Deadline 2026-11-13 14:00 already passed.") },
  { id: "FA-09", ctrl: "2-15", title: bi("اعتماد التغييرات قبل التنفيذ", "Change Approval Before Deploy"), exp: "partial", refs: [{ mod: "audit", sub: "wp2", id: "", lbl: "WP-02" }, { mod: "evidence", sub: "", id: "EV-06", lbl: "EV-06" }], hint: bi("تغييران في WP-02 نُفّذا دون اعتماد مسبق.", "2 changes in WP-02 lacked prior approval.") },
  { id: "FA-10", ctrl: "4-1-3-2", title: bi("موقع تقديم SOC داخل المملكة", "In-Kingdom Managed SOC"), exp: "not", refs: [{ mod: "vendors", sub: "", id: "V-05", lbl: "V-05" }, { mod: "evidence", sub: "", id: "EV-10", lbl: "EV-10" }], hint: bi("المورد V-05 يقدم الخدمة من خارج المملكة.", "V-05 operates SOC outside Saudi Arabia.") },
  { id: "FA-11", ctrl: "4-2", title: bi("جاهزية الخروج وحذف البيانات", "Vendor Exit & Deletion Evidence"), exp: "not", refs: [{ mod: "evidence", sub: "", id: "EV-11", lbl: "EV-11" }], hint: bi("الدليل EV-11 غير مكتمل ولا يثبت حذف البيانات.", "EV-11 is weak and lacks deletion proof.") }
];

/* ===================== STATE ===================== */
const stateManager = createTadreeBoxStateManager({
  seedPending: SEED_PENDING,
  seedSama: SEED_SAMA,
  seedFinding: SEED_FINDING,
  seedFinal: SEED_FINAL,
  seedVendors: SEED_VENDORS,
  seedControls: SEED_CONTROLS,
  validStatus: VALID_STATUS,
  clamp,
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value)
  },
  storageKey: STORAGE_KEY,
  schemaVersion: SCHEMA_VERSION,
  getState: () => state
});
const { defaultState, sanitizeState, loadState: loadStoredState, saveState: saveStoredState } = stateManager;
let persistenceBlocked = false;
let state;
try {
  state = loadStoredState();
} catch (error) {
  if (!(error instanceof UnsupportedSchemaVersionError)) throw error;
  persistenceBlocked = true;
  state = defaultState();
  console.warn(error.message);
}
function saveState() {
  if (persistenceBlocked) return false;
  return saveStoredState();
}
TODAY = state.simDate;
let curMod = state.mode === "guided" ? "missions" : "dashboard";
let curSub = "";
let fromFinal = false;
let riskFilter = "All";
let assetIssuesOnly = false;
let ctrlQuery = "";
let evQuery = "";

/* Apply Language & Direction */
function applyLang() {
  const isAr = state.lang === "ar";
  document.documentElement.lang = state.lang;
  document.documentElement.dir = isAr ? "rtl" : "ltr";
  document.getElementById("brandTitle").textContent = t(UI.brandTitle);
  document.getElementById("brandSub").textContent = t(UI.brandSub);
  document.getElementById("dateLbl").textContent = t(UI.dateLbl);
  document.getElementById("simDateInput").value = TODAY;
  document.getElementById("modeToggle").textContent = state.mode === "sandbox"
    ? t(bi("التبديل إلى المسار الموجّه", "Switch to Guided Lab"))
    : t(bi("التبديل إلى المساحة الحرة", "Switch to Free Sandbox"));
  document.getElementById("modeToggle").title = state.mode === "sandbox"
    ? t(bi("المساحة الحرة مفتوحة؛ انتقل إلى المهام الإرشادية", "Free Sandbox is active; switch to the guided mission track"))
    : t(bi("المسار الموجّه مفتوح؛ انتقل إلى مساحة العمل الحرة", "Guided Lab is active; switch to the open workspace"));
  document.getElementById("themeToggle").textContent = state.theme === "dark" ? "☀" : "☾";
  document.documentElement.dataset.theme = state.theme;
  document.getElementById("roleLbl").textContent = t(UI.roleLbl);
  document.getElementById("globalSearch").placeholder = t(UI.searchPh);
  document.getElementById("langBtn").textContent = isAr ? "EN" : "العربية";
  document.getElementById("importBtn").innerHTML = `<span>${esc(t(UI.importBtn))}</span>`;
  document.getElementById("exportBtn").innerHTML = `<span>${esc(t(UI.exportBtn))}</span>`;
  document.getElementById("resetBtn").innerHTML = `<span>${esc(t(UI.resetBtn))}</span>`;
  document.getElementById("modalClose").textContent = t(UI.close);
  document.getElementById("simBannerText").innerHTML = t(UI.simBanner);
}

function toast(msg, kind = "ok") {
  const w = document.getElementById("toastWrap");
  const el = document.createElement("div");
  el.className = "toast" + (kind === "err" ? " err" : kind === "warn" ? " warn" : "");
  el.textContent = msg;
  w.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function openModal(title, bodyHtml, footHtml = "") {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHtml;
  document.getElementById("modalFoot").innerHTML = footHtml || `<button class="btn primary" type="button" id="mDoneBtn">${esc(t(UI.done))}</button>`;
  document.getElementById("modalBackdrop").classList.remove("hidden");
  const d = document.getElementById("mDoneBtn"); if (d) d.onclick = closeModal;
}
function closeModal() { document.getElementById("modalBackdrop").classList.add("hidden"); }

function calcCtrlMetrics() {
  let tw = 0, ew = 0, verified = 0, gaps = 0, warn = 0, na = 0;
  for (const c of SEED_CONTROLS) {
    const s = state.ctrls[c.id];
    const w = PRIORITY_WEIGHT[c.pr] || 1;
    const evObj = SEED_EVIDENCE.find(e => e.id === s.ev);
    const evOk = Boolean(evObj && evObj.valid);
    if (s.st === "na" && s.just.trim()) { na++; continue; }
    tw += w;
    if (s.st === "implemented") { if (evOk) { ew += w; verified++; } else { warn++; gaps++; } }
    else if (s.st === "partial") { ew += w * 0.5; gaps++; }
    else if (s.st === "na") { warn++; gaps++; }
    else gaps++;
  }
  return { pct: tw ? Math.round((ew / tw) * 100) : 0, tw, ew, verified, gaps, warn, na };
}

function renderSidebar() {
  const sb = document.getElementById("sidebar");
  sb.innerHTML = NAV_GROUPS.map(g => `
    <div class="nav-group">
      <div class="nav-group-label">${esc(t(g.label))}</div>
      ${g.items.map(it => `<button class="nav-item${curMod === it.id ? " active" : ""}" type="button" data-mod="${it.id}">
        <span>${esc(t(it.label))}</span>${it.badge ? `<span class="nav-badge ltr-token">${esc(it.badge())}</span>` : ""}
      </button>`).join("")}
    </div>`).join("");
  sb.querySelectorAll(".nav-item").forEach(b => b.onclick = () => {
    fromFinal = false; navigate(b.dataset.mod);
    sb.classList.remove("open"); document.getElementById("sidebarBackdrop").classList.remove("open");
  });
}

function navigate(mod, sub = "", highlightId = "", viaFinal = false) {
  curMod = mod; curSub = sub;
  if (viaFinal) fromFinal = true;
  if (mod === "final") fromFinal = false;
  const rb = document.getElementById("returnBanner");
  if (fromFinal && mod !== "final") {
    rb.classList.remove("hidden");
    rb.innerHTML = `<span>${t(UI.returnBanner)}</span><button class="btn sm primary" type="button" id="retFin">${esc(t(UI.returnBtn))}</button>`;
    document.getElementById("retFin").onclick = () => navigate("final");
  } else rb.classList.add("hidden");
  renderSidebar(); renderView();
  if (highlightId) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-rec="${CSS.escape(highlightId)}"]`);
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("flash-highlight"); setTimeout(() => el.classList.remove("flash-highlight"), 2000); }
    });
  }
}

function head(group, title, sub, actions = "") {
  return `<div class="breadcrumb"><span>${esc(t(UI.brandTitle))}</span><span>/</span><span>${esc(t(group))}</span><span>/</span><strong>${esc(t(title))}</strong></div>
  <div class="page-head"><div><h1>${esc(t(title))}</h1><p>${esc(t(sub))}</p></div><div class="filters no-print" style="margin:0">${actions}</div></div>`;
}


function switchMode(mode) {
  state.mode = mode === "guided" ? "guided" : "sandbox";
  curMod = state.mode === "guided" ? "missions" : "dashboard";
  curSub = "";
  saveState(); applyLang(); renderSidebar(); renderView();
}
function loadSampleAssessment() {
  // Pre-populate the fictional assessment with evidence-backed and intentionally defective outcomes.
  SEED_CONTROLS.forEach(c => {
    state.ctrls[c.id] = { st: c.self, just: "", ev: c.ev || "" };
  });
  SEED_FINAL.forEach(f => { state.fa[f.id] = { st: f.exp, note: "Sample scenario answer" }; });
  state.finalSubmitted = true;
  state.sampleLoaded = true;
  state.mode = "sandbox";
  curMod = "dashboard";
  saveState(); applyLang(); renderSidebar(); renderView();
  toast(t(bi("تم تحميل التقييم التجريبي. راجع التحذيرات والفجوات.", "Sample loaded. Review the evidence warnings and open gaps.")), "ok");
}
function updateSimulationDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== value) return;
  TODAY = value;
  state.simDate = value;
  saveState();
  renderView();
  toast(t(bi("تم تحديث تاريخ المحاكاة.", "Simulation date updated.")), "ok");
}

/* ===================== MODULE RENDERERS ===================== */
function renderView() {
  const root = document.getElementById("viewRoot");
  const map = { missions: rMissions, dashboard: rDashboard, assets: rAssets, risks: rRisks, governance: rGov, documents: rDocs, obligations: rObl, regulatory: rRegulatory, controls: rCtrls, evidence: rEv, sama: rSama, privacy: rPrivacy, audit: rAudit, vendors: rVendors, continuity: rCont, final: rFinal };
  (map[curMod] || rMissions)(root);
}

function rMissions(root) {
  const done = state.missionsDone.length, pct = Math.round((done / 14) * 100);
  root.innerHTML = head(bi("مساحة العمل", "Workspace"), bi("المسار الموجّه", "Guided Learning Path"), bi("تدرّج في مهام عملية تحاكي دورة عمل فريق GRC من فهم البيئة إلى التقييم.", "Work through practical missions that follow a GRC team's lifecycle—from understanding the environment to assessment.")) + `
    <section class="missions-overview">
      <div><span class="eyebrow">${esc(t(bi("خطة التعلّم", "LEARNING TRACK")))}</span><h2>${esc(t(bi("14 مهمة عملية", "14 practical missions")))}</h2><p>${esc(t(bi("كل مهمة لها خطوات واضحة ومخرج تعلّم يمكنك التحقق منه داخل المنصة.", "Each mission includes clear steps and a learning outcome you can verify in the workspace.")))}</p></div>
      <div class="missions-progress"><strong class="ltr-token">${done} / 14</strong><span>${esc(t(bi("مهمة مكتملة", "missions completed")))}</span><div class="progress"><i style="width:${pct}%"></i></div><small class="ltr-token">${pct}%</small></div>
    </section>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-block-end:10px">
        <h2 style="margin:0">${esc(t(bi("بطاقة الشركة", "Company Profile")))}</h2>
        <span class="badge blue">${esc(t(bi("تاريخ اليوم:", "Today:")))} ${ltr(TODAY)}</span>
      </div>
      <div class="table-wrap"><table class="kv-table"><tbody>
        <tr><th>${esc(t(bi("الشركة", "Company")))}</th><td><strong>${esc(t(bi("شركة العز للتدريب", "AlEzz Training Company")))}</strong> (${ltr("alezz-training.example")})</td></tr>
        <tr><th>${esc(t(bi("المدينة / الموظفين", "City / Headcount")))}</th><td>${esc(t(bi("مكة المكرمة", "Makkah")))} · ${esc(t(bi("غير محدد", "Not specified")))}</td></tr>
        <tr><th>${esc(t(bi("البنية التحتية الوطنية", "CNI Role")))}</th><td>${esc(t(bi("لا يُفترض في هذا السيناريو امتلاك أو تشغيل أو استضافة بنية تحتية وطنية حساسة. يجب التحقق من ذلك قبل تحديد انطباق ECC.", "This scenario does not assume AlEzz owns, operates, or hosts a Critical National Infrastructure. Verify before determining ECC applicability.")))}</td></tr>
        <tr><th>${esc(t(bi("صاحب الصلاحية", "CEO / Authority")))}</th><td>${esc(t(bi("د. طارق المنصور (الرئيس التنفيذي)", "Dr. Tariq Al-Mansour (CEO)")))}</td></tr>
        <tr><th>${esc(t(bi("الوضع التنظيمي المفترض", "Assumed Regulatory Profile")))}</th><td><strong>${esc(t(bi("لا توجد شركة مالية تابعة مفترضة", "No financial subsidiary assumed")))}</strong> — ${esc(t(bi("لا يُفترض خضوع شركة العز لإشراف ساما.", "AlEzz is not assumed to be SAMA-regulated.")))}</td></tr>
      </tbody></table></div>
    </div>
    <div class="grid-2">${SEED_MISSIONS.map(m => {
      const ok = state.missionsDone.includes(m.n);
      return `<article class="mission-card${ok ? " done" : ""}">
        <div class="m-head">
          <div><strong style="font-size:14.5px;color:var(--navy)">${esc(t(m.title))}</strong><p style="margin:4px 0 0;font-size:12.5px;color:var(--muted)">${esc(t(m.brief))}</p></div>
          <span class="m-num ltr-token">${ok ? "✓ " : ""}${m.n}/14</span>
        </div>
        <ol class="m-steps">${m.steps.map(s => `<li>${esc(t(s))}</li>`).join("")}</ol>
        <div class="m-done"><strong>${esc(t(bi("معيار إكمال المهمة:", "Completion criteria:")))}</strong> ${esc(t(m.done))}</div>
        <div class="m-actions">
          <button class="btn primary sm m-open" type="button" data-mod="${m.mod}" data-sub="${m.sub}">${esc(t(bi("افتح المهمة", "Open Module")))}</button>
          <button class="btn sm m-tog" type="button" data-n="${m.n}">${esc(t(ok ? bi("إلغاء الإنجاز", "Reopen") : bi("تحديد كمنجز", "Mark Done")))}</button>
        </div>
      </article>`;
    }).join("")}</div>`;
  root.querySelectorAll(".m-open").forEach(b => b.onclick = () => navigate(b.dataset.mod, b.dataset.sub));
  root.querySelectorAll(".m-tog").forEach(b => b.onclick = () => {
    const n = Number(b.dataset.n);
    state.missionsDone = state.missionsDone.includes(n) ? state.missionsDone.filter(x => x !== n) : [...state.missionsDone, n];
    saveState(); renderSidebar(); rMissions(root);
  });
}

function rDashboard(root) {
  const cm = calcCtrlMetrics();
  const hiRisks = SEED_RISKS.filter(r => r.l * r.i >= 10).length;
  const overdueDocs = SEED_DOCS.filter(d => d.nextReview < TODAY).length;
  const socVendor = SEED_VENDORS.find(v => v.id === "V-05");
  const socLocation = socVendor ? t(socVendor.loc).toLowerCase() : "";
  const offshore = socLocation.includes("خارج") || socLocation.includes("outside");
  const done = state.missionsDone.length;
  const progress = Math.round(done / 14 * 100);
  const alerts = [
    { id: "AST-005 · AST-007", mod: "assets", title: bi("جودة سجل الأصول", "Asset inventory quality"), detail: bi("أصل بلا مالك، وأصل يحتاج تصحيح تصنيف الأهمية.", "One asset has no owner; another has a criticality mismatch."), tone: "amber" },
    { id: "RSK-007 · RSK-004", mod: "risks", title: bi("قرارات وخطط المخاطر", "Risk decisions & treatment"), detail: bi("قبول خطر يحتاج مراجعة الصلاحية، وخطة معالجة متأخرة.", "A risk acceptance needs authority review; a treatment plan is overdue."), tone: "red" },
    { id: "DOC-01 · EXC-02", mod: "documents", title: bi("الوثائق والاستثناءات", "Documents & exceptions"), detail: bi("مراجعة وثيقة متأخرة، واستثناء منتهي ما زال بحالة نشطة.", "A policy review is overdue; an expired exception remains active."), tone: "amber" },
    { id: "INC-2026-114", mod: "privacy", title: bi("متابعة حادثة خصوصية", "Privacy incident follow-up"), detail: bi("موعد الإبلاغ في هذا السيناريو التدريبي يحتاج متابعة فورية.", "The reporting deadline in this training scenario requires immediate review."), tone: "red" },
    { id: "V-05", mod: "vendors", title: bi("مراجعة المورد", "Vendor review"), detail: bi("تحقق من موقع تقديم الخدمة وبنود العقد قبل إغلاق الملاحظة.", "Verify service location and contract clauses before closing the finding."), tone: "red" }
  ];
  root.innerHTML = head(bi("مساحة العمل", "Workspace"), bi("لوحة المعلومات", "Dashboard"), bi("نظرة سريعة على تقدمك وأهم نقاط المراجعة في سيناريو شركة العز.", "A clear view of your progress and the key review items in the AlEzz scenario."),
    `<button class="btn primary no-print" type="button" id="printSumBtn">${esc(t(bi("طباعة الملخص", "Print Summary")))}</button>`) + `
    <section class="dashboard-hero">
      <div class="dashboard-hero-copy">
        <div class="eyebrow">${esc(t(bi("مساحة تدريب ومحاكاة", "TRAINING & SIMULATION WORKSPACE")))}</div>
        <h2>${esc(t(bi("مرحباً بك في تدريب بوكس", "Welcome to TadreebBox")))}</h2>
        <p>${esc(t(bi("تدرّب على قرارات الحوكمة والمخاطر والامتثال باستخدام سجلات وأدلة وسيناريوهات افتراضية. ابدأ بجولة موجّهة أو انتقل مباشرة إلى مساحة العمل.", "Practice governance, risk, and compliance decisions using fictional registers, evidence, and scenarios. Start with a guided track or explore the workspace directly.")))}</p>
        <div class="hero-meta"><span class="hero-tag"><i></i>${esc(t(bi("بيانات افتراضية", "Fictional data")))}</span><span class="hero-tag">${esc(t(bi("حفظ محلي في المتصفح", "Saved locally in this browser")))}</span></div>
      </div>
      <div class="dashboard-hero-actions no-print">
        <button class="btn primary" id="guidedModeBtn" type="button">${esc(t(bi("ابدأ المسار الموجّه", "Start Guided Lab")))}</button>
        <button class="btn hero-secondary" id="loadSampleBtn" type="button">${esc(t(bi("تحميل مثال مكتمل", "Load Sample Assessment")))}</button>
        <p>${esc(t(bi("يمكنك تعديل بيانات المحاكاة أو إعادة ضبطها في أي وقت.", "You can edit the simulation data or reset it at any time.")))}</p>
      </div>
    </section>
    ${state.sampleLoaded ? `<div class="inline-state success-state">✓ ${esc(t(bi("تم تحميل التقييم التجريبي. راجع التحذيرات والفجوات قبل الاعتماد على أي نتيجة.", "Sample assessment loaded. Review warnings and gaps before relying on any result.")))}</div>` : ""}
    <div class="section-heading"><div><h2>${esc(t(bi("مؤشرات مساحة العمل", "Workspace snapshot")))}</h2><p>${esc(t(bi("مؤشرات تشغيلية من بيانات السيناريو الحالية، وليست نتيجة امتثال رسمية.", "Operational indicators from the current scenario data—not a formal compliance result.")))}</p></div></div>
    <div class="grid-4 dashboard-kpis">
      <div class="kpi"><span>${esc(t(bi("النتيجة الموزونة للأدلة", "Evidence-weighted score")))}</span><strong>${ltr(cm.pct + "%")}</strong><small>${cm.verified} ${esc(t(bi("ضابطاً مدعوماً بدليل", "controls supported by evidence")))}</small></div>
      <div class="kpi"><span>${esc(t(bi("فجوات تحتاج متابعة", "Gaps to review")))}</span><strong>${ltr(cm.gaps)}</strong><small>${cm.warn} ${esc(t(bi("تحذيرات أدلة", "evidence warnings")))}</small></div>
      <div class="kpi"><span>${esc(t(bi("تقدم المسار", "Learning progress")))}</span><strong>${ltr(done + "/14")}</strong><div class="progress kpi-progress"><i style="width:${progress}%"></i></div></div>
      <div class="kpi"><span>${esc(t(bi("مخاطر مرتفعة / حرجة", "High / critical risks")))}</span><strong>${ltr(hiRisks)}</strong><small>${overdueDocs} ${esc(t(bi("وثيقة تجاوزت موعد المراجعة", "documents past review date")))}</small></div>
    </div>
    <div class="dashboard-columns">
      <section class="card alert-panel">
        <div class="section-heading"><div><h2>${esc(t(bi("نقاط تستحق المراجعة", "Items requiring attention")))}</h2><p>${esc(t(bi("ابدأ من السجل المرتبط بكل ملاحظة للتحقق من التفاصيل.", "Open the related register to inspect each item.")))}</p></div><span class="badge amber">${alerts.length} ${esc(t(bi("ملاحظات", "items")))}</span></div>
        <div class="alert-list">${alerts.map(item => `<button class="alert-row" type="button" data-alert-mod="${item.mod}">
          <span class="alert-indicator ${item.tone}"></span><span class="alert-copy"><strong>${esc(t(item.title))}</strong><small>${esc(t(item.detail))}</small></span><span class="alert-id ltr-token">${esc(item.id)}</span><span class="alert-arrow" aria-hidden="true">←</span>
        </button>`).join("")}</div>
      </section>
      <aside class="card scenario-panel">
        <div class="eyebrow">${esc(t(bi("ملف السيناريو", "SCENARIO PROFILE")))}</div>
        <h2>${esc(t(bi("شركة العز للتدريب", "AlEzz Training Company")))}</h2>
        <p>${esc(t(bi("جهة افتراضية مقرها مكة المكرمة، أُنشئت لتطبيق مفاهيم GRC عملياً.", "A fictional Makkah-based organization created for practical GRC exercises.")))}</p>
        <dl class="scenario-facts">
          <div><dt>${esc(t(bi("البيئة", "Environment")))}</dt><dd>${esc(t(bi("محاكاة تعليمية", "Learning simulation")))}</dd></div>
          <div><dt>${esc(t(bi("تاريخ المحاكاة", "Simulation date")))}</dt><dd class="ltr-token">${esc(TODAY)}</dd></div>
          <div><dt>${esc(t(bi("بوابة المورد V-05", "Vendor V-05 gate")))}</dt><dd><span class="badge ${offshore ? "red" : "green"}">${esc(t(offshore ? bi("تحتاج مراجعة", "Review required") : bi("لا توجد ملاحظة", "No finding")))}</span></dd></div>
        </dl>
        <button class="btn scenario-link" type="button" data-alert-mod="regulatory">${esc(t(bi("راجع المكتبة التنظيمية", "Review regulatory library")))}</button>
      </aside>
    </div>
    <div class="dashboard-footnote"><strong>${esc(t(bi("تنبيه مهني:", "Professional note:")))}</strong> ${esc(t(bi("الأرقام والحالات المعروضة تعكس بيانات السيناريو وإعدادات المحاكاة فقط. لا تمثل شهادة امتثال أو رأياً قانونياً أو نتيجة تدقيق مستقلة.", "Displayed figures and statuses reflect scenario data and simulation settings only. They are not a compliance certificate, legal opinion, or independent audit conclusion.")))}</div>`;
  document.getElementById("printSumBtn").onclick = () => window.print();
  const sampleBtn = document.getElementById("loadSampleBtn");
  if (sampleBtn) sampleBtn.onclick = loadSampleAssessment;
  const guidedBtn = document.getElementById("guidedModeBtn");
  if (guidedBtn) guidedBtn.onclick = () => switchMode("guided");
  root.querySelectorAll("[data-alert-mod]").forEach(button => button.onclick = () => navigate(button.dataset.alertMod));
}
function rAssets(root) {
  root.innerHTML = renderAssetsView({
    assets: SEED_ASSETS,
    issuesOnly: assetIssuesOnly,
    t,
    bi,
    esc,
    ltr,
    head
  });
  document.getElementById("aIss").onchange = e => { assetIssuesOnly = e.target.checked; rAssets(root); };
}

function rRisks(root) {
  const sub = curSub || "register";
  root.innerHTML = renderRiskView({
    sub,
    riskFilter,
    risks: SEED_RISKS,
    pending: SEED_PENDING,
    kris: SEED_KRIS,
    state,
    today: TODAY,
    t,
    bi,
    esc,
    ltr,
    head,
    riskLvl,
    lvlBadge,
    lvlText,
    fmtSAR
  });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rRisks(root); });
  root.querySelectorAll("[data-rf]").forEach(b => b.onclick = () => { riskFilter = b.dataset.rf; rRisks(root); });
  root.querySelectorAll(".pl").forEach(s => s.onchange = () => { state.pend[s.dataset.id].l = Number(s.value) || ""; state.pend[s.dataset.id].chk = false; saveState(); rRisks(root); });
  root.querySelectorAll(".pi").forEach(s => s.onchange = () => { state.pend[s.dataset.id].i = Number(s.value) || ""; state.pend[s.dataset.id].chk = false; saveState(); rRisks(root); });
  root.querySelectorAll(".cp").forEach(b => b.onclick = () => { const p = SEED_PENDING.find(x => x.id === b.dataset.id), s = state.pend[p.id]; s.chk = true; saveState(); rRisks(root); toast(s.l === p.expL && s.i === p.expI ? t(bi("تقييم صحيح!", "Correct score!")) : t(bi("راجع المعايير.", "Recheck criteria.")), s.l === p.expL && s.i === p.expI ? "ok" : "warn"); });
  if (sub === "ale") {
    const u = () => {
      state.ale = { ...state.ale, av: clamp(document.getElementById("aAv").value, 0), ef: clamp(document.getElementById("aEf").value, 0, 100), aro: clamp(document.getElementById("aAro").value, 0), cost: clamp(document.getElementById("aCost").value, 0), red: clamp(document.getElementById("aRed").value, 0, 100) };
      saveState();
      const s = state.ale.av * (state.ale.ef / 100), al = s * state.ale.aro, re = al * (1 - state.ale.red / 100), be = al - re - state.ale.cost;
      document.getElementById("oSle").innerHTML = ltr(fmtSAR(s)); document.getElementById("oAle").innerHTML = ltr(fmtSAR(al));
      document.getElementById("oRes").innerHTML = ltr(fmtSAR(re)); document.getElementById("oBen").innerHTML = ltr(fmtSAR(be));
      document.getElementById("oBen").style.color = be >= 0 ? "var(--green)" : "var(--red)";
    };
    ["aAv", "aEf", "aAro", "aCost", "aRed"].forEach(id => document.getElementById(id).oninput = u);
  }
}

function rGov(root) {
  root.innerHTML = renderGovView({ curSub: curSub, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rGov(root); });
}
function rDocs(root) {
  root.innerHTML = renderDocsView({ curSub: curSub, bi: bi, t: t, esc: esc, ltr: ltr, head: head, SEED_DOCS: SEED_DOCS, TODAY: TODAY, SEED_EXCEPTIONS: SEED_EXCEPTIONS });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rDocs(root); });
  root.querySelectorAll(".od").forEach(b => b.onclick = () => { const d = SEED_DOCS.find(x => x.id === b.dataset.id); openModal(`${d.id} · ${t(d.title)}`, `<pre class="artifact" style="direction:${state.lang === "ar" ? "rtl" : "ltr"};text-align:start">${esc(t(d.body))}</pre>`); });
}
function rObl(root) {
  root.innerHTML = renderObligationsView({ curSub: curSub, bi: bi, t: t, esc: esc, ltr: ltr, head: head, SEED_OBLIGATIONS: SEED_OBLIGATIONS });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rObl(root); });
}
/* ===================== REGULATORY LIBRARY ===================== */
let regulatoryLoadError = null;
const REGULATORY_FRAMEWORKS = await loadRegulatoryFrameworks(bi).catch(error => {
  regulatoryLoadError = error;
  console.error("Regulatory registry unavailable:", error);
  return [];
});

function rRegulatory(root) {
  root.innerHTML = renderRegulatoryView({ curSub: curSub, bi: bi, t: t, esc: esc, head: head, REGULATORY_FRAMEWORKS: REGULATORY_FRAMEWORKS });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rRegulatory(root); });
  root.querySelectorAll(".reg-detail").forEach(b => b.onclick = () => { const f = REGULATORY_FRAMEWORKS.find(x => x.id === b.dataset.id); openModal(`${f.acronym} · ${t(f.title)}`, `<div class="reg-modal"><p><strong>${esc(t(bi("الجهة المصدرة", "Issuing authority")))}:</strong> ${esc(f.authority)}</p><p><strong>${esc(t(bi("الإصدار", "Version")))}:</strong> ${esc(f.version)}</p><p><strong>${esc(t(bi("نطاق الانطباق بحسب المصدر", "Source applicability scope")))}:</strong> ${esc(t(f.applicability))}</p><p><strong>${esc(t(bi("ملاحظة TadreebBox", "TadreebBox note")))}:</strong> ${esc(t(f.note))}</p><p><strong>${esc(t(bi("تاريخ التحقق", "Verified on")))}:</strong> ${esc(f.verifiedOn)}</p><p><a href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("صفحة الجهة الرسمية", "Official authority page")))} ↗</a></p><p><a href="${esc(f.documentUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("الوثيقة / المرجع", "Document / reference")))} ↗</a></p></div>`); });
}
function rCtrls(root) {
  root.innerHTML = renderControlsView({ curSub: curSub, ctrlQuery: ctrlQuery, SEED_CONTROLS: SEED_CONTROLS, state: state, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rCtrls(root); });
  const cq = document.getElementById("cq"); if (cq) cq.oninput = e => { ctrlQuery = e.target.value; rCtrls(root); };
  root.querySelectorAll(".jev").forEach(b => b.onclick = () => navigate("evidence", "", b.dataset.ev));
  root.querySelectorAll(".cst").forEach(s => s.onchange = () => { state.ctrls[s.dataset.id].st = s.value; saveState(); });
}
function rEv(root) {
  root.innerHTML = renderEvidenceView({ evQuery: evQuery, SEED_EVIDENCE: SEED_EVIDENCE, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  document.getElementById("eq").oninput = e => { evQuery = e.target.value; rEv(root); };
  root.querySelectorAll(".oev").forEach(b => b.onclick = () => { const e = SEED_EVIDENCE.find(x => x.id === b.dataset.id); openModal(`${e.id} · ${t(e.name)}`, `<pre class="artifact">${esc(e.text)}</pre>`); });
}
function rSama(root) {
  root.innerHTML = renderSamaView({ curSub: curSub, SEED_SAMA: SEED_SAMA, state: state, bi: bi, t: t, esc: esc, head: head });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rSama(root); });
  root.querySelectorAll(".ssel").forEach(s => s.onchange = () => { state.sama[s.dataset.id] = s.value === "" ? "" : Number(s.value); saveState(); rSama(root); });
  const cs = document.getElementById("chkSama"); if (cs) cs.onclick = () => { const ok = SEED_SAMA.filter(s => state.sama[s.id] === s.exp).length; toast(`${ok} / 5 ${t(bi("إجابات صحيحة (3 مجالات دون الهدف التدريبي).", "correct (3 below the illustrative target)."))}`, ok === 5 ? "ok" : "warn"); };
}
function rPrivacy(root) {
  root.innerHTML = renderPrivacyView({ curSub: curSub, SEED_ROPA: SEED_ROPA, state: state, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rPrivacy(root); });
  const bc = document.getElementById("bchk"); if (bc) bc.onclick = () => { state.breachAns = document.getElementById("bi").value.trim(); saveState(); toast(state.breachAns.startsWith("2026-11-13 14:00") ? t(bi("صحيح! 2026-11-13 14:00 (متأخرة يومين).", "Correct! 2026-11-13 14:00 (overdue).")) : t(bi("أضف 72 ساعة إلى 2026-11-10 14:00.", "Add 72h to 2026-11-10 14:00.")), state.breachAns.startsWith("2026-11-13 14:00") ? "ok" : "err"); };
}
function rAudit(root) {
  root.innerHTML = renderAuditView({ curSub: curSub, SEED_WP1: SEED_WP1, SEED_WP2: SEED_WP2, SEED_FINDING: SEED_FINDING, state: state, TODAY: TODAY, daysBetween: daysBetween, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rAudit(root); });
  root.querySelectorAll(".fsel").forEach(s => s.onchange = () => { state.find[s.dataset.id] = s.value; saveState(); });
  const cf = document.getElementById("chkF"); if (cf) cf.onclick = () => { const ok = SEED_FINDING.filter(f => state.find[f.id] === f.ans).length; toast(`${ok} / 5 ${t(bi("تصنيفات صحيحة.", "labels correct."))}`, ok === 5 ? "ok" : "warn"); };
}
function rVendors(root) {
  root.innerHTML = renderVendorsView({ SEED_VENDORS: SEED_VENDORS, state: state, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".vts").forEach(s => s.onchange = () => { state.vTier[s.dataset.id] = s.value; saveState(); });
}
function rCont(root) {
  root.innerHTML = renderContinuityView({ curSub: curSub, SEED_BIA: SEED_BIA, SEED_DR: SEED_DR, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rCont(root); });
}
function rFinal(root) {
  root.innerHTML = renderFinalAssessmentView({ state: state, SEED_FINAL: SEED_FINAL, SEED_RISKS: SEED_RISKS, TODAY: TODAY, calcCtrlMetrics: calcCtrlMetrics, bi: bi, t: t, esc: esc, ltr: ltr, head: head });
  root.querySelectorAll(".fref").forEach(b => b.onclick = () => navigate(b.dataset.mod, b.dataset.sub, b.dataset.id, true));
  root.querySelectorAll(".fst").forEach(s => s.onchange = () => { state.fa[s.dataset.id].st = s.value; saveState(); });
  const printSignoff = document.getElementById("printSignoff");
  if (printSignoff) printSignoff.onclick = () => window.print();
  document.getElementById("subFinal").onclick = () => {
    state.finalSubmitted = true; saveState(); rFinal(root);
    const sc = SEED_FINAL.filter(f => state.fa[f.id].st === f.exp).length;
    toast(`${sc} / 11`, sc === 11 ? "ok" : "warn");
  };
}
/* Global Search */
const SEARCH_INDEX = [
  ...SEED_ASSETS.map(a => ({ id: a.id, title: a.name, mod: "assets", sub: "" })),
  ...SEED_RISKS.map(r => ({ id: r.id, title: r.title, mod: "risks", sub: "register" })),
  ...SEED_PENDING.map(p => ({ id: p.id, title: p.title, mod: "risks", sub: "pending" })),
  ...SEED_DOCS.map(d => ({ id: d.id, title: d.title, mod: "documents", sub: "library" })),
  ...SEED_EXCEPTIONS.map(e => ({ id: e.id, title: e.reason, mod: "documents", sub: "exceptions" })),
  ...SEED_CONTROLS.map(c => ({ id: c.id, title: c.title, mod: "controls", sub: "library" })),
  ...REGULATORY_FRAMEWORKS.map(f => ({ id: f.acronym, title: f.title, mod: "regulatory", sub: "frameworks" })),
  ...SEED_EVIDENCE.map(e => ({ id: e.id, title: e.name, mod: "evidence", sub: "" })),
  ...SEED_VENDORS.map(v => ({ id: v.id, title: v.name, mod: "vendors", sub: "" })),
  ...SEED_BIA.map(b => ({ id: b.id, title: b.name, mod: "continuity", sub: "bia" })),
  { id: "INC-2026-114", title: bi("حادثة تسرب بيانات", "Breach Incident"), mod: "privacy", sub: "incidents" },
  { id: "WP-01", title: bi("تعطيل الحسابات", "Deprovisioning"), mod: "audit", sub: "wp1" },
  { id: "WP-02", title: bi("إدارة التغييرات", "Changes"), mod: "audit", sub: "wp2" },
  { id: "WP-03", title: bi("اختبار الاستعادة", "Restore Test"), mod: "audit", sub: "wp3" }
];

document.getElementById("langBtn").onclick = () => { state.lang = state.lang === "ar" ? "en" : "ar"; saveState(); applyLang(); renderSidebar(); renderView(); };
document.getElementById("modeToggle").onclick = () => switchMode(state.mode === "sandbox" ? "guided" : "sandbox");
document.getElementById("themeToggle").onclick = () => { state.theme = state.theme === "dark" ? "light" : "dark"; saveState(); applyLang(); };
document.getElementById("simDateInput").onchange = e => updateSimulationDate(e.target.value);
document.getElementById("menuBtn").onclick = () => { document.getElementById("sidebar").classList.toggle("open"); document.getElementById("sidebarBackdrop").classList.toggle("open"); };
document.getElementById("sidebarBackdrop").onclick = () => { document.getElementById("sidebar").classList.remove("open"); document.getElementById("sidebarBackdrop").classList.remove("open"); };
document.getElementById("brandLink").onclick = e => { e.preventDefault(); navigate(state.mode === "guided" ? "missions" : "dashboard"); };
document.getElementById("modalClose").onclick = closeModal;
document.getElementById("modalBackdrop").onclick = e => { if (e.target.id === "modalBackdrop") closeModal(); };
document.getElementById("dismissBanner").onclick = () => { state.bannerDismissed = true; saveState(); document.getElementById("simBanner").classList.add("hidden"); };
document.getElementById("exportBtn").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: "TadreebBox", schemaVersion: SCHEMA_VERSION, ...state }, null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = `tadreebbox-${TODAY}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
document.getElementById("importFile").onchange = e => {
  const f = e.target.files?.[0]; e.target.value = "";
  if (!f || f.size > 1048576) { toast(t(bi("ملف غير صالح أو يتجاوز 1 ميجابايت.", "Invalid or >1 MB file.")), "err"); return; }
  const r = new FileReader(); r.onload = () => { try { state = sanitizeState(migrateState(JSON.parse(String(r.result)), SCHEMA_VERSION)); persistenceBlocked = false; saveState(); applyLang(); renderSidebar(); renderView(); toast(t(bi("تم الاستيراد بنجاح.", "Imported successfully."))); } catch { toast(t(bi("فشل قراءة JSON.", "Invalid JSON.")), "err"); } }; r.readAsText(f);
};
document.getElementById("resetBtn").onclick = () => {
  openModal(t(UI.resetBtn), `<p>${esc(t(bi("سيتم مسح جميع التعديلات وإعادة البيئة لحالتها الافتراضية.", "All local progress will be cleared and reset to default.")))}</p>`,
    `<button class="btn" id="cR">${esc(t(UI.cancel))}</button><button class="btn primary" style="background:var(--red);border-color:var(--red)" id="okR">${esc(t(UI.confirmReset))}</button>`);
  document.getElementById("cR").onclick = closeModal;
  document.getElementById("okR").onclick = () => { state = defaultState(); TODAY = state.simDate; try { localStorage.removeItem(STORAGE_KEY); } catch {} persistenceBlocked = false; closeModal(); applyLang(); navigate("dashboard"); };
};

const gs = document.getElementById("globalSearch"), sd = document.getElementById("searchDrop");
gs.oninput = () => {
  const q = gs.value.trim().toLowerCase(); if (!q) { sd.classList.add("hidden"); return; }
  const hits = SEARCH_INDEX.filter(i => i.id.toLowerCase().includes(q) || t(i.title).toLowerCase().includes(q)).slice(0, 8);
  sd.innerHTML = hits.length ? hits.map((h, i) => `<div class="search-item" data-i="${i}"><div><div class="si-id ltr-token">${esc(h.id)}</div><div class="si-title">${esc(t(h.title))}</div></div><span class="si-mod">${esc(h.mod)}</span></div>`).join("") : `<div class="search-item">${esc(t(UI.noHits))}</div>`;
  sd.classList.remove("hidden");
  sd.querySelectorAll("[data-i]").forEach(el => el.onclick = () => { const h = hits[Number(el.dataset.i)]; sd.classList.add("hidden"); gs.value = ""; navigate(h.mod, h.sub, h.id); });
};
document.addEventListener("click", e => { if (!e.target.closest(".tb-search")) sd.classList.add("hidden"); });

if (state.bannerDismissed) document.getElementById("simBanner").classList.add("hidden");
applyLang();
renderSidebar();
renderView();
if (persistenceBlocked) toast(t(bi("البيانات المحفوظة من إصدار أحدث؛ لن تُستبدل تلقائياً. استورد نسخة متوافقة أو أعد الضبط.", "Saved data is from a newer app version and will not be overwritten. Import compatible data or reset to continue.")), "warn");
if (regulatoryLoadError) toast(t(bi("تعذر تحميل المكتبة التنظيمية. تحقق من الاتصال وأعد المحاولة.", "Could not load the regulatory library. Check the connection and retry.")), "err");
